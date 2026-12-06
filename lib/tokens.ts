import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import type postgres from "postgres";
import { OPTIONAL_DB_MS, pgErrorCode, sql, withDeadline } from "./db";

// Tokens (sql/26): the game's money. Earned from real activity, spent in the store and on lap
// upgrades. THE RULE: real numbers and game numbers never mix. This file only READS the real
// tables (check-ins, Strava, cheers, medallions, plans, prizes) and writes token_ledger rows.
//
// The ledger, the accountant's way: every earn and every spend is one row, never edited or
// deleted. Balance = SUM(delta). Each row says WHY (source) and WHAT caused it (ref), and
// UNIQUE (user_id, source, ref) means the same check-in can never pay twice. If the thing that
// paid goes away (a check-in is undone, a Strava activity is deleted), the sweep writes a
// 'reversal' row for the same amount the other way.
//
// settleTokens() is the sweep. It runs when you open Today or Play, and right after a check-in or
// a cheer, so coins land within a second. It is idempotent: run it twice and nothing changes.

const PG_UNDEFINED_TABLE = "42P01";

// ---------------------------------------------------------------------------------------------
// The rates. Showing up pays the most; miles pay second; every source has a daily cap.
// ---------------------------------------------------------------------------------------------
export const RATES = {
  welcome: 300,
  checkin: 15, // per goal check-in
  checkinDayCap: 45, // 3 goals' worth a day
  dayDone: 15, // every goal done that day
  footMile: 5, // run, walk, hike
  rideMile: 2,
  workoutPer20Min: 10, // swim, strength, yoga and anything else without miles
  distanceDayCap: 60, // shared by miles and workouts
  repsPer10: 1,
  repsDayCap: 30,
  cheer: 2,
  cheerDayCap: 10,
  plan: 30,
  prize: 300,
  medalSmall: 50,
  medalBig: 250,
  secret: 25,
} as const;

export const STREAK_BONUS: Record<number, number> = { 7: 50, 30: 200, 100: 500 };

const FOOT = new Set(["Run", "TrailRun", "VirtualRun", "Walk", "Hike"]);
const isRide = (t: string) => /Ride$/i.test(t) || t === "Velomobile" || t === "Handcycle";

export type Source =
  | "welcome" | "checkin" | "day_done" | "miles" | "workout" | "reps" | "streak" | "medal"
  | "cheer" | "plan" | "prize" | "spin" | "secret" | "buy" | "refund" | "upgrade" | "reversal";

// Sources that share one daily cap.
const CAP_GROUP: Partial<Record<Source, { group: string; cap: number }>> = {
  checkin: { group: "checkin", cap: RATES.checkinDayCap },
  miles: { group: "distance", cap: RATES.distanceDayCap },
  workout: { group: "distance", cap: RATES.distanceDayCap },
  reps: { group: "reps", cap: RATES.repsDayCap },
  cheer: { group: "cheer", cap: RATES.cheerDayCap },
};

type Candidate = { source: Source; ref: string; day: string; amount: number; note: string };
type LedgerRow = { id: string; source: Source; ref: string; day: string; delta: number };

// Is sql/26 in? Asked once per request. Before it runs, the game hides itself.
export const gameReady = cache(async (): Promise<boolean> => {
  await connection();
  try {
    // The table name is passed as a parameter on purpose: see "Every query carries a parameter"
    // in lib/db.ts.
    const [row] = await sql<{ ok: boolean }[]>`SELECT to_regclass(${"public.token_ledger"}) IS NOT NULL AS ok`;
    return row?.ok ?? false;
  } catch {
    return false;
  }
});

export async function getBalance(userId: string): Promise<number | null> {
  if (!(await gameReady())) return null;
  const [row] = await sql<{ balance: number }[]>`
    SELECT COALESCE(SUM(delta), 0)::int AS balance FROM public.token_ledger WHERE user_id = ${userId}
  `;
  return row?.balance ?? 0;
}

export type LedgerLine = { delta: number; source: Source; note: string | null; day: string };

// "How you earned it": the newest 40 rows, with reversals shown as their own line.
export async function getLedger(userId: string, limit = 40): Promise<LedgerLine[]> {
  if (!(await gameReady())) return [];
  return sql<LedgerLine[]>`
    SELECT delta, source, note, to_char(day, 'Mon FMDD') AS day
    FROM public.token_ledger
    WHERE user_id = ${userId}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `;
}

