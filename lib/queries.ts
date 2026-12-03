import "server-only";
import { connection } from "next/server";
import type postgres from "postgres";
import { PG_UNDEFINED_COLUMN, pgErrorCode, sql } from "./db";

// Every read the app makes lives in this file, as plain SQL.
// Dates come back as text (YYYY-MM-DD) and counts as int, so nothing here
// depends on the server's local timezone or on JavaScript's Date parsing.

// Accepts the shared pool or an open transaction, so the same SQL can be
// read on a page and reused inside the prize-award transaction.
export type Db = postgres.Sql | postgres.TransactionSql;

// ------------------------------------------------------------
// Shared building block: one member's progress for one month.
// ------------------------------------------------------------
// For every goal that has a target row that month (the view calculates the
// target), count the check-ins that fall inside the month, then add them up
// per member. LEFT JOIN on checkins keeps goals with zero check-ins in the
// total, so a skipped goal still counts against you.
//
// Used by both the leaderboard and the prize award, so the number you see is
// the number that decides the prize.
export function memberProgress(db: Db, familyId: string, month: string) {
  const q = db as postgres.Sql;
  return q`
    SELECT p.id,
           p.full_name,
           p.role,
           p.avatar_url,
           COUNT(gp.goal_id)::int                 AS goals,
           COALESCE(SUM(gp.checkins), 0)::int     AS checkins,
           COALESCE(SUM(gp.target), 0)::int       AS target
    FROM public.profiles p
    LEFT JOIN (
        SELECT g.user_id,
               t.goal_id,
               t.target,
               COUNT(c.id) AS checkins
        FROM public.v_goal_monthly_targets t
        JOIN public.goals g ON g.id = t.goal_id
        LEFT JOIN public.checkins c
               ON c.goal_id = t.goal_id
              AND c.checkin_date >= t.month
              AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
        WHERE t.month = ${month}
        GROUP BY g.user_id, t.goal_id, t.target
    ) gp ON gp.user_id = p.id
    WHERE p.family_id = ${familyId}
    GROUP BY p.id, p.full_name, p.role, p.avatar_url
  `;
}

// ------------------------------------------------------------
// Navigation data
// ------------------------------------------------------------
// Months in which at least one of this family's goals was running, newest first.
// upTo = the member's current month. The view ends each running goal at CURRENT_DATE, which is the
// database's date (UTC), so from 5 PM Mountain on a month's last day it already lists next month.
export async function getMonths(familyId: string, upTo: string): Promise<string[]> {
  await connection();
  const rows = await sql<{ month: string }[]>`
    SELECT DISTINCT t.month::text AS month
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g    ON g.id = t.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = ${familyId}
      AND t.month <= ${upTo}::date
    ORDER BY month DESC
  `;
  return rows.map((r) => r.month);
}

// ------------------------------------------------------------
// Leaderboard (the win condition)
// ------------------------------------------------------------
export type LeaderboardRow = {
  id: string;
  full_name: string;
  role: string;
  avatar_url: string | null;
  goals: number;
  checkins: number;
  target: number;
  pct: number | null;
  place: number | null;
  won: boolean;
};

// RANK() is a window function: it numbers members by completion rate inside
// the family, and gives tied members the same place (two 1st places, then 3rd).
// Members with no target that month get no place instead of a fake 0%.
export async function getLeaderboard(
  familyId: string,
  month: string,
): Promise<LeaderboardRow[]> {
  await connection();
  return sql<LeaderboardRow[]>`
    WITH member_progress AS (${memberProgress(sql, familyId, month)})
    SELECT m.*,
           ROUND(100.0 * m.checkins / NULLIF(m.target, 0), 1)::float8 AS pct,
           (CASE WHEN m.target > 0 THEN
               RANK() OVER (PARTITION BY m.target > 0
                            ORDER BY m.checkins::numeric / NULLIF(m.target, 0) DESC)
            END)::int AS place,
           EXISTS (SELECT 1
                   FROM public.monthly_prize_winners w
                   JOIN public.monthly_prizes pr ON pr.id = w.prize_id
                   WHERE pr.family_id = ${familyId}
                     AND pr.month = ${month}
                     AND w.user_id = m.id) AS won
    FROM member_progress m
    ORDER BY place NULLS LAST, m.full_name
  `;
}

