import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// The Strava deep dive on each person's page. Every query reads v_strava_activity_metrics
// (sql/16_strava_deep_dive.sql), which turns each activity into miles, mph, pace, and a route key.
//
//   familyId  the VIEWER's family, from their login. Every query joins profiles and filters on
//             it, so a person id from another family finds nothing.
//   from      first day to include (NULL = all time). The page's range filter sets it.
//
// The family shares workout details with each other (README, Strava rules), so activity names
// are returned for everyone in the family, not only the owner. Start points are never returned.

export type SportSummary = {
  sport: string; // 'Run', 'Ride', 'Walk', 'Swim', or Strava's own name (Pickleball, Yoga...)
  activities: number;
  seconds: number;
  miles: number;
  avg_mph: number | null; // NULL for sports without distance
  longest_miles: number | null;
  longest_s: number;
  climb_ft: number;
};

// Average mph = the average of each activity's own speed: AVG(m.mph). Every activity counts
// the same, however long it was, so a short fast run moves the average as much as a long slow
// one. AVG skips activities with no speed (no distance), so they don't count as zero.
// Before Dec 2026 this was total miles / total hours, which weights long activities more.
export async function getSportSummary(familyId: string, personId: string, from: string | null): Promise<SportSummary[]> {
  await connection();
  return sql<SportSummary[]>`
    SELECT m.sport_group                                         AS sport,
           COUNT(*)::int                                         AS activities,
           SUM(m.moving_time_s)::int                             AS seconds,
           COALESCE(SUM(m.miles), 0)::float8                     AS miles,
           AVG(m.mph)::float8                                    AS avg_mph,
           MAX(m.miles) FILTER (WHERE m.miles > 0)::float8       AS longest_miles,
           MAX(m.moving_time_s)::int                             AS longest_s,
           COALESCE(SUM(m.climb_ft), 0)::float8                  AS climb_ft
    FROM public.v_strava_activity_metrics m
    JOIN public.profiles p ON p.id = m.profile_id
    WHERE m.profile_id = ${personId}
      AND p.family_id = ${familyId}
      AND (${from}::date IS NULL OR m.activity_date >= ${from}::date)
    GROUP BY m.sport_group
    ORDER BY seconds DESC
  `;
}

export type RecordKind = "fastest" | "longest" | "climb" | "hardest";

export type DeepDiveRecord = {
  kind: RecordKind;
  sport: string;
  name: string;
  activity_date: string;
  miles: number;
  mph: number | null;
  pace_s: number | null; // seconds per mile
  seconds: number;
  climb_ft: number | null;
  suffer_score: number | null;
  heartrate: number | null;
};

