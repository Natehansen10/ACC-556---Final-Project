import "server-only";
import type postgres from "postgres";
import { sql } from "./db";

// Perks (sql/27). Earned, never bought. One slot to start; a second opens at 1,000 game laps.
//   Early riser    idle laps count double from 5 to 8 AM, your time     find the Early bird secret
//   Streak keeper  +10% rate for every 7 days of your active streak    reach a 7-day streak
//                  (best check-in run on any one goal), up to +50%
//   Cheerleader    every cheer you give adds 0.5 game laps to the      give 50 cheers
//                  person you cheer (once per check-in)
// Like everything in the game, perks only READ the real tables. Nothing here changes a real number.

export type PerkId = "early" | "streak" | "cheer";
export const PERKS: { id: PerkId; name: string; does: string; earn: string }[] = [
  { id: "early", name: "Early riser", does: "Idle laps count double from 5 to 8 AM.", earn: "Find the Early bird secret." },
  { id: "streak", name: "Streak keeper", does: "+10% speed for every 7 days of your active streak, up to +50%.", earn: "Reach a 7-day streak." },
  { id: "cheer", name: "Cheerleader", does: "Every cheer you give adds 0.5 game laps to that person.", earn: "Give 50 cheers." },
];
export const SECOND_SLOT_AT = 1000;
export const CHEERS_TO_EARN = 50;
export const CHEER_LAPS = 0.5;

type Q = postgres.Sql | postgres.TransactionSql;

// Days in a row with a check-in on any one goal: the active run (ending today or yesterday) and
// the best run ever. Gaps and islands, like the streak medallions in lib/moments.ts.
export async function streaksIn(q: Q, userId: string, today: string): Promise<{ active: number; best: number }> {
  const [row] = await q<{ active: number; best: number }[]>`
    WITH x AS (
        SELECT c.goal_id, c.checkin_date,
               c.checkin_date - (ROW_NUMBER() OVER (PARTITION BY c.goal_id ORDER BY c.checkin_date))::int AS island
        FROM (SELECT DISTINCT c.goal_id, c.checkin_date FROM public.checkins c
              JOIN public.goals g ON g.id = c.goal_id WHERE g.user_id = ${userId}) c
    ), runs AS (
        SELECT MAX(checkin_date) AS last_day, COUNT(*)::int AS len FROM x GROUP BY goal_id, island
    )
    SELECT COALESCE(MAX(len) FILTER (WHERE last_day >= ${today}::date - 1), 0)::int AS active,
           COALESCE(MAX(len), 0)::int AS best
    FROM runs
  `;
  return row ?? { active: 0, best: 0 };
}

export const streakBoost = (activeDays: number) => Math.min(0.5, 0.1 * Math.floor(activeDays / 7));

export async function equippedPerksIn(q: Q, userId: string): Promise<PerkId[]> {
  const rows = await q<{ perk: PerkId }[]>`SELECT perk FROM public.perks_equipped WHERE user_id = ${userId} ORDER BY slot`;
  return rows.map((r) => r.perk);
}

// Which perks this person has earned, worked out from the real tables every time.
export async function earnedPerksIn(q: Q, userId: string, today: string): Promise<Set<PerkId>> {
  const [[facts], streaks] = await Promise.all([
    q<{ early: boolean; cheers: number }[]>`
      SELECT EXISTS (SELECT 1 FROM public.secrets_found WHERE user_id = ${userId} AND code = 'early-bird') AS early,
             (SELECT COUNT(*) FROM public.cheers WHERE from_user_id = ${userId})::int AS cheers
    `,
    streaksIn(q, userId, today),
  ]);
  const out = new Set<PerkId>();
  if (facts?.early) out.add("early");
  if (streaks.best >= 7) out.add("streak");
  if ((facts?.cheers ?? 0) >= CHEERS_TO_EARN) out.add("cheer");
  return out;
}

// Hours of [from, to) that fall between 5 and 8 AM in this person's own timezone.
export async function earlyHoursIn(q: Q, userId: string, from: Date, to: Date): Promise<number> {
  if (to.getTime() <= from.getTime()) return 0;
  const [row] = await q<{ h: number }[]>`
    WITH tz AS (SELECT timezone FROM public.profiles WHERE id = ${userId}),
    w AS (
        SELECT ((d::date + time '05:00') AT TIME ZONE tz.timezone) AS s,
               ((d::date + time '08:00') AT TIME ZONE tz.timezone) AS e
        FROM tz, generate_series(((${from}::timestamptz AT TIME ZONE tz.timezone)::date)::timestamp,
                                 ((${to}::timestamptz AT TIME ZONE tz.timezone)::date)::timestamp,
                                 interval '1 day') AS d
    )
    SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (LEAST(${to}::timestamptz, e) - GREATEST(${from}::timestamptz, s)))), 0)::float8 / 3600 AS h
    FROM w WHERE e > ${from}::timestamptz AND s < ${to}::timestamptz
  `;
  return row?.h ?? 0;
}

// Cheerleader: called after a cheer is saved. Pays the person cheered 0.5 game laps, once per
// check-in (perk_cheer_laps remembers), so cheering, undoing and cheering again pays once.
export async function payCheerleader(fromUserId: string, checkinId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const perks = await equippedPerksIn(tx, fromUserId);
    if (!perks.includes("cheer")) return;
    const [to] = await tx<{ user_id: string }[]>`
      INSERT INTO public.perk_cheer_laps (checkin_id, from_user_id, to_user_id)
      SELECT c.id, ${fromUserId}, g.user_id FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
      WHERE c.id = ${checkinId}
      ON CONFLICT DO NOTHING
      RETURNING to_user_id AS user_id
    `;
    if (!to) return;
    await tx`
      INSERT INTO public.game_state (user_id, bonus_laps) VALUES (${to.user_id}, ${CHEER_LAPS}::numeric)
      ON CONFLICT (user_id) DO UPDATE SET bonus_laps = public.game_state.bonus_laps + ${CHEER_LAPS}::numeric
    `;
  });
}