export type GoalBreakdownRow = {
  user_id: string;
  title: string;
  unit: string | null;
  frequency_per_week: number;
  target: number;
  checkins: number;
};

// Per-goal detail under each member on the leaderboard.
export async function getGoalBreakdown(
  familyId: string,
  month: string,
): Promise<GoalBreakdownRow[]> {
  await connection();
  return sql<GoalBreakdownRow[]>`
    SELECT g.user_id,
           g.title,
           g.unit,
           t.frequency_per_week,
           t.target,
           COUNT(c.id)::int AS checkins
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g    ON g.id = t.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.checkins c
           ON c.goal_id = t.goal_id
          AND c.checkin_date >= t.month
          AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
    WHERE t.month = ${month}
      AND p.family_id = ${familyId}
    GROUP BY g.user_id, g.title, g.unit, t.frequency_per_week, t.target, g.created_at
    ORDER BY g.created_at
  `;
}

export type PrizeStatus = {
  awarded_at: string | null;
  month_has_ended: boolean;
};

// today = the member's own date (lib/auth.ts), not the database's UTC date.
export async function getPrizeStatus(
  familyId: string,
  month: string,
  today: string,
): Promise<PrizeStatus> {
  await connection();
  const [row] = await sql<PrizeStatus[]>`
    SELECT (SELECT to_char(pr.awarded_at AT TIME ZONE 'UTC', 'Mon FMDD, YYYY')
            FROM public.monthly_prizes pr
            WHERE pr.family_id = ${familyId} AND pr.month = ${month}) AS awarded_at,
           (${month}::date + INTERVAL '1 month') <= ${today}::date AS month_has_ended
  `;
  return row;
}

// ------------------------------------------------------------
// Family members
// ------------------------------------------------------------
export type FamilyMember = { id: string; full_name: string; role: string; avatar_url: string | null };

export async function getFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  await connection();
  return sql<FamilyMember[]>`
    SELECT p.id, p.full_name, p.role, p.avatar_url
    FROM public.profiles p
    WHERE p.family_id = ${familyId}
    ORDER BY p.full_name
  `;
}

// ------------------------------------------------------------
// Today page: every goal x the last 7 days, done or not
// ------------------------------------------------------------
export type TodayCell = {
  member_id: string;
  goal_id: string;
  title: string;
  frequency_per_week: number;
  day: string;
  counts: boolean; // false = before the goal started, after it ended, or while it was paused
  done: boolean;
  note: string | null;
  checkin_id: string | null; // the check-in's id, when done
  cheered_by: string[]; // first names of everyone who cheered it, oldest first
  cheered_by_me: boolean;
};

// generate_series makes one row per day (6 days ago through today).
// CROSS JOIN pairs every goal with every day; LEFT JOIN checkins marks the
// days that have a check-in. No check-in row = not done that day.
// Cheers ride along: for each check-in, who cheered it (a small subquery per cell) and
// whether the logged-in person is one of them.
export async function getTodayBoard(familyId: string, today: string, meId: string): Promise<TodayCell[]> {
  await connection();
  return sql<TodayCell[]>`
    SELECT g.user_id AS member_id,
           g.id      AS goal_id,
           g.title,
           g.frequency_per_week,
           d.day::date::text AS day,
           (d.day::date >= g.start_date
            AND (g.end_date IS NULL OR d.day::date <= g.end_date)
            AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                            WHERE gp.goal_id = g.id
                              AND gp.paused_on <= d.day::date
                              AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day::date))) AS counts,
           (c.id IS NOT NULL) AS done,
           c.note,
           c.id AS checkin_id,
           COALESCE((SELECT array_agg(split_part(cp.full_name, ' ', 1) ORDER BY ch.created_at)
                     FROM public.cheers ch
                     JOIN public.profiles cp ON cp.id = ch.from_user_id
                     WHERE ch.checkin_id = c.id), '{}') AS cheered_by,
           EXISTS (SELECT 1 FROM public.cheers ch
                   WHERE ch.checkin_id = c.id AND ch.from_user_id = ${meId}) AS cheered_by_me
    FROM public.goals g
    JOIN public.profiles p ON p.id = g.user_id
    CROSS JOIN generate_series((${today}::date - 6)::timestamp,
                               ${today}::date::timestamp,
                               INTERVAL '1 day') AS d(day)
    LEFT JOIN public.checkins c
           ON c.goal_id = g.id
          AND c.checkin_date = d.day::date
    WHERE p.family_id = ${familyId}
      AND g.start_date <= ${today}::date
      AND (g.end_date IS NULL OR g.end_date >= ${today}::date - 6)
      -- A goal that is paused right now is off the board until it's resumed.
      AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                      WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL)
    ORDER BY g.start_date, g.created_at, d.day
  `;
}

