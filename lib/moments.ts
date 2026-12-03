import "server-only";
import { connection } from "next/server";
import { sql } from "./db";
import {
  DAY_REPS,
  DISTANCE_SLACK,
  LIFETIME_MILES,
  LIFETIME_REPS,
  PACE,
  SINGLES,
  SPORT_LIFETIME,
  STREAKS,
  clock,
} from "./medallion-face";

// Races and big days, milestones, medallions, and earned celebrations (sql/22, sql/24).
//
// How a medallion gets earned: every time someone opens Today, earnMilestones() reads the family's
// Strava activities, logged sets, check-in streaks, best efforts, and race results, compares them
// with the ladders in lib/medallion-face.ts, and inserts any newly crossed ones. Nothing to enter by
// hand. Each one remembers the day it was really earned (earned_on), found from history.
//
// New or old?
//   new       crossed in the last 14 days, after this person's first check: the full-screen
//             celebration (or a toast) plays once, next time they open Today.
//   history   found in older activity (a first check, a newly connected Strava, a best effort read
//             from a run two years ago): backfill = true. These never interrupt. Today shows one
//             quiet "From your history" card listing them, once.

// The distance sports, the same rule as Volume and the Journey: runs, rides, walks, and hikes.
const DISTANCE = `(a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride' OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')`;
const M_PER_MI = 1609.344;
const FT_PER_M = 3.28084;
const HISTORY_DAYS = 14;
const n = (x: number) => Math.round(x).toLocaleString("en-US");

// Which Strava sport types belong to each medallion sport. Walks and hikes are separate for
// single-activity medallions (a hike is about climbing) and together for lifetime walking miles.
const SPORT_SQL = `CASE
  WHEN a.sport_type LIKE '%Run'  THEN 'run'
  WHEN a.sport_type LIKE '%Ride' THEN 'ride'
  WHEN a.sport_type LIKE '%Swim' THEN 'swim'
  WHEN a.sport_type = 'Hike'     THEN 'hike'
  WHEN a.sport_type LIKE '%Walk' THEN 'walk'
END`;
const NOUN: Record<string, string> = { run: "run", walk: "walk", ride: "ride", swim: "swim", hike: "hike" };

// A fun line for a mileage number, using places the family knows.
function milesLine(mi: number): string {
  if (mi >= 2800) return `That's coast to coast, ${(mi / 2800).toFixed(1).replace(/\.0$/, "")} times over.`;
  if (mi >= 690) return `That's farther than Provo to Los Angeles (690 miles), ${(mi / 690).toFixed(1).replace(/\.0$/, "")} times.`;
  if (mi >= 90) return `That's Provo to Salt Lake and back, ${Math.floor(mi / 90)} times.`;
  return `That's Provo to Salt Lake, ${Math.floor(mi / 45)} times.`;
}

