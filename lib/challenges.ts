import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// Reads for count goals (reps a day, like 100 pushups) and family challenges (sql/21).
// Kept out of lib/queries.ts so this feature reads in one place.
//
// The rule that makes everything else work: a count goal's day is "done" when its sets add up to
// daily_target, and at that moment the app writes an ordinary check-in. So the leaderboard,
// streaks, the prize, cheers, and the Pulse all keep counting check-ins, unchanged.

// ------------------------------------------------------------
// Your count goals, for the big rep buttons on Today
// ------------------------------------------------------------
export type RepGoal = {
  goal_id: string;
  title: string;
  unit: string;
  daily_target: number;
  challenge_id: string | null;
  today_sets: number[]; // oldest first
  today_total: number;
  yesterday_total: number;
  month_total: number;
  streak: number; // days in a row done, through today (or through yesterday if today isn't done yet)
};

export async function getMyRepGoals(meId: string, today: string, month: string): Promise<RepGoal[]> {
  await connection();
  const goals = await sql<Omit<RepGoal, "streak">[]>`
    SELECT g.id AS goal_id,
           g.title,
           COALESCE(NULLIF(g.unit, ''), 'reps') AS unit,
           g.daily_target,
           g.challenge_id,
           COALESCE((SELECT array_agg(s.amount ORDER BY s.created_at) FROM public.goal_sets s
                     WHERE s.goal_id = g.id AND s.set_date = ${today}::date), '{}') AS today_sets,
           COALESCE((SELECT SUM(s.amount) FROM public.goal_sets s
                     WHERE s.goal_id = g.id AND s.set_date = ${today}::date), 0)::int AS today_total,
           COALESCE((SELECT SUM(s.amount) FROM public.goal_sets s
                     WHERE s.goal_id = g.id AND s.set_date = ${today}::date - 1), 0)::int AS yesterday_total,
           COALESCE((SELECT SUM(s.amount) FROM public.goal_sets s
                     WHERE s.goal_id = g.id
                       AND s.set_date >= ${month}::date
                       AND s.set_date <= ${today}::date), 0)::int AS month_total
    FROM public.goals g
    WHERE g.user_id = ${meId}
      AND g.kind = 'count'
      AND g.start_date <= ${today}::date
      AND (g.end_date IS NULL OR g.end_date >= ${today}::date - 6)
  `;
  if (goals.length === 0) return [];

  // Streaks: the done days (check-ins) of the last year, newest first. Counted in JS: walk back
  // from today (or yesterday) while each day has a check-in.
  const done = await sql<{ goal_id: string; day: string }[]>`
    SELECT c.goal_id, c.checkin_date::text AS day
    FROM public.checkins c
    WHERE c.goal_id IN ${sql(goals.map((g) => g.goal_id))}
      AND c.checkin_date > ${today}::date - 400
    ORDER BY c.checkin_date DESC
  `;
  return goals.map((g) => {
    const days = new Set(done.filter((d) => d.goal_id === g.goal_id).map((d) => d.day));
    return { ...g, streak: streakFrom(days, today) };
  });
}

function streakFrom(days: Set<string>, today: string): number {
  const step = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  let day = days.has(today) ? today : step(today);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = step(day);
  }
  return n;
}

// ------------------------------------------------------------
// Family challenges
// ------------------------------------------------------------
export type Challenge = {
  id: string;
  title: string;
  unit: string;
  daily_target: number;
  starts_on: string;
  ends_on: string;
  created_by_name: string | null;
  people: { id: string; full_name: string; avatar_url: string | null }[]; // who joined, first to join first
  joined_by_me: boolean;
  my_goal_id: string | null;
  family_total: number; // everyone's reps so far
};

// Challenges that are running on `today` (or start within the next week, so they can be joined
// early), soonest-ending first.
export async function getActiveChallenges(familyId: string, meId: string, today: string): Promise<Challenge[]> {
  await connection();
  return readChallenges(familyId, meId, sql`
    ch.ends_on >= ${today}::date AND ch.starts_on <= ${today}::date + 7
  `);
}