// ------------------------------------------------------------
// Goals page: every goal in the family with this month's progress
// ------------------------------------------------------------
export type FamilyGoal = {
  id: string;
  user_id: string;
  title: string;
  category: string | null;
  unit: string | null;
  frequency_per_week: number;
  start_date: string;
  end_date: string | null;
  paused_on: string | null; // set while the goal is paused
  month_target: number | null;
  month_checkins: number;
  total_checkins: number;
  strava_sport_type: string | null;
};

export async function getFamilyGoals(familyId: string, month: string): Promise<FamilyGoal[]> {
  await connection();
  return sql<FamilyGoal[]>`
    SELECT g.id,
           g.user_id,
           g.title,
           g.category,
           g.unit,
           g.frequency_per_week,
           g.start_date::text,
           g.end_date::text,
           (SELECT gp.paused_on::text FROM public.goal_pauses gp
             WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL) AS paused_on,
           t.target AS month_target,
           (SELECT COUNT(*) FROM public.checkins c
             WHERE c.goal_id = g.id
               AND c.checkin_date >= ${month}::date
               AND c.checkin_date <  (${month}::date + INTERVAL '1 month')::date
           )::int AS month_checkins,
           (SELECT COUNT(*) FROM public.checkins c WHERE c.goal_id = g.id)::int AS total_checkins,
           g.strava_sport_type
    FROM public.goals g
    JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.v_goal_monthly_targets t
           ON t.goal_id = g.id AND t.month = ${month}
    WHERE p.family_id = ${familyId}
      AND (g.end_date IS NULL OR g.end_date >= ${month}::date)
    ORDER BY (g.end_date IS NULL) DESC,
             EXISTS (SELECT 1 FROM public.goal_pauses gp
                      WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL),   -- paused after active
             g.start_date, g.created_at
  `;
}

// ------------------------------------------------------------
// Strava: your own connection and your own recent activities (the list on your Today card).
// Everyone's workout details, shared across the family, are read in lib/workouts.ts.
// The family-wide totals for the Volume page are at the end of this file.
// ------------------------------------------------------------
export type StravaStatus = { connected: boolean; last_synced: string | null };

export async function getStravaStatus(memberId: string): Promise<StravaStatus> {
  await connection();
  const [row] = await sql<{ last_synced: string | null }[]>`
    SELECT to_char(last_synced_at AT TIME ZONE p.timezone, 'Mon FMDD, FMHH12:MI AM') AS last_synced
    FROM public.strava_connections s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.profile_id = ${memberId}
  `;
  return row ? { connected: true, last_synced: row.last_synced } : { connected: false, last_synced: null };
}

export type MyStravaActivity = {
  id: string;
  name: string;
  sport_type: string;
  activity_date: string;
  distance_km: number;
  minutes: number;
  climb_m: number | null;
  heartrate: number | null;
  started: string | null; // "6:30 AM"
  route: string | null; // encoded route line
  counted_for: string | null; // goal title, when it became a check-in
};

export async function getMyStravaActivities(memberId: string, limit = 5): Promise<MyStravaActivity[]> {
  await connection();
  return sql<MyStravaActivity[]>`
    SELECT a.id::text,
           a.name,
           a.sport_type,
           a.activity_date::text,
           ROUND(a.distance_m / 1000.0, 1)::float8 AS distance_km,
           ROUND(a.moving_time_s / 60.0)::int      AS minutes,
           a.elevation_gain_m::float8              AS climb_m,
           ROUND(a.average_heartrate)::int         AS heartrate,
           to_char(a.start_time, 'FMHH12:MI AM')   AS started,
           a.summary_polyline                      AS route,
           g.title AS counted_for
    FROM public.strava_activities a
    LEFT JOIN public.checkins c ON c.strava_activity_id = a.id
    LEFT JOIN public.goals g    ON g.id = c.goal_id
    WHERE a.profile_id = ${memberId}
    ORDER BY a.activity_date DESC, a.id DESC
    LIMIT ${limit}
  `;
}