// Everything that SHOULD have paid, worked out from the real tables. Only days from the welcome
// grant on count: history before the game started pays the one welcome grant instead.
async function candidates(tx: postgres.TransactionSql, userId: string, startDay: string, startAt: string, tz: string): Promise<Candidate[]> {
  const out: Candidate[] = [];

  // Goal check-ins, oldest first so the daily cap pays the first three.
  const checkins = await tx<{ id: string; day: string; title: string }[]>`
    SELECT c.id, c.checkin_date::text AS day, g.title
    FROM public.checkins c
    JOIN public.goals g ON g.id = c.goal_id
    WHERE g.user_id = ${userId} AND c.checkin_date >= ${startDay}::date
    ORDER BY c.checkin_date, c.created_at
  `;
  for (const c of checkins) out.push({ source: "checkin", ref: c.id, day: c.day, amount: RATES.checkin, note: `Checked in: ${c.title}` });

  // Days where every goal that counted that day has a check-in (the day ring turned olive).
  const doneDays = await tx<{ day: string }[]>`
    SELECT d.day::text AS day
    FROM (SELECT DISTINCT c.checkin_date AS day
          FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
          WHERE g.user_id = ${userId} AND c.checkin_date >= ${startDay}::date) d
    WHERE NOT EXISTS (
      SELECT 1 FROM public.goals g
      WHERE g.user_id = ${userId}
        AND g.start_date <= d.day
        AND (g.end_date IS NULL OR g.end_date >= d.day)
        AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                        WHERE gp.goal_id = g.id AND gp.paused_on <= d.day
                          AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day))
        AND NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.goal_id = g.id AND c.checkin_date = d.day))
  `;
  for (const d of doneDays) out.push({ source: "day_done", ref: d.day, day: d.day, amount: RATES.dayDone, note: "Every goal done" });

  // Strava: miles on foot and by bike; time for everything else.
  const acts = await tx<{ id: string; day: string; sport_type: string; distance_m: number; moving_time_s: number; name: string }[]>`
    SELECT id::text, activity_date::text AS day, sport_type, distance_m::float8 AS distance_m, moving_time_s, name
    FROM public.strava_activities
    WHERE profile_id = ${userId} AND activity_date >= ${startDay}::date
    ORDER BY activity_date, id
  `;
  for (const a of acts) {
    const mi = a.distance_m / 1609.344;
    if (FOOT.has(a.sport_type) && mi > 0) {
      out.push({ source: "miles", ref: a.id, day: a.day, amount: Math.round(mi * RATES.footMile), note: `${mi.toFixed(1)} mi: ${a.name}` });
    } else if (isRide(a.sport_type) && mi > 0) {
      out.push({ source: "miles", ref: a.id, day: a.day, amount: Math.round(mi * RATES.rideMile), note: `${mi.toFixed(1)} mi ride: ${a.name}` });
    } else {
      const blocks = Math.floor(a.moving_time_s / 1200);
      if (blocks > 0) out.push({ source: "workout", ref: a.id, day: a.day, amount: blocks * RATES.workoutPer20Min, note: `${Math.round(a.moving_time_s / 60)} min: ${a.name}` });
    }
  }

  // Count goals (pushups): 1 token per 10 reps, one row per day.
  const reps = await tx<{ day: string; reps: number }[]>`
    SELECT s.set_date::text AS day, SUM(s.amount)::int AS reps
    FROM public.goal_sets s JOIN public.goals g ON g.id = s.goal_id
    WHERE g.user_id = ${userId} AND s.set_date >= ${startDay}::date
    GROUP BY s.set_date
  `;
  for (const r of reps) {
    const amount = Math.floor(r.reps / 10) * RATES.repsPer10;
    if (amount > 0) out.push({ source: "reps", ref: r.day, day: r.day, amount, note: `${r.reps.toLocaleString("en-US")} reps` });
  }

  // Cheers you gave.
  const cheers = await tx<{ ref: string; day: string; name: string }[]>`
    SELECT ch.checkin_id::text AS ref, (ch.created_at AT TIME ZONE ${tz})::date::text AS day,
           split_part(p.full_name, ' ', 1) AS name
    FROM public.cheers ch
    JOIN public.checkins c ON c.id = ch.checkin_id
    JOIN public.goals g ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE ch.from_user_id = ${userId} AND ch.created_at >= ${startAt}::timestamptz
    ORDER BY ch.created_at
  `;
  for (const c of cheers) out.push({ source: "cheer", ref: c.ref, day: c.day, amount: RATES.cheer, note: `Cheered ${c.name}` });

  // Medallions earned after the game started (history pays the welcome grant instead).
  const medals = await tx<{ code: string; label: string; tier: string; day: string }[]>`
    SELECT code, label, tier, (earned_at AT TIME ZONE ${tz})::date::text AS day
    FROM public.earned_milestones
    WHERE user_id = ${userId} AND NOT backfill AND earned_at >= ${startAt}::timestamptz
      AND code NOT LIKE '\\_init%'
  `;
  for (const m of medals) {
    const streak = /^streak:(\d+)$/.exec(m.code);
    if (streak) {
      const bonus = STREAK_BONUS[Number(streak[1])];
      if (bonus) out.push({ source: "streak", ref: m.code, day: m.day, amount: bonus, note: `${streak[1]}-day streak` });
      continue;
    }
    out.push({ source: "medal", ref: m.code, day: m.day, amount: m.tier === "big" ? RATES.medalBig : RATES.medalSmall, note: `Medallion: ${m.label}` });
  }

  // Workout plans you said yes to, on a day you also worked out or checked in.
  const plans = await tx<{ id: string; day: string; sport: string }[]>`
    SELECT wp.id::text, wp.plan_date::text AS day, wp.sport
    FROM public.workout_plan_people pp
    JOIN public.workout_plans wp ON wp.id = pp.plan_id
    WHERE pp.user_id = ${userId} AND pp.going AND wp.plan_date >= ${startDay}::date
      AND (EXISTS (SELECT 1 FROM public.strava_activities a WHERE a.profile_id = ${userId} AND a.activity_date = wp.plan_date)
           OR EXISTS (SELECT 1 FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
                      WHERE g.user_id = ${userId} AND c.checkin_date = wp.plan_date))
  `;
  for (const p of plans) out.push({ source: "plan", ref: p.id, day: p.day, amount: RATES.plan, note: `Showed up: family ${p.sport}` });

  // Monthly prize wins.
  const prizes = await tx<{ month: string; day: string }[]>`
    SELECT pr.month::text AS month, (COALESCE(pr.awarded_at, now()) AT TIME ZONE ${tz})::date::text AS day
    FROM public.monthly_prize_winners w JOIN public.monthly_prizes pr ON pr.id = w.prize_id
    WHERE w.user_id = ${userId} AND pr.awarded_at >= ${startAt}::timestamptz
  `;
  for (const p of prizes) out.push({ source: "prize", ref: p.month, day: p.day, amount: RATES.prize, note: "Won the monthly prize" });

  return out;
}

