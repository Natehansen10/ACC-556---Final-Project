import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// Reads for the monthly page (/month/2026-11). "month" is always the first day of the month.
// "through" is the last day to count: the month's last day, or today while the month is running.

export type MonthTotals = {
  checkins: number;
  target: number;
  cheers: number;
  whole_days: number; // days when everyone with a goal running checked in at least once
  whole_day_list: string[]; // those same days, as YYYY-MM-DD (gold squares on "Everyone's month")
  days_counted: number;
  busiest_day: string | null;
  busiest_checkins: number | null;
  meters: number; // Strava: run + ride + walk and hike, everyone added up
};

export async function getMonthTotals(familyId: string, month: string, through: string): Promise<MonthTotals> {
  await connection();
  const [row] = await sql<MonthTotals[]>`
    WITH days AS (
        SELECT d::date AS day
        FROM generate_series(${month}::date::timestamp, ${through}::date::timestamp, INTERVAL '1 day') AS d
    ),
    family_checkins AS (
        SELECT c.id, c.checkin_date AS day, g.user_id
        FROM public.checkins c
        JOIN public.goals g    ON g.id = c.goal_id
        JOIN public.profiles p ON p.id = g.user_id
        WHERE p.family_id = ${familyId}
          AND c.checkin_date BETWEEN ${month}::date AND ${through}::date
    ),
    -- running: one row per person per day they had a goal that counted (started, not ended, not paused).
    running AS (
        SELECT DISTINCT d.day, g.user_id
        FROM days d
        JOIN public.goals g    ON g.start_date <= d.day AND (g.end_date IS NULL OR g.end_date >= d.day)
        JOIN public.profiles p ON p.id = g.user_id
        WHERE p.family_id = ${familyId}
          AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                          WHERE gp.goal_id = g.id
                            AND gp.paused_on <= d.day
                            AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day))
    ),
    -- per_day: how many people were expected that day, and how many showed up.
    per_day AS (
        SELECT r.day,
               COUNT(*) AS expected,
               COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM family_checkins fc
                                              WHERE fc.day = r.day AND fc.user_id = r.user_id)) AS showed
        FROM running r
        GROUP BY r.day
    ),
    busiest AS (
        SELECT day, COUNT(*)::int AS n FROM family_checkins GROUP BY day ORDER BY n DESC, day LIMIT 1
    )
    SELECT (SELECT COUNT(*)::int FROM family_checkins) AS checkins,
           (SELECT COALESCE(SUM(t.target), 0)::int
            FROM public.v_goal_monthly_targets t
            JOIN public.goals g    ON g.id = t.goal_id
            JOIN public.profiles p ON p.id = g.user_id
            WHERE p.family_id = ${familyId} AND t.month = ${month}::date) AS target,
           (SELECT COUNT(*)::int FROM public.cheers ch
            JOIN family_checkins fc ON fc.id = ch.checkin_id) AS cheers,
           (SELECT COUNT(*)::int FROM per_day WHERE showed = expected) AS whole_days,
           (SELECT COALESCE(array_agg(day::text ORDER BY day), '{}') FROM per_day WHERE showed = expected) AS whole_day_list,
           (SELECT COUNT(*)::int FROM days) AS days_counted,
           (SELECT day::text FROM busiest) AS busiest_day,
           (SELECT n FROM busiest) AS busiest_checkins,
           (SELECT COALESCE(SUM(a.distance_m), 0)::float8
            FROM public.strava_activities a
            JOIN public.profiles p ON p.id = a.profile_id
            WHERE p.family_id = ${familyId}
              AND a.activity_date BETWEEN ${month}::date AND ${through}::date
              AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                   OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')) AS meters
  `;
  return row;
}

// One row per person per day they checked in: the dots on "Everyone's month".
export type PersonDay = { user_id: string; day: string; n: number };