// ------------------------------------------------------------
// Volume: run, ride, swim, walk, and pickleball totals from Strava
// ------------------------------------------------------------
// One row per connected person, per sport, per time bucket (a day, a week, or a month).
// Only TOTALS leave this query: no activity names or single distances.
//   buckets                  = the last N periods, counted back from today. Bucket 1 ends today,
//                              bucket 2 ends where bucket 1 starts, and so on. "step" is the
//                              length of one bucket: '1 day', '7 days', or '1 month'.
//   JOIN strava_connections  = only people who connected Strava appear.
//   CROSS JOIN sports and buckets = every connected person gets every sport and every bucket,
//                              even with nothing in it (LEFT JOIN keeps it as 0), so the
//                              chart has a column for the weeks they rested too.
//   LIKE '%' || sport        = 'Run' also counts TrailRun and VirtualRun, 'Ride' counts
//                              VirtualRide and GravelRide (the same rule goals use).
//   OR ... 'Hike'            = hikes are counted with walks.
export type VolumeRow = {
  member_id: string;
  full_name: string;
  sport: "Run" | "Ride" | "Swim" | "Walk" | "Pickleball";
  bucket_no: number; // 1 = the newest bucket
  first_day: string;
  last_day: string;
  activities: number;
  meters: number;
  seconds: number;
  climb_m: number; // meters climbed (0 when Strava sent no elevation)
};

export async function getVolume(
  familyId: string,
  today: string,
  step: string,
  buckets: number,
): Promise<VolumeRow[]> {
  await connection();
  return sql<VolumeRow[]>`
    WITH buckets AS (
        SELECT k AS bucket_no,
               ((${today}::date + 1) - k * ${step}::interval)::date           AS first_day,
               ((${today}::date + 1) - (k - 1) * ${step}::interval)::date - 1 AS last_day
        FROM generate_series(1, ${buckets}::int) AS k
    )
    SELECT p.id AS member_id,
           p.full_name,
           s.sport,
           b.bucket_no,
           b.first_day::text,
           b.last_day::text,
           COUNT(a.id)::int                          AS activities,
           COALESCE(SUM(a.distance_m), 0)::float8    AS meters,
           COALESCE(SUM(a.moving_time_s), 0)::int    AS seconds,
           COALESCE(SUM(a.elevation_gain_m), 0)::float8 AS climb_m
    FROM public.profiles p
    JOIN public.strava_connections sc ON sc.profile_id = p.id
    CROSS JOIN (VALUES ('Run', 1), ('Ride', 2), ('Swim', 3), ('Walk', 4), ('Pickleball', 5))
               AS s(sport, sort_order)
    CROSS JOIN buckets b
    LEFT JOIN public.strava_activities a
           ON a.profile_id = p.id
          AND (a.sport_type LIKE '%' || s.sport OR (s.sport = 'Walk' AND a.sport_type = 'Hike'))
          AND a.activity_date BETWEEN b.first_day AND b.last_day
    WHERE p.family_id = ${familyId}
    GROUP BY p.id, p.full_name, s.sport, s.sort_order, b.bucket_no, b.first_day, b.last_day
    ORDER BY p.full_name, s.sort_order, b.bucket_no DESC   -- oldest bucket first, for the chart
  `;
}

// The oldest activity we hold for one person: shows how far back their history goes.
export async function getStravaHistoryStart(memberId: string): Promise<string | null> {
  await connection();
  const [row] = await sql<{ first_day: string | null }[]>`
    SELECT MIN(activity_date)::text AS first_day
    FROM public.strava_activities
    WHERE profile_id = ${memberId}
  `;
  return row?.first_day ?? null;
}

// ------------------------------------------------------------
// Cheers: the ones you haven't seen yet (Today page, top of your card)
// ------------------------------------------------------------
// One row per check-in of yours that has new cheers, with everyone who sent one.
// seen_at IS NULL = you haven't tapped "Thanks" yet.
export type NewCheer = { checkin_id: string; title: string; day: string; from_names: string[] };