// The sweep. Returns how many tokens it just added (for the coins that fly in).
export async function settleTokens(userId: string, tz: string, today: string): Promise<number> {
  if (!(await gameReady())) return 0;
  return sql.begin(async (tx) => {
    // One sweep per person at a time, so two tabs can't both pay the same daily cap.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${"tokens:" + userId}))`;

    let [welcome] = await tx<{ day: string; created_at: string }[]>`
      SELECT day::text, created_at::text FROM public.token_ledger
      WHERE user_id = ${userId} AND source = 'welcome'
    `;
    let added = 0;
    if (!welcome) {
      [welcome] = await tx<{ day: string; created_at: string }[]>`
        INSERT INTO public.token_ledger (user_id, delta, source, ref, day, note)
        VALUES (${userId}, ${RATES.welcome}, 'welcome', ${userId}, ${today}, 'Welcome to the game')
        RETURNING day::text, created_at::text
      `;
      added += RATES.welcome;
    }

    const want = await candidates(tx, userId, welcome.day, welcome.created_at, tz);
    const have = await tx<LedgerRow[]>`
      SELECT id::text, source, ref, day::text, delta FROM public.token_ledger WHERE user_id = ${userId}
    `;
    // A ref can be paid, undone, and paid again (undo a check-in day, then finish it again):
    // the second payment gets ref 'X#2', so the unique key still holds. baseRef strips that.
    const baseRef = (r: string) => r.split("#")[0];
    const key = (s: string, r: string) => `${s}|${baseRef(r)}`;
    const reversed = new Set(have.filter((h) => h.source === "reversal").map((h) => h.ref));
    const rowsFor = new Map<string, LedgerRow[]>();
    for (const h of have) {
      if (h.source === "reversal") continue;
      const k = key(h.source, h.ref);
      rowsFor.set(k, [...(rowsFor.get(k) ?? []), h]);
    }
    const wanted = new Set(want.map((c) => key(c.source, c.ref)));

    // What each capped group already paid each day (net of reversals).
    const byId = new Map(have.map((h) => [h.id, h]));
    const used = new Map<string, number>();
    const capKey = (group: string, day: string) => `${group}|${day}`;
    const addUsed = (source: Source, day: string, delta: number) => {
      const g = CAP_GROUP[source];
      if (g) used.set(capKey(g.group, day), (used.get(capKey(g.group, day)) ?? 0) + delta);
    };
    for (const h of have) {
      const row = h.source === "reversal" ? byId.get(h.ref) : h;
      if (row) addUsed(row.source, row.day, h.delta);
    }

    const inserts: { user_id: string; delta: number; source: string; ref: string; day: string; note: string }[] = [];

    // 1. Reverse what was paid for something that no longer exists.
    const reversible: Source[] = ["checkin", "day_done", "miles", "workout", "cheer", "plan"];
    for (const [k, rows] of rowsFor) {
      if (wanted.has(k)) continue;
      for (const h of rows) {
        if (!reversible.includes(h.source) || reversed.has(h.id)) continue;
        inserts.push({ user_id: userId, delta: -h.delta, source: "reversal", ref: h.id, day: h.day, note: "Undone" });
        addUsed(h.source, h.day, -h.delta);
      }
    }

    // 2. Pay what isn't paid now, inside each day's cap. Something the cap leaves at 0 is skipped,
    //    not saved, so it can still pay if room opens up later that day.
    for (const c of want) {
      if (c.source === "reps") continue; // settled below, as a running total per day
      const rows = rowsFor.get(key(c.source, c.ref)) ?? [];
      if (rows.some((h) => !reversed.has(h.id))) continue;
      let amount = c.amount;
      const g = CAP_GROUP[c.source];
      if (g) amount = Math.min(amount, Math.max(0, g.cap - (used.get(capKey(g.group, c.day)) ?? 0)));
      if (amount <= 0) continue;
      addUsed(c.source, c.day, amount);
      const ref = rows.length === 0 ? c.ref : `${c.ref}#${rows.length + 1}`;
      inserts.push({ user_id: userId, delta: amount, source: c.source, ref, day: c.day, note: c.note });
    }

    // 3. Reps grow set by set through the day, so each day keeps a running total: if the day now
    //    owes more (or less, after an undone set) than it has paid, one adjusting row makes up the
    //    difference ('2026-12-03#2', '#3'...). The day's cap is already inside the amount owed.
    const repDays = new Set([
      ...want.filter((c) => c.source === "reps").map((c) => c.ref),
      ...have.filter((h) => h.source === "reps").map((h) => baseRef(h.ref)),
    ]);
    for (const day of repDays) {
      const c = want.find((w) => w.source === "reps" && w.ref === day);
      const owed = Math.min(RATES.repsDayCap, c?.amount ?? 0);
      const rows = rowsFor.get(key("reps", day)) ?? [];
      const paidNet = rows.reduce((sum, h) => sum + h.delta, 0);
      if (owed === paidNet) continue;
      inserts.push({
        user_id: userId,
        delta: owed - paidNet,
        source: "reps",
        ref: rows.length === 0 ? day : `${day}#${rows.length + 1}`,
        day,
        note: c?.note ?? "Reps undone",
      });
    }

    if (inserts.length > 0) {
      await tx`INSERT INTO public.token_ledger ${tx(inserts)} ON CONFLICT (user_id, source, ref) DO NOTHING`;
      added += inserts.reduce((s, r) => s + r.delta, 0);
    }
    return added;
  });
}