// The single best activity in each category, one query:
//   fastest  per sport, the best average mph among efforts long enough to count
//            (runs of 5K+, rides of 5+ miles, walks and swims of 1+ mile). RANK() = 1 is the record.
//   longest  per sport, the most moving time (pickleball, yoga, and lifting count too).
//   climb    the most feet climbed in one activity, any sport.
//   hardest  the highest Strava Relative Effort; without one, heart rate x minutes.
export async function getDeepDiveRecords(
  familyId: string,
  personId: string,
  from: string | null,
): Promise<DeepDiveRecord[]> {
  await connection();
  return sql<DeepDiveRecord[]>`
    WITH mine AS (
        SELECT m.*
        FROM public.v_strava_activity_metrics m
        JOIN public.profiles p ON p.id = m.profile_id
        WHERE m.profile_id = ${personId}
          AND p.family_id = ${familyId}
          AND (${from}::date IS NULL OR m.activity_date >= ${from}::date)
    ),
    fastest AS (
        SELECT 'fastest' AS kind, r.*
        FROM (
            SELECT mine.*,
                   RANK() OVER (PARTITION BY sport_group ORDER BY mph DESC, activity_date DESC, id) AS rnk
            FROM mine
            WHERE mph IS NOT NULL
              AND miles >= CASE sport_group WHEN 'Run' THEN 3.1 WHEN 'Ride' THEN 5 ELSE 1 END
        ) r
        WHERE r.rnk = 1
    ),
    longest AS (
        SELECT 'longest' AS kind, r.*
        FROM (
            SELECT mine.*,
                   RANK() OVER (PARTITION BY sport_group ORDER BY moving_time_s DESC, activity_date DESC, id) AS rnk
            FROM mine
        ) r
        WHERE r.rnk = 1
    ),
    climb AS (
        SELECT 'climb' AS kind, mine.*, 1 AS rnk
        FROM mine
        WHERE climb_ft > 0
        ORDER BY climb_ft DESC, activity_date DESC
        LIMIT 1
    ),
    hardest AS (
        SELECT 'hardest' AS kind, mine.*, 1 AS rnk
        FROM mine
        WHERE suffer_score IS NOT NULL OR average_heartrate IS NOT NULL
        ORDER BY suffer_score DESC NULLS LAST,
                 average_heartrate * moving_time_s DESC NULLS LAST,
                 activity_date DESC
        LIMIT 1
    ),
    picked AS (
        SELECT * FROM fastest
        UNION ALL SELECT * FROM longest
        UNION ALL SELECT * FROM climb
        UNION ALL SELECT * FROM hardest
    )
    SELECT kind,
           sport_group                           AS sport,
           name,
           activity_date::text,
           COALESCE(miles, 0)::float8            AS miles,
           mph::float8,
           pace_s_per_mi::float8                 AS pace_s,
           moving_time_s                         AS seconds,
           climb_ft::float8,
           suffer_score,
           ROUND(average_heartrate)::int         AS heartrate
    FROM picked
    ORDER BY kind, moving_time_s DESC
  `;
}

export type FavoriteRoute = {
  sport: string;
  name: string | null; // the name used most often on it
  times: number;
  miles: number;
  best_mph: number | null;
  best_pace_s: number | null;
  last_date: string;
};

// Routes done at least twice: same sport, same start (about 100 m), same distance (half a mile).
// MODE() picks the name used most often on that route.
export async function getFavoriteRoutes(
  familyId: string,
  personId: string,
  from: string | null,
): Promise<FavoriteRoute[]> {
  await connection();
  return sql<FavoriteRoute[]>`
    SELECT m.sport_group                                         AS sport,
           MODE() WITHIN GROUP (ORDER BY m.name)                 AS name,
           COUNT(*)::int                                         AS times,
           AVG(m.miles)::float8                                  AS miles,
           MAX(m.mph)::float8                                    AS best_mph,
           MIN(m.pace_s_per_mi)::float8                          AS best_pace_s,
           MAX(m.activity_date)::text                            AS last_date
    FROM public.v_strava_activity_metrics m
    JOIN public.profiles p ON p.id = m.profile_id
    WHERE m.profile_id = ${personId}
      AND p.family_id = ${familyId}
      AND m.route_key IS NOT NULL
      AND (${from}::date IS NULL OR m.activity_date >= ${from}::date)
    GROUP BY m.route_key, m.sport_group
    HAVING COUNT(*) >= 2
    ORDER BY times DESC, last_date DESC
    LIMIT 3
  `;
}

// Everything the page needs, in parallel. If sql/16 hasn't been run yet (the view is
// missing), the section shows "not set up" instead of breaking the whole person page.
export type DeepDive = {
  sports: SportSummary[];
  records: DeepDiveRecord[];
  routes: FavoriteRoute[];
} | null;

export async function getDeepDive(familyId: string, personId: string, from: string | null): Promise<DeepDive> {
  try {
    const [sports, records, routes] = await Promise.all([
      getSportSummary(familyId, personId, from),
      getDeepDiveRecords(familyId, personId, from),
      getFavoriteRoutes(familyId, personId, from),
    ]);
    return { sports, records, routes };
  } catch (err) {
    console.error("Strava deep dive failed (has sql/16_strava_deep_dive.sql been run?):", err);
    return null;
  }
}