export async function getNewCheers(memberId: string): Promise<NewCheer[]> {
  await connection();
  return sql<NewCheer[]>`
    SELECT c.id AS checkin_id,
           g.title,
           c.checkin_date::text AS day,
           array_agg(split_part(p.full_name, ' ', 1) ORDER BY ch.created_at) AS from_names
    FROM public.cheers ch
    JOIN public.checkins c ON c.id = ch.checkin_id
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = ch.from_user_id
    WHERE g.user_id = ${memberId}
      AND ch.seen_at IS NULL
    GROUP BY c.id, g.title, c.checkin_date
    ORDER BY c.checkin_date DESC, MAX(ch.created_at) DESC
  `;
}

// ------------------------------------------------------------
// The Pulse: today's check-ins across the family, in the order they happened
// ------------------------------------------------------------
// When it happened:
//   * A check-in from Strava uses the activity's start time (strava_activities.start_time, the
//     local clock time on the athlete's watch). Not when it was synced: "Sync everyone" at
//     8 PM must not move a 6 AM run to 8 PM.
//   * A check-in by hand uses checkins.created_at, the moment it was saved, turned into the
//     viewer's clock time with AT TIME ZONE. Saved on another calendar day, it is drawn at the
//     very start or end of today.
// "minute" is minutes after midnight (0 to 1439), which is where the beat is drawn on the line.
// What the workout was rides along for the beat's hover card: the note for a hand check-in,
// and the activity's name, sport, distance, moving time, and average heart rate for a Strava
// one (all NULL for a hand check-in). The family shares these with each other; the query is
// fenced by the viewer's family_id like every other read.
export type PulseBeat = {
  member_id: string;
  first_name: string;
  title: string;
  minute: number;
  at: string; // "7:42 AM"
  note: string | null;
  activity_name: string | null;
  sport_type: string | null;
  distance_m: number | null;
  moving_time_s: number | null;
  heartrate: number | null;
};

export async function getPulse(
  familyId: string,
  today: string,
  timezone: string,
): Promise<{ beats: PulseBeat[]; nowMinute: number }> {
  await connection();
  const beats = await sql<PulseBeat[]>`
    SELECT g.user_id AS member_id,
           split_part(p.full_name, ' ', 1) AS first_name,
           g.title,
           (CASE WHEN a.start_time IS NOT NULL
                      THEN EXTRACT(HOUR FROM a.start_time) * 60 + EXTRACT(MINUTE FROM a.start_time)
                 WHEN (c.created_at AT TIME ZONE ${timezone})::date < ${today}::date THEN 0
                 WHEN (c.created_at AT TIME ZONE ${timezone})::date > ${today}::date THEN 1439
                 ELSE EXTRACT(HOUR FROM c.created_at AT TIME ZONE ${timezone}) * 60
                      + EXTRACT(MINUTE FROM c.created_at AT TIME ZONE ${timezone}) END)::int AS minute,
           COALESCE(to_char(a.start_time, 'FMHH12:MI AM'),
                    to_char(c.created_at AT TIME ZONE ${timezone}, 'FMHH12:MI AM')) AS at,
           c.note,
           a.name                          AS activity_name,
           a.sport_type,
           a.distance_m::float8            AS distance_m,
           a.moving_time_s,
           ROUND(a.average_heartrate)::int AS heartrate
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.strava_activities a ON a.id = c.strava_activity_id   -- NULL for hand check-ins
    WHERE p.family_id = ${familyId}
      AND c.checkin_date = ${today}::date
    ORDER BY minute, c.created_at
  `;
  const [now] = await sql<{ minute: number }[]>`
    SELECT (EXTRACT(HOUR FROM now() AT TIME ZONE ${timezone}) * 60
            + EXTRACT(MINUTE FROM now() AT TIME ZONE ${timezone}))::int AS minute
  `;
  return { beats, nowMinute: now.minute };
}

// ------------------------------------------------------------
// The family journey: one shared distance goal, everyone's miles added together
// ------------------------------------------------------------
// The newest family_journeys row is the current journey. Progress is never stored: it is the
// SUM of every connected person's Strava distance since start_date. Swims are left out (a mile
// in the pool is not a mile on the road), and pickleball has no real distance.
// LEFT JOIN keeps a connected person with no activities yet, as 0.
export type Journey = {
  id: string;
  title: string;
  target_miles: number;
  start_date: string;
  // Set when the journey was picked on the map (sql/13_journey_map.sql). NULL otherwise.
  start_lat: number | null;
  start_lng: number | null;
  end_lat: number | null;
  end_lng: number | null;
  route_polyline: string | null;
  // Optional finish line (sql/23): finish by this date, and what the family gets for it.
  end_date: string | null;
  reward: string | null;
};
export type JourneyShare = { member_id: string; full_name: string; meters: number };
export type JourneyWithShares = Journey & { shares: JourneyShare[] };