// Safe wrapper for pages and actions: the game must never break the real app. It also never
// holds one up: past the deadline the sweep is skipped (it is idempotent, so the next one pays).
export async function settleQuietly(userId: string, tz: string, today: string): Promise<void> {
  try {
    await withDeadline(settleTokens(userId, tz, today), OPTIONAL_DB_MS, "Token settle");
  } catch (err) {
    if (pgErrorCode(err) !== PG_UNDEFINED_TABLE) console.error("Token settle failed:", err);
  }
}

// Pay a one-off (a spin, a secret) inside someone else's transaction.
export async function payOnce(
  tx: postgres.TransactionSql,
  row: { userId: string; delta: number; source: Source; ref: string; day: string; note: string },
): Promise<boolean> {
  const res = await tx`
    INSERT INTO public.token_ledger (user_id, delta, source, ref, day, note)
    VALUES (${row.userId}, ${row.delta}, ${row.source}, ${row.ref}, ${row.day}, ${row.note})
    ON CONFLICT (user_id, source, ref) DO NOTHING
    RETURNING id
  `;
  return res.length > 0;
}

export async function balanceIn(tx: postgres.TransactionSql, userId: string): Promise<number> {
  const [row] = await tx<{ b: number }[]>`SELECT COALESCE(SUM(delta), 0)::int AS b FROM public.token_ledger WHERE user_id = ${userId}`;
  return row?.b ?? 0;
}