// "2026-10-12" -> "Oct 12"
function dayLabel(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

type Earned = {
  user_id: string;
  code: string;
  label: string;
  detail: string | null;
  tier: "small" | "big";
  value: number;
  earned_on: string | null; // NULL = today
};

// ------------------------------------------------------------
// Earning: check everyone in the family, insert what's new
// ------------------------------------------------------------
export async function earnMilestones(familyId: string): Promise<void> {
  // Every single-activity line as one small table, so one query finds the first activity that
  // reached each one. Hikes compare feet climbed; everything else compares distance.
  const singleLines = Object.entries(SINGLES).flatMap(([sport, lines]) =>
    lines.map((l) => ({ sport, key: l.key, need: sport === "hike" ? l.m : l.m * DISTANCE_SLACK })),
  );
  const lifeLines = [
    ...LIFETIME_MILES.map((r) => ({ grp: "all", at: r.at })),
    ...Object.entries(SPORT_LIFETIME).flatMap(([grp, rungs]) => rungs.map((r) => ({ grp, at: r.at }))),
  ];
  const paceLines = Object.entries(PACE).flatMap(([dist, rungs]) =>
    rungs.map((r) => ({ dist, effort: dist === "mile" ? "1 mile" : "5k", metal: r.metal, under: r.at })),
  );

  const [people, singles, firsts, lifetime, reps, dayReps, streaks, pace, races, personal, inits] = await Promise.all([
    sql<{ id: string }[]>`SELECT id FROM public.profiles WHERE family_id = ${familyId}`,
    // The first day each person reached each single-activity line.
    sql<{ user_id: string; sport: string; key: string; day: string }[]>`
      SELECT a.profile_id AS user_id, t.sport, t.key, MIN(a.activity_date)::text AS day
      FROM public.strava_activities a
      JOIN public.profiles p ON p.id = a.profile_id
      JOIN json_to_recordset(${sql.json(singleLines)}::json) AS t(sport text, key text, need float8)
        ON t.sport = ${sql.unsafe(SPORT_SQL)}
       AND (CASE WHEN t.sport = 'hike' THEN COALESCE(a.elevation_gain_m, 0) * ${FT_PER_M}
                 ELSE a.distance_m END) >= t.need
      WHERE p.family_id = ${familyId}
      GROUP BY 1, 2, 3
    `,
    // Each person's first activity in each sport.
    sql<{ user_id: string; sport: string; day: string }[]>`
      SELECT a.profile_id AS user_id, ${sql.unsafe(SPORT_SQL)} AS sport, MIN(a.activity_date)::text AS day
      FROM public.strava_activities a
      JOIN public.profiles p ON p.id = a.profile_id
      WHERE p.family_id = ${familyId} AND ${sql.unsafe(SPORT_SQL)} IS NOT NULL
      GROUP BY 1, 2
    `,
    // Lifetime miles (all distance sports, and runs, walks + hikes, rides on their own): a running
    // total by day, and the first day it reached each line.
    sql<{ user_id: string; grp: string; at: number; day: string | null; total: number }[]>`
      WITH daily AS (
          SELECT a.profile_id, g.grp, a.activity_date, SUM(a.distance_m) AS m
          FROM public.strava_activities a
          JOIN public.profiles p ON p.id = a.profile_id
          CROSS JOIN LATERAL (VALUES
              ('all',  ${sql.unsafe(DISTANCE)}),
              ('run',  a.sport_type LIKE '%Run'),
              ('walk', a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'),
              ('ride', a.sport_type LIKE '%Ride')
          ) AS g(grp, ok)
          WHERE p.family_id = ${familyId} AND g.ok
          GROUP BY 1, 2, 3
      ), running AS (
          SELECT profile_id, grp, activity_date,
                 SUM(m) OVER (PARTITION BY profile_id, grp ORDER BY activity_date) / ${M_PER_MI} AS mi,
                 SUM(m) OVER (PARTITION BY profile_id, grp) / ${M_PER_MI} AS total
          FROM daily
      )
      SELECT r.profile_id AS user_id, r.grp, t.at::float8 AS at,
             MIN(r.activity_date)::text AS day, MAX(r.total)::float8 AS total
      FROM running r
      JOIN json_to_recordset(${sql.json(lifeLines)}::json) AS t(grp text, at float8)
        ON t.grp = r.grp AND r.mi >= t.at
      GROUP BY 1, 2, 3
    `,
    // Lifetime reps per unit ("pushups"), across all of a person's count goals with that unit,
    // with the day the running total passed each line.
    sql<{ user_id: string; unit: string; at: number; day: string; total: number }[]>`
      WITH daily AS (
          SELECT g.user_id, lower(COALESCE(NULLIF(g.unit, ''), 'reps')) AS unit, s.set_date, SUM(s.amount) AS amt
          FROM public.goal_sets s
          JOIN public.goals g    ON g.id = s.goal_id
          JOIN public.profiles p ON p.id = g.user_id
          WHERE p.family_id = ${familyId}
          GROUP BY 1, 2, 3
      ), running AS (
          SELECT user_id, unit, set_date,
                 SUM(amt) OVER (PARTITION BY user_id, unit ORDER BY set_date) AS cum,
                 SUM(amt) OVER (PARTITION BY user_id, unit) AS total
          FROM daily
      )
      SELECT r.user_id, r.unit, t.at::float8 AS at, MIN(r.set_date)::text AS day, MAX(r.total)::float8 AS total
      FROM running r
      JOIN unnest(${LIFETIME_REPS.map((x) => x.at)}::int[]) AS t(at) ON r.cum >= t.at
      GROUP BY 1, 2, 3
    `,
    // Most reps in one day: the first day each line was reached.
    sql<{ user_id: string; unit: string; at: number; day: string }[]>`
      WITH daily AS (
          SELECT g.user_id, lower(COALESCE(NULLIF(g.unit, ''), 'reps')) AS unit, s.set_date, SUM(s.amount) AS amt
          FROM public.goal_sets s
          JOIN public.goals g    ON g.id = s.goal_id
          JOIN public.profiles p ON p.id = g.user_id
          WHERE p.family_id = ${familyId}
          GROUP BY 1, 2, 3
      )
      SELECT d.user_id, d.unit, t.at::float8 AS at, MIN(d.set_date)::text AS day
      FROM daily d
      JOIN unnest(${DAY_REPS}::int[]) AS t(at) ON d.amt >= t.at
      GROUP BY 1, 2, 3
    `,
    // Streaks: days in a row with a check-in on any one goal. Gaps and islands: checkin_date minus
    // its row number is the same for every day of one unbroken run. A streak of N was reached on
    // its first day + N - 1.
    sql<{ user_id: string; at: number; day: string }[]>`
      WITH islands AS (
          SELECT g.user_id, MIN(x.checkin_date) AS first_day, COUNT(*) AS len
          FROM (SELECT c.goal_id, c.checkin_date,
                       c.checkin_date - (ROW_NUMBER() OVER (PARTITION BY c.goal_id ORDER BY c.checkin_date))::int AS island
                FROM public.checkins c) x
          JOIN public.goals g    ON g.id = x.goal_id
          JOIN public.profiles p ON p.id = g.user_id
          WHERE p.family_id = ${familyId}
          GROUP BY g.user_id, x.goal_id, x.island
      )
      SELECT i.user_id, t.at::float8 AS at, MIN(i.first_day + t.at - 1)::text AS day
      FROM islands i
      JOIN unnest(${STREAKS.map((x) => x.at)}::int[]) AS t(at) ON i.len >= t.at
      GROUP BY 1, 2
    `,
    // Fastest mile and 5K (Strava best efforts, sql/24): the first run under each line, and its time.
    sql<{ user_id: string; dist: string; metal: string; day: string; secs: number }[]>`
      SELECT DISTINCT ON (a.profile_id, t.dist, t.metal)
             a.profile_id AS user_id, t.dist, t.metal, a.activity_date::text AS day, e.elapsed_s::float8 AS secs
      FROM public.strava_best_efforts e
      JOIN public.strava_activities a ON a.id = e.activity_id
      JOIN public.profiles p ON p.id = a.profile_id
      JOIN json_to_recordset(${sql.json(paceLines)}::json) AS t(dist text, effort text, metal text, under int)
        ON e.name = t.effort AND e.elapsed_s < t.under
      WHERE p.family_id = ${familyId}
      ORDER BY a.profile_id, t.dist, t.metal, a.activity_date, e.elapsed_s
    `,
    sql<{ user_id: string; event_id: string; title: string; result_seconds: number; day: string }[]>`
      SELECT ep.user_id, e.id AS event_id, e.title, ep.result_seconds, e.event_date::text AS day
      FROM public.event_people ep
      JOIN public.events e ON e.id = ep.event_id
      WHERE e.family_id = ${familyId} AND ep.result_seconds IS NOT NULL
    `,
    getPersonalMilestoneRows(familyId),
    sql<{ user_id: string }[]>`
      SELECT em.user_id FROM public.earned_milestones em
      JOIN public.profiles p ON p.id = em.user_id
      WHERE p.family_id = ${familyId} AND em.code = '_init:medals'
    `,
  ]);

  const met: Earned[] = [];
  for (const s of singles) {
    const line = SINGLES[s.sport as keyof typeof SINGLES]?.find((l) => l.key === s.key);
    if (!line) continue;
    met.push({
      user_id: s.user_id,
      code: `${s.sport}:${s.key}`,
      label: line.label,
      detail: `From your ${NOUN[s.sport]} on ${dayLabel(s.day)}.`,
      tier: line.celebrate,
      value: line.m,
      earned_on: s.day,
    });
  }
  for (const f of firsts) {
    met.push({
      user_id: f.user_id,
      code: `first:${f.sport}`,
      label: `First ${NOUN[f.sport]}`,
      detail: `Your first ${NOUN[f.sport]} on the app, ${dayLabel(f.day)}.`,
      tier: "small",
      value: 1,
      earned_on: f.day,
    });
  }
  for (const l of lifetime) {
    if (!l.day) continue;
    const metal = (l.grp === "all" ? LIFETIME_MILES : SPORT_LIFETIME[l.grp as keyof typeof SPORT_LIFETIME]).find((r) => r.at === l.at)?.metal;
    const what = l.grp === "all" ? "miles" : l.grp === "walk" ? "walking miles" : `${NOUN[l.grp]} miles`;
    met.push({
      user_id: l.user_id,
      code: l.grp === "all" ? `miles:${l.at}` : `life:${l.grp}:${l.at}`,
      label: `${n(l.at)} ${what}`,
      detail: milesLine(l.at),
      tier: metal === "bronze" ? "small" : "big",
      value: l.total,
      earned_on: l.day,
    });
  }
  for (const r of reps) {
    met.push({
      user_id: r.user_id,
      code: `reps:${r.unit}:${r.at}`,
      label: `${n(r.at)} ${r.unit}`,
      detail: "Every single one counted.",
      tier: r.at >= 10000 ? "big" : "small",
      value: r.total,
      earned_on: r.day,
    });
  }
  for (const d of dayReps) {
    met.push({
      user_id: d.user_id,
      code: `day:${d.unit}:${d.at}`,
      label: `${n(d.at)} ${d.unit} in a day`,
      detail: `${n(d.at)} ${d.unit} on ${dayLabel(d.day)}.`,
      tier: d.at >= 200 ? "big" : "small",
      value: d.at,
      earned_on: d.day,
    });
  }
  for (const s of streaks) {
    met.push({
      user_id: s.user_id,
      code: `streak:${s.at}`,
      label: `${s.at} days in a row`,
      detail: s.at >= 30 ? "A habit now." : "A full week, no gaps.",
      tier: s.at >= 30 ? "big" : "small",
      value: s.at,
      earned_on: s.day,
    });
  }
  for (const p of pace) {
    const rung = PACE[p.dist as keyof typeof PACE].find((r) => r.metal === p.metal)!;
    const name = p.dist === "mile" ? "mile" : "5K";
    met.push({
      user_id: p.user_id,
      code: `pace:${p.dist}:${p.metal}`,
      label: `${name === "mile" ? "Mile" : "5K"} under ${clock(rung.at)}`,
      detail: `A ${clock(p.secs)} ${name} inside your run on ${dayLabel(p.day)}.`,
      tier: p.metal === "bronze" ? "small" : "big",
      value: p.secs,
      earned_on: p.day,
    });
  }
  for (const r of races) {
    met.push({
      user_id: r.user_id,
      code: `race:${r.event_id}`,
      label: `Finished ${r.title}`,
      detail: `Time: ${formatSeconds(r.result_seconds)}`,
      tier: "big",
      value: r.result_seconds,
      earned_on: r.day,
    });
  }
  for (const p of personal) {
    if (p.progress >= Number(p.target)) {
      met.push({ user_id: p.user_id, code: `pm:${p.id}`, label: p.title, detail: `${n(Number(p.target))} ${p.metric === "miles" ? "miles" : p.unit}. Done.`, tier: "big", value: p.progress, earned_on: null });
    }
  }

  // A person's first check with medallions marks everything found as history, so day one shows
  // one quiet card instead of a dozen celebrations. '_init:medals' remembers that it happened.
  // After that, anything earned on an activity more than 14 days old is history too (a newly
  // connected Strava, a best effort read from an old run).
  const initialized = new Set(inits.map((r) => r.user_id));
  const fresh = people.filter((p) => !initialized.has(p.id)).map((p) => p.id);
  const rows = [
    ...met.map((m) => ({ ...m, backfill: !initialized.has(m.user_id) })),
    ...fresh.map((id) => ({ user_id: id, code: "_init:medals", label: "init", detail: null, tier: "small" as const, value: 0, earned_on: null, backfill: true })),
  ];
  if (rows.length === 0) return;
  // Already earned (sql/22 rows included): keep the row, and fill in its real date if missing.
  await sql`
    INSERT INTO public.earned_milestones AS em (user_id, code, label, detail, tier, value, earned_on, backfill, seen_at)
    SELECT x.user_id, x.code, x.label, x.detail, x.tier, x.value, x.earned_on,
           x.backfill OR COALESCE(x.earned_on < CURRENT_DATE - ${HISTORY_DAYS}::int, false),
           CASE WHEN x.code = '_init:medals' THEN now() END
    FROM json_to_recordset(${sql.json(rows)}::json)
         AS x(user_id uuid, code text, label text, detail text, tier text, value numeric, earned_on date, backfill boolean)
    ON CONFLICT (user_id, code) DO UPDATE
      SET earned_on = COALESCE(em.earned_on, EXCLUDED.earned_on)
      WHERE em.earned_on IS NULL AND EXCLUDED.earned_on IS NOT NULL
  `;
}

export function formatSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

// ------------------------------------------------------------
// Celebrations, the history card, and the trophy case
// ------------------------------------------------------------
export type EarnedMilestone = {
  user_id: string;
  first_name: string;
  code: string;
  label: string;
  detail: string | null;
  tier: "small" | "big";
  value: number | null;
  earned_at: string; // "Dec 2": the day it was really earned
};

const EARNED_SELECT = (fmt: string) => sql`
  SELECT em.user_id, split_part(p.full_name, ' ', 1) AS first_name, em.code, em.label, em.detail, em.tier,
         em.value::float8 AS value,
         to_char(COALESCE(em.earned_on, (em.earned_at AT TIME ZONE p.timezone)::date), ${fmt}) AS earned_at
  FROM public.earned_milestones em
  JOIN public.profiles p ON p.id = em.user_id
`;

// Yours, new, not celebrated yet, biggest first.
export async function getMyUncelebrated(meId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    ${EARNED_SELECT("Mon FMDD")}
    WHERE em.user_id = ${meId} AND em.seen_at IS NULL AND NOT em.backfill AND em.code NOT LIKE '\\_init%'
    ORDER BY (em.tier = 'big') DESC, em.value DESC
  `;
}

// Yours, found in your history and not shown yet: the "From your history" card on Today.
export async function getMyHistoryMedals(meId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    ${EARNED_SELECT("Mon FMDD, YYYY")}
    WHERE em.user_id = ${meId} AND em.seen_at IS NULL AND em.backfill AND em.code NOT LIKE '\\_init%'
    ORDER BY COALESCE(em.earned_on, em.earned_at::date) DESC, (em.tier = 'big') DESC,
             (em.code LIKE '%:gold') DESC, (em.code LIKE '%:silver') DESC, em.value DESC
  `;
}

// The family's new milestones (last 3 days), for the "Mom hit 1,000 miles" line on Today.
export async function getFamilyMoments(familyId: string, meId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    ${EARNED_SELECT("Mon FMDD")}
    WHERE p.family_id = ${familyId}
      AND em.user_id <> ${meId}
      AND NOT em.backfill
      AND em.code NOT LIKE '\\_init%'
      AND em.earned_at > now() - INTERVAL '3 days'
    ORDER BY em.earned_at DESC
    LIMIT 5
  `;
}

// Everything a person has earned, newest first.
export async function getTrophies(userId: string, familyId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    ${EARNED_SELECT("Mon FMDD, YYYY")}
    WHERE em.user_id = ${userId} AND p.family_id = ${familyId} AND em.code NOT LIKE '\\_init%'
    ORDER BY COALESCE(em.earned_on, em.earned_at::date) DESC, (em.tier = 'big') DESC, em.value DESC
  `;
}

// ------------------------------------------------------------
// Next up: the next medallion on each ladder this person has started
// ------------------------------------------------------------
export type NextUp = { code: string; label: string; hint: string };

export async function getNextUp(userId: string, earnedCodes: Set<string>): Promise<NextUp[]> {
  await connection();
  const [row] = await sql<
    { longest_run: number; longest_walk: number; longest_ride: number; most_climb_ft: number; all_mi: number }[]
  >`
    SELECT COALESCE(MAX(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run'), 0)::float8  / ${M_PER_MI} AS longest_run,
           COALESCE(MAX(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Walk'), 0)::float8 / ${M_PER_MI} AS longest_walk,
           COALESCE(MAX(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Ride'), 0)::float8 / ${M_PER_MI} AS longest_ride,
           COALESCE(MAX(a.elevation_gain_m) FILTER (WHERE a.sport_type = 'Hike'), 0)::float8 * ${FT_PER_M} AS most_climb_ft,
           COALESCE(SUM(a.distance_m) FILTER (WHERE ${sql.unsafe(DISTANCE)}), 0)::float8 / ${M_PER_MI} AS all_mi
    FROM public.strava_activities a
    WHERE a.profile_id = ${userId}
  `;
  if (!row) return [];
  const out: NextUp[] = [];
  const one = (x: number) => (x >= 10 ? Math.round(x).toString() : x.toFixed(1));
  // Single-activity ladders: only for sports this person already does.
  const ladders: [keyof typeof SINGLES, number, string][] = [
    ["run", row.longest_run, "Longest run so far"],
    ["ride", row.longest_ride, "Longest ride so far"],
    ["walk", row.longest_walk, "Longest walk so far"],
  ];
  for (const [sport, best, words] of ladders) {
    if (best <= 0) continue;
    const next = SINGLES[sport].find((l) => !earnedCodes.has(`${sport}:${l.key}`));
    if (next) out.push({ code: `${sport}:${next.key}`, label: next.label, hint: `${words}: ${one(best)} mi` });
  }
  if (row.most_climb_ft > 0) {
    const next = SINGLES.hike.find((l) => !earnedCodes.has(`hike:${l.key}`));
    if (next) out.push({ code: `hike:${next.key}`, label: next.label, hint: `Biggest climb: ${n(row.most_climb_ft)} ft` });
  }
  const nextMiles = LIFETIME_MILES.find((r) => !earnedCodes.has(`miles:${r.at}`));
  if (nextMiles && row.all_mi > 0) {
    out.push({ code: `miles:${nextMiles.at}`, label: `${n(nextMiles.at)} miles`, hint: `${n(row.all_mi)} of ${n(nextMiles.at)}` });
  }
  return out.slice(0, 4);
}

// ------------------------------------------------------------
// Personal milestones ("1,000 miles this year")
// ------------------------------------------------------------
export type PersonalMilestone = {
  id: string;
  user_id: string;
  title: string;
  metric: "miles" | "reps";
  sport: string | null;
  unit: string | null;
  target: number;
  start_date: string;
  target_date: string | null;
  progress: number;
  done: boolean;
  days_in: number; // days since start, at least 1
};

async function getPersonalMilestoneRows(familyId: string, userId?: string) {
  return sql<PersonalMilestone[]>`
    SELECT pm.id, pm.user_id, pm.title, pm.metric, pm.sport, pm.unit, pm.target::float8 AS target,
           pm.start_date::text, pm.target_date::text,
           (CASE WHEN pm.metric = 'miles' THEN
                (SELECT COALESCE(SUM(a.distance_m), 0) / ${M_PER_MI}
                 FROM public.strava_activities a
                 WHERE a.profile_id = pm.user_id
                   AND a.activity_date >= pm.start_date
                   AND (CASE pm.sport WHEN 'Run'  THEN a.sport_type LIKE '%Run'
                                      WHEN 'Ride' THEN a.sport_type LIKE '%Ride'
                                      WHEN 'Walk' THEN a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'
                                      ELSE ${sql.unsafe(DISTANCE)} END))
            ELSE
                (SELECT COALESCE(SUM(s.amount), 0)
                 FROM public.goal_sets s JOIN public.goals g ON g.id = s.goal_id
                 WHERE g.user_id = pm.user_id
                   AND lower(COALESCE(NULLIF(g.unit, ''), 'reps')) = lower(pm.unit)
                   AND s.set_date >= pm.start_date)
            END)::float8 AS progress,
           EXISTS (SELECT 1 FROM public.earned_milestones em
                   WHERE em.user_id = pm.user_id AND em.code = 'pm:' || pm.id) AS done,
           GREATEST(CURRENT_DATE - pm.start_date + 1, 1)::int AS days_in
    FROM public.personal_milestones pm
    JOIN public.profiles p ON p.id = pm.user_id
    WHERE p.family_id = ${familyId}
      AND (${userId ?? null}::uuid IS NULL OR pm.user_id = ${userId ?? null}::uuid)
    ORDER BY pm.created_at
  `;
}

export async function getPersonalMilestones(familyId: string, userId?: string): Promise<PersonalMilestone[]> {
  await connection();
  return getPersonalMilestoneRows(familyId, userId);
}

// "At your pace, about Feb 14": the average per day since the start, carried forward.
// Needs a week of history first, so one big day doesn't promise a silly date.
export function projectedDate(m: PersonalMilestone, today: string): string | null {
  if (m.progress <= 0 || m.progress >= m.target || m.days_in < 7) return null;
  const perDay = m.progress / m.days_in;
  const days = Math.ceil((m.target - m.progress) / perDay);
  if (days > 3650) return null;
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// ------------------------------------------------------------
// Races and big days
// ------------------------------------------------------------
export type FamilyEvent = {
  id: string;
  title: string;
  kind: string;
  event_date: string;
  start_time: string | null; // "07:00"
  location: string | null;
  distance_mi: number | null;
  link: string | null;
  created_by: string | null;
  days_away: number; // negative once it's past
  people: { id: string; full_name: string; avatar_url: string | null; result_seconds: number | null; result_note: string | null }[];
  in: boolean; // the viewer is in
  my_result: number | null;
};

const EVENT_SELECT = (meId: string, today: string) => sql`
  SELECT e.id, e.title, e.kind, e.event_date::text, to_char(e.start_time, 'HH24:MI') AS start_time,
         e.location, e.distance_mi::float8 AS distance_mi, e.link, e.created_by,
         (e.event_date - ${today}::date)::int AS days_away,
         COALESCE((SELECT json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
                                                     'result_seconds', ep.result_seconds, 'result_note', ep.result_note)
                                   ORDER BY ep.result_seconds NULLS LAST, ep.joined_at)
                   FROM public.event_people ep JOIN public.profiles p ON p.id = ep.user_id
                   WHERE ep.event_id = e.id), '[]') AS people,
         EXISTS (SELECT 1 FROM public.event_people ep WHERE ep.event_id = e.id AND ep.user_id = ${meId}) AS "in",
         (SELECT ep.result_seconds FROM public.event_people ep WHERE ep.event_id = e.id AND ep.user_id = ${meId}) AS my_result
  FROM public.events e
`;

// Upcoming big days, plus the last 60 days (for results), soonest first.
export async function getFamilyEvents(familyId: string, meId: string, today: string): Promise<FamilyEvent[]> {
  await connection();
  return sql<FamilyEvent[]>`
    ${EVENT_SELECT(meId, today)}
    WHERE e.family_id = ${familyId} AND e.event_date >= ${today}::date - 60
    ORDER BY (e.event_date < ${today}::date), CASE WHEN e.event_date >= ${today}::date THEN e.event_date END,
             e.event_date DESC
  `;
}

// The countdown on Today: your next big day, or one from the last 3 days that still needs your
// result ("How did it go?").
// starts_at_ms = when it starts (its start time, or 8 AM) on the viewer's clock, as epoch ms,
// so the phone can tick down the last 24 hours without knowing about timezones.
export async function getMyNextEvent(
  familyId: string,
  meId: string,
  today: string,
  timezone: string,
): Promise<(FamilyEvent & { starts_at_ms: number }) | null> {
  await connection();
  const [row] = await sql<(FamilyEvent & { starts_at_ms: number })[]>`
    SELECT x.*,
           (EXTRACT(EPOCH FROM ((x.event_date::date + COALESCE(x.start_time::time, '08:00'::time))
                                AT TIME ZONE ${timezone})) * 1000)::float8 AS starts_at_ms
    FROM (
      ${EVENT_SELECT(meId, today)}
      JOIN public.event_people mine ON mine.event_id = e.id AND mine.user_id = ${meId}
      WHERE e.family_id = ${familyId}
        AND (e.event_date >= ${today}::date
             OR (e.event_date >= ${today}::date - 3 AND mine.result_seconds IS NULL))
      ORDER BY e.event_date
      LIMIT 1
    ) x
  `;
  return row ?? null;
}

// The training line under a countdown: your Strava miles this week (Sunday through today).
export async function getMyMilesThisWeek(meId: string, sunday: string, today: string): Promise<number> {
  await connection();
  const [row] = await sql<{ miles: number }[]>`
    SELECT (COALESCE(SUM(a.distance_m), 0) / ${M_PER_MI})::float8 AS miles
    FROM public.strava_activities a
    WHERE a.profile_id = ${meId} AND a.activity_date BETWEEN ${sunday}::date AND ${today}::date
      AND ${sql.unsafe(DISTANCE)}
  `;
  return row?.miles ?? 0;
}