// Every journey the family is tracking, oldest first, each with what every connected person
// has added since that journey's own start date. Every mile counts toward every journey.
//   CROSS JOIN journeys x connected people = one row per (journey, person), even with no
//   activities yet (LEFT JOIN keeps it as 0).
const JOURNEY_COLUMNS_ALL = `j.start_lat::float8, j.start_lng::float8, j.end_lat::float8, j.end_lng::float8, j.route_polyline, j.end_date::text, j.reward`;
const NO_FINISH = `NULL::text AS end_date, NULL::text AS reward`;
const JOURNEY_COLUMNS_WITH_MAP = `j.start_lat::float8, j.start_lng::float8, j.end_lat::float8, j.end_lng::float8, j.route_polyline, ${NO_FINISH}`;
const JOURNEY_COLUMNS_NO_MAP = `NULL::float8 AS start_lat, NULL::float8 AS start_lng, NULL::float8 AS end_lat, NULL::float8 AS end_lng, NULL::text AS route_polyline, ${NO_FINISH}`;

export async function getJourneys(familyId: string): Promise<JourneyWithShares[]> {
  await connection();
  const read = (mapColumns: string) =>
    sql<Journey[]>`
      SELECT j.id, j.title, j.target_miles, j.start_date::text, ${sql.unsafe(mapColumns)}
      FROM public.family_journeys j
      WHERE j.family_id = ${familyId}
      ORDER BY j.created_at
    `;
  // Newer columns come from later SQL files (map: sql/13, finish line: sql/23). Until a file has
  // been run, read the journeys without its columns, so the page works either way.
  let journeys: Journey[] | null = null;
  for (const columns of [JOURNEY_COLUMNS_ALL, JOURNEY_COLUMNS_WITH_MAP, JOURNEY_COLUMNS_NO_MAP]) {
    try {
      journeys = await read(columns);
      break;
    } catch (err) {
      if (pgErrorCode(err) !== PG_UNDEFINED_COLUMN || columns === JOURNEY_COLUMNS_NO_MAP) throw err;
    }
  }
  if (!journeys) return [];
  if (journeys.length === 0) return [];
  const shares = await sql<(JourneyShare & { journey_id: string })[]>`
    SELECT j.id AS journey_id,
           p.id AS member_id,
           p.full_name,
           COALESCE(SUM(a.distance_m), 0)::float8 AS meters
    FROM public.family_journeys j
    CROSS JOIN public.profiles p
    JOIN public.strava_connections sc ON sc.profile_id = p.id
    LEFT JOIN public.strava_activities a
           ON a.profile_id = p.id
          AND a.activity_date >= j.start_date
          AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
               OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
    WHERE j.family_id = ${familyId}
      AND p.family_id = ${familyId}
    GROUP BY j.id, p.id, p.full_name
    ORDER BY meters DESC, p.full_name
  `;
  return journeys.map((j) => ({ ...j, shares: shares.filter((s) => s.journey_id === j.id) }));
}

// The Journey page's "today" line: the run, ride, walk, and hike miles each person has added
// today (the member's own date, Mountain time for this family), so the family can see the
// journeys moving. Only people with miles today are listed, most first.
//   synced_minutes_ago = how long since anyone's Strava was last checked (NULL = never), so the
//   line can say how fresh it is. Strava syncs when each person opens the app (at most every 10 minutes).
export type FamilyToday = { meters: number; people: { full_name: string; meters: number }[]; synced_minutes_ago: number | null };