export async function getMonthDays(familyId: string, month: string, through: string): Promise<PersonDay[]> {
  await connection();
  return sql<PersonDay[]>`
    SELECT g.user_id, c.checkin_date::text AS day, COUNT(*)::int AS n
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = ${familyId}
      AND c.checkin_date BETWEEN ${month}::date AND ${through}::date
    GROUP BY g.user_id, c.checkin_date
  `;
}

// The month's awards. Each one is "who is top at X", so each is a small ranked query.
//   streak: the longest run of days in a row with at least one check-in, inside the month.
//           (day minus its row number is the same for every day of one unbroken run.)
//   fan / cheered: most cheers given / received on this month's check-ins.
//   miles: most Strava distance (totals only).
export type Award = { kind: "streak" | "fan" | "cheered" | "miles"; first_name: string; amount: number };

export async function getMonthAwards(familyId: string, month: string, through: string): Promise<Award[]> {
  await connection();
  return sql<Award[]>`
    WITH family_checkins AS (
        SELECT c.id, c.checkin_date AS day, g.user_id
        FROM public.checkins c
        JOIN public.goals g    ON g.id = c.goal_id
        JOIN public.profiles p ON p.id = g.user_id
        WHERE p.family_id = ${familyId}
          AND c.checkin_date BETWEEN ${month}::date AND ${through}::date
    ),
    person_days AS (SELECT DISTINCT user_id, day FROM family_checkins),
    runs AS (
        SELECT user_id, COUNT(*)::int AS days
        FROM (SELECT user_id, day,
                     day - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY day))::int AS run_label
              FROM person_days) x
        GROUP BY user_id, run_label
    ),
    streak AS (SELECT 'streak' AS kind, user_id, MAX(days)::float8 AS amount FROM runs GROUP BY user_id
               ORDER BY amount DESC LIMIT 1),
    fan AS (SELECT 'fan' AS kind, ch.from_user_id AS user_id, COUNT(*)::float8 AS amount
            FROM public.cheers ch JOIN family_checkins fc ON fc.id = ch.checkin_id
            GROUP BY ch.from_user_id ORDER BY amount DESC LIMIT 1),
    cheered AS (SELECT 'cheered' AS kind, fc.user_id, COUNT(*)::float8 AS amount
                FROM public.cheers ch JOIN family_checkins fc ON fc.id = ch.checkin_id
                GROUP BY fc.user_id ORDER BY amount DESC LIMIT 1),
    miles AS (SELECT 'miles' AS kind, a.profile_id AS user_id, (SUM(a.distance_m) / 1609.344)::float8 AS amount
              FROM public.strava_activities a
              JOIN public.profiles p ON p.id = a.profile_id
              WHERE p.family_id = ${familyId}
                AND a.activity_date BETWEEN ${month}::date AND ${through}::date
                AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                     OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
              GROUP BY a.profile_id HAVING SUM(a.distance_m) > 0 ORDER BY amount DESC LIMIT 1)
    SELECT w.kind, split_part(p.full_name, ' ', 1) AS first_name, w.amount
    FROM (SELECT * FROM streak UNION ALL SELECT * FROM fan
          UNION ALL SELECT * FROM cheered UNION ALL SELECT * FROM miles) w
    JOIN public.profiles p ON p.id = w.user_id
  `;
}

// Notes people wrote with their check-ins this month, newest first.
export type MonthNote = { first_name: string; title: string; day: string; note: string };

export async function getMonthNotes(familyId: string, month: string, through: string): Promise<MonthNote[]> {
  await connection();
  return sql<MonthNote[]>`
    SELECT split_part(p.full_name, ' ', 1) AS first_name, g.title, c.checkin_date::text AS day, c.note
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = ${familyId}
      AND c.checkin_date BETWEEN ${month}::date AND ${through}::date
      AND c.note IS NOT NULL AND c.note <> ''
    ORDER BY c.checkin_date DESC, c.created_at DESC
    LIMIT 6
  `;
}
