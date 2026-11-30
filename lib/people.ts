import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// Reads for one person's page (/people/[id]). Every query takes the viewer's family_id as well
// as the person's id, so an id from another family finds nothing.

export type Person = {
  id: string;
  full_name: string;
  first_day: string | null; // their first check-in ever
  checkins: number;
  cheers_received: number;
  cheers_given: number;
  prizes: number;
  strava_connected: boolean;
};

// The header numbers, each a small subquery on the person's id.
export async function getPerson(familyId: string, personId: string): Promise<Person | null> {
  await connection();
  const [row] = await sql<Person[]>`
    SELECT p.id,
           p.full_name,
           (SELECT MIN(c.checkin_date)::text
            FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
            WHERE g.user_id = p.id) AS first_day,
           (SELECT COUNT(*)::int
            FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
            WHERE g.user_id = p.id) AS checkins,
           (SELECT COUNT(*)::int
            FROM public.cheers ch
            JOIN public.checkins c ON c.id = ch.checkin_id
            JOIN public.goals g    ON g.id = c.goal_id
            WHERE g.user_id = p.id) AS cheers_received,
           (SELECT COUNT(*)::int FROM public.cheers ch WHERE ch.from_user_id = p.id) AS cheers_given,
           (SELECT COUNT(*)::int FROM public.monthly_prize_winners w WHERE w.user_id = p.id) AS prizes,
           EXISTS (SELECT 1 FROM public.strava_connections sc WHERE sc.profile_id = p.id) AS strava_connected
    FROM public.profiles p
    WHERE p.id = ${personId}
      AND p.family_id = ${familyId}
  `;
  return row ?? null;
}

// The grid: how many check-ins on each day, for the last `days` days. Days with none have no row.
export type DayCount = { day: string; n: number };

export async function getDayCounts(personId: string, today: string, days: number): Promise<DayCount[]> {
  await connection();
  return sql<DayCount[]>`
    SELECT c.checkin_date::text AS day, COUNT(*)::int AS n
    FROM public.checkins c
    JOIN public.goals g ON g.id = c.goal_id
    WHERE g.user_id = ${personId}
      AND c.checkin_date >  ${today}::date - ${days}::int
      AND c.checkin_date <= ${today}::date
    GROUP BY c.checkin_date
  `;
}

// Records. Three "best of" questions, each answered with ORDER BY ... LIMIT 1.
//   best_week:    the Sunday-to-Saturday week with the most check-ins.
//   best_month:   the finished month with the highest completion rate (same math as the Leaderboard).
//   best_weekday: the day of the week they check in most.
export type Records = {
  best_week_start: string | null;
  best_week_checkins: number | null;
  best_month: string | null;
  best_month_pct: number | null;
  best_weekday: string | null;
  best_weekday_checkins: number | null;
};

export async function getRecords(personId: string, month: string): Promise<Records> {
  await connection();
  const [row] = await sql<Records[]>`
    WITH mine AS (
        SELECT c.checkin_date
        FROM public.checkins c
        JOIN public.goals g ON g.id = c.goal_id
        WHERE g.user_id = ${personId}
    ),
    weeks AS (
        SELECT (checkin_date - EXTRACT(DOW FROM checkin_date)::int) AS week_start, COUNT(*)::int AS n
        FROM mine
        GROUP BY 1
        ORDER BY n DESC, week_start DESC
        LIMIT 1
    ),
    weekdays AS (
        SELECT to_char(checkin_date, 'FMDay') AS weekday, COUNT(*)::int AS n
        FROM mine
        GROUP BY 1
        ORDER BY n DESC
        LIMIT 1
    ),
    months AS (
        SELECT t.month,
               ROUND(100.0 * SUM(gm.checkins) / NULLIF(SUM(t.target), 0), 1)::float8 AS pct
        FROM public.v_goal_monthly_targets t
        JOIN public.goals g ON g.id = t.goal_id
        CROSS JOIN LATERAL (
            SELECT COUNT(*) AS checkins
            FROM public.checkins c
            WHERE c.goal_id = t.goal_id
              AND c.checkin_date >= t.month
              AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
        ) gm
        WHERE g.user_id = ${personId}
          AND t.month < ${month}::date        -- finished months only
        GROUP BY t.month
        ORDER BY pct DESC NULLS LAST, t.month DESC
        LIMIT 1
    )
    SELECT (SELECT week_start::text FROM weeks)  AS best_week_start,
           (SELECT n FROM weeks)                 AS best_week_checkins,
           (SELECT month::text FROM months)      AS best_month,
           (SELECT pct FROM months)              AS best_month_pct,
           (SELECT weekday FROM weekdays)        AS best_weekday,
           (SELECT n FROM weekdays)              AS best_weekday_checkins
  `;
  return row;
}

// Trophies: the months this person won the prize, newest first.
export async function getTrophies(personId: string): Promise<string[]> {
  await connection();
  const rows = await sql<{ month: string }[]>`
    SELECT pr.month::text AS month
    FROM public.monthly_prize_winners w
    JOIN public.monthly_prizes pr ON pr.id = w.prize_id
    WHERE w.user_id = ${personId}
    ORDER BY pr.month DESC
  `;
  return rows.map((r) => r.month);
}

// Cheers received: who sends the most, and the latest few.
export type Fan = { first_name: string; n: number };
export type RecentCheer = { first_name: string; title: string; day: string };

export async function getFans(personId: string): Promise<Fan[]> {
  await connection();
  return sql<Fan[]>`
    SELECT split_part(p.full_name, ' ', 1) AS first_name, COUNT(*)::int AS n
    FROM public.cheers ch
    JOIN public.checkins c ON c.id = ch.checkin_id
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = ch.from_user_id
    WHERE g.user_id = ${personId}
    GROUP BY p.id, p.full_name
    ORDER BY n DESC, first_name
    LIMIT 5
  `;
}

export async function getRecentCheers(personId: string): Promise<RecentCheer[]> {
  await connection();
  return sql<RecentCheer[]>`
    SELECT split_part(p.full_name, ' ', 1) AS first_name, g.title, c.checkin_date::text AS day
    FROM public.cheers ch
    JOIN public.checkins c ON c.id = ch.checkin_id
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = ch.from_user_id
    WHERE g.user_id = ${personId}
    ORDER BY ch.created_at DESC
    LIMIT 6
  `;
}

// Strava, all time: totals per sport. Totals only, like the Volume page.
export type SportTotal = { sport: string; activities: number; meters: number; seconds: number; climb_m: number };

export async function getStravaTotals(personId: string): Promise<SportTotal[]> {
  await connection();
  return sql<SportTotal[]>`
    SELECT s.sport,
           COUNT(a.id)::int                              AS activities,
           COALESCE(SUM(a.distance_m), 0)::float8        AS meters,
           COALESCE(SUM(a.moving_time_s), 0)::int        AS seconds,
           COALESCE(SUM(a.elevation_gain_m), 0)::float8  AS climb_m
    FROM (VALUES ('Run', 1), ('Ride', 2), ('Swim', 3), ('Walk', 4), ('Pickleball', 5)) AS s(sport, sort_order)
    JOIN public.strava_activities a
      ON a.profile_id = ${personId}
     AND (a.sport_type LIKE '%' || s.sport OR (s.sport = 'Walk' AND a.sport_type = 'Hike'))
    GROUP BY s.sport, s.sort_order
    ORDER BY s.sort_order
  `;
}