// Challenges that overlap a month (the Leaderboard's month).
export async function getChallengesInMonth(familyId: string, meId: string, month: string): Promise<Challenge[]> {
  await connection();
  return readChallenges(familyId, meId, sql`
    ch.starts_on < (${month}::date + INTERVAL '1 month')::date AND ch.ends_on >= ${month}::date
  `);
}

async function readChallenges(familyId: string, meId: string, when: ReturnType<typeof sql>) {
  return sql<Challenge[]>`
    SELECT ch.id,
           ch.title,
           ch.unit,
           ch.daily_target,
           ch.starts_on::text,
           ch.ends_on::text,
           cp.full_name AS created_by_name,
           COALESCE((SELECT json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url) ORDER BY g.created_at)
                     FROM public.goals g JOIN public.profiles p ON p.id = g.user_id
                     WHERE g.challenge_id = ch.id), '[]') AS people,
           EXISTS (SELECT 1 FROM public.goals g WHERE g.challenge_id = ch.id AND g.user_id = ${meId}) AS joined_by_me,
           (SELECT g.id FROM public.goals g WHERE g.challenge_id = ch.id AND g.user_id = ${meId}) AS my_goal_id,
           COALESCE((SELECT SUM(s.amount) FROM public.goal_sets s
                     JOIN public.goals g ON g.id = s.goal_id
                     WHERE g.challenge_id = ch.id
                       AND s.set_date BETWEEN ch.starts_on AND ch.ends_on), 0)::int AS family_total
    FROM public.challenges ch
    LEFT JOIN public.profiles cp ON cp.id = ch.created_by
    WHERE ch.family_id = ${familyId}
      AND ${when}
    ORDER BY ch.ends_on, ch.created_at
  `;
}

// The challenge standings: ranked by DAYS completed, not raw reps, so a 10-year-old doing 100 a
// day ties with an adult doing 100 a day. Reps break nothing: they are shown, not ranked.
// days_so_far = days of the challenge through today (the most anyone could have done).
export type ChallengeStanding = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  days_done: number;
  reps: number;
  place: number;
};

export async function getChallengeStandings(challengeId: string, familyId: string, today: string) {
  await connection();
  const [rows, [span]] = await Promise.all([
    sql<ChallengeStanding[]>`
      SELECT p.id,
             p.full_name,
             p.avatar_url,
             (SELECT COUNT(*) FROM public.checkins c
               WHERE c.goal_id = g.id AND c.checkin_date BETWEEN ch.starts_on AND ch.ends_on)::int AS days_done,
             COALESCE((SELECT SUM(s.amount) FROM public.goal_sets s
                        WHERE s.goal_id = g.id AND s.set_date BETWEEN ch.starts_on AND ch.ends_on), 0)::int AS reps,
             RANK() OVER (ORDER BY (SELECT COUNT(*) FROM public.checkins c
                                     WHERE c.goal_id = g.id
                                       AND c.checkin_date BETWEEN ch.starts_on AND ch.ends_on) DESC)::int AS place
      FROM public.challenges ch
      JOIN public.goals g    ON g.challenge_id = ch.id
      JOIN public.profiles p ON p.id = g.user_id
      WHERE ch.id = ${challengeId} AND ch.family_id = ${familyId}
      ORDER BY place, reps DESC, p.full_name
    `,
    sql<{ days_so_far: number; days_total: number }[]>`
      SELECT GREATEST(LEAST(${today}::date, ch.ends_on) - ch.starts_on + 1, 0)::int AS days_so_far,
             (ch.ends_on - ch.starts_on + 1)::int AS days_total
      FROM public.challenges ch
      WHERE ch.id = ${challengeId} AND ch.family_id = ${familyId}
    `,
  ]);
  return { rows, days_so_far: span?.days_so_far ?? 0, days_total: span?.days_total ?? 0 };
}