export async function getFamilyToday(familyId: string, today: string): Promise<FamilyToday> {
  await connection();
  const [people, [sync]] = await Promise.all([
    sql<{ full_name: string; meters: number }[]>`
      SELECT p.full_name, SUM(a.distance_m)::float8 AS meters
      FROM public.strava_activities a
      JOIN public.profiles p ON p.id = a.profile_id
      WHERE p.family_id = ${familyId}
        AND a.activity_date = ${today}::date
        AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
             OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
      GROUP BY p.id, p.full_name
      HAVING SUM(a.distance_m) > 0
      ORDER BY meters DESC, p.full_name
    `,
    sql<{ synced_minutes_ago: number | null }[]>`
      SELECT FLOOR(EXTRACT(EPOCH FROM now() - MAX(sc.last_synced_at)) / 60)::int AS synced_minutes_ago
      FROM public.strava_connections sc
      JOIN public.profiles p ON p.id = sc.profile_id
      WHERE p.family_id = ${familyId}
    `,
  ]);
  return {
    meters: people.reduce((a, r) => a + r.meters, 0),
    people,
    synced_minutes_ago: sync?.synced_minutes_ago ?? null,
  };
}

// The Journey page's "how far we've come" numbers: the family's Strava distance (run, ride,
// walk, and hike) and feet climbed (every activity), since a date. since = NULL means all time
// (everything imported: the past-year import goes back 12 months).
export type FamilyDistance = { meters: number; climb_m: number; activities: number; first_day: string | null };

export async function getFamilyDistance(familyId: string, since: string | null): Promise<FamilyDistance> {
  await connection();
  const [row] = await sql<FamilyDistance[]>`
    SELECT COALESCE(SUM(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                                               OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'), 0)::float8 AS meters,
           COALESCE(SUM(a.elevation_gain_m), 0)::float8 AS climb_m,
           COUNT(a.id)::int AS activities,
           MIN(a.activity_date)::text AS first_day
    FROM public.strava_activities a
    JOIN public.profiles p ON p.id = a.profile_id
    WHERE p.family_id = ${familyId}
      AND (${since}::date IS NULL OR a.activity_date >= ${since}::date)
  `;
  return row;
}

// The family's pace: how far everyone goes on an average day, from the last year of Strava.
// Each person is averaged over THEIR OWN history, then the people are added up:
//   per_person  one row per person with activities in the last year: their distance and climb,
//               and "days" = how long their history is (today - their first activity + 1).
//               Someone who connected Strava three months ago is averaged over three months,
//               not diluted across a year they have no data for.
//   GREATEST(days, 30)  a history shorter than 30 days is averaged over 30, so one long ride
//               from a brand-new connection can't spike the family's pace.
//   SUM(meters / days)  the family's pace = everyone's own daily average, added together.
// Before Dec 2026 this was one division: the family's total over the days since the EARLIEST
// activity, which read low once two people had a full year and the rest had a few months.
//   days = the longest history anyone has (at most 365). Used to estimate how long each
//          journey still takes at the current pace.
export type FamilyPace = { meters_per_day: number; climb_m_per_day: number; days: number };

export async function getFamilyPace(familyId: string, today: string): Promise<FamilyPace> {
  await connection();
  const [row] = await sql<FamilyPace[]>`
    WITH per_person AS (
        SELECT a.profile_id,
               GREATEST(${today}::date - MIN(a.activity_date) + 1, 30) AS days,
               COALESCE(SUM(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                                                   OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'), 0) AS meters,
               COALESCE(SUM(a.elevation_gain_m), 0) AS climb_m
        FROM public.strava_activities a
        JOIN public.profiles p ON p.id = a.profile_id
        WHERE p.family_id = ${familyId}
          AND a.activity_date >  ${today}::date - 365
          AND a.activity_date <= ${today}::date
        GROUP BY a.profile_id
    )
    SELECT COALESCE(SUM(meters / days), 0)::float8  AS meters_per_day,
           COALESCE(SUM(climb_m / days), 0)::float8 AS climb_m_per_day,
           COALESCE(MAX(days), 1)::int              AS days
    FROM per_person
  `;
  return row ?? { meters_per_day: 0, climb_m_per_day: 0, days: 1 };
}

// ------------------------------------------------------------
// Goals page: which days of the month each goal was checked in (the row of squares)
// ------------------------------------------------------------
export type GoalDay = { goal_id: string; day: string };

export async function getGoalDays(familyId: string, month: string): Promise<GoalDay[]> {
  await connection();
  return sql<GoalDay[]>`
    SELECT c.goal_id, c.checkin_date::text AS day
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = ${familyId}
      AND c.checkin_date >= ${month}::date
      AND c.checkin_date <  (${month}::date + INTERVAL '1 month')::date
  `;
}
