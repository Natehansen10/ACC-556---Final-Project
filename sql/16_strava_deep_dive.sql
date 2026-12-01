-- ACC 556: Family Health Tracker. 16: the Strava deep dive on each person's page (run after 11).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS / OR REPLACE.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE NEW VERSION: the sync writes the new columns and the person
-- page reads the new view.
--
-- WHAT IT ADDS
--   strava_activities  three more columns, all from Strava's activity list (no new permission):
--                        suffer_score  Strava's "Relative Effort": how hard the workout was, from
--                                      heart rate and time. NULL without a heart rate monitor.
--                        start_lat,    where the activity started, to spot routes done again and
--                        start_lng     again. NEVER shown in the app (it can point at a home).
--                      They depend only on the activity, so they belong in this table (3NF).
--   v_strava_activity_metrics  one row per activity with the numbers the deep dive ranks by:
--                      sport group, miles, mph, pace, feet climbed, and a route key. Derived
--                      values are computed here, never stored, so they can't go stale.
--
-- AFTER RUNNING: tap "Sync everyone" on the Volume page (admin). Activities saved before today
-- get the new columns filled in. Until then, "Hardest workout" and "Favorite routes" stay empty.

BEGIN;

ALTER TABLE public.strava_activities
    ADD COLUMN IF NOT EXISTS suffer_score INTEGER       CHECK (suffer_score >= 0),
    ADD COLUMN IF NOT EXISTS start_lat    NUMERIC(8,5)  CHECK (start_lat BETWEEN -90 AND 90),
    ADD COLUMN IF NOT EXISTS start_lng    NUMERIC(8,5)  CHECK (start_lng BETWEEN -180 AND 180);

-- One row per activity, with everything the deep dive compares.
--   sport_group  the same grouping the Volume page uses: 'Run' covers Run, TrailRun, VirtualRun;
--                'Ride' covers Ride, VirtualRide, GravelRide...; hikes count as walks.
--                Anything else keeps its own name (Pickleball, Yoga, WeightTraining).
--   mph          distance / moving time. NULL when the activity has no distance (pickleball),
--                so AVG() and MAX() skip it instead of counting a zero.
--   pace_s_per_mi  seconds per mile, the way runners talk. NULL without distance.
--   route_key    "same route" = same sport, start point within about 100 m (3 decimals of a
--                degree), and distance within half a mile. NULL without a start point.
CREATE OR REPLACE VIEW public.v_strava_activity_metrics AS
SELECT a.id,
       a.profile_id,
       a.name,
       a.sport_type,
       CASE
           WHEN a.sport_type LIKE '%Run'  THEN 'Run'
           WHEN a.sport_type LIKE '%Ride' THEN 'Ride'
           WHEN a.sport_type IN ('Walk', 'Hike') THEN 'Walk'
           WHEN a.sport_type LIKE '%Swim' THEN 'Swim'
           ELSE a.sport_type
       END                                                         AS sport_group,
       a.activity_date,
       a.start_time,
       a.moving_time_s,
       a.distance_m,
       a.distance_m / 1609.344                                     AS miles,
       a.elevation_gain_m * 3.28084                                AS climb_ft,
       a.average_heartrate,
       a.suffer_score,
       CASE WHEN a.distance_m > 0 AND a.moving_time_s > 0
            THEN (a.distance_m / 1609.344) / (a.moving_time_s / 3600.0) END AS mph,
       CASE WHEN a.distance_m > 0
            THEN a.moving_time_s / (a.distance_m / 1609.344) END   AS pace_s_per_mi,
       CASE WHEN a.start_lat IS NOT NULL AND a.distance_m > 0
            THEN concat_ws('|', a.sport_type,
                           round(a.start_lat, 3), round(a.start_lng, 3),
                           round(a.distance_m / 804.672))          -- half-mile steps
       END                                                         AS route_key
FROM public.strava_activities a;

-- Same lock-down as 03_lock_down_api.sql: only the app's server reads it.
REVOKE ALL ON public.v_strava_activity_metrics FROM anon, authenticated;

COMMIT;

-- ============================================================
-- CHECK: one person's deep dive, the same queries the app runs (lib/deep-dive.ts).
-- Change the name on the next line to anyone who connected Strava.
-- ============================================================

-- 1. Per sport: how many, how far, how fast on average, and the best single efforts.
--    Average mph is total miles / total hours (time-weighted), not an average of averages,
--    so one short sprint can't skew it.
SELECT m.sport_group,
       COUNT(*)                                                     AS activities,
       ROUND(SUM(m.miles), 1)                                       AS total_miles,
       ROUND(SUM(m.moving_time_s) / 3600.0, 1)                      AS hours,
       ROUND(SUM(m.miles) FILTER (WHERE m.mph IS NOT NULL)
             / NULLIF(SUM(m.moving_time_s) FILTER (WHERE m.mph IS NOT NULL) / 3600.0, 0), 1) AS avg_mph,
       ROUND(MAX(m.miles), 1)                                       AS longest_miles,
       ROUND(MAX(m.moving_time_s) / 60.0)                           AS longest_minutes,
       ROUND(SUM(m.climb_ft))                                       AS feet_climbed
FROM public.v_strava_activity_metrics m
JOIN public.profiles p ON p.id = m.profile_id
WHERE p.full_name = 'Nate Hansen'
GROUP BY m.sport_group
ORDER BY activities DESC;

-- 2. Fastest effort per sport: the best average speed among efforts long enough to count
--    (a 0.2-mile jog to the mailbox shouldn't be "fastest run"). RANK() numbers each sport's
--    efforts from fastest down, so rank 1 is the record.
SELECT sport_group, name, activity_date, ROUND(miles, 2) AS miles, ROUND(mph, 1) AS mph
FROM (
    SELECT m.*,
           RANK() OVER (PARTITION BY m.sport_group ORDER BY m.mph DESC) AS speed_rank
    FROM public.v_strava_activity_metrics m
    JOIN public.profiles p ON p.id = m.profile_id
    WHERE p.full_name = 'Nate Hansen'
      AND m.mph IS NOT NULL
      AND m.miles >= CASE m.sport_group WHEN 'Run' THEN 3.1 WHEN 'Ride' THEN 5 ELSE 1 END
) ranked
WHERE speed_rank = 1;

-- 3. Favorite routes: route keys done at least twice, most-repeated first.
SELECT MODE() WITHIN GROUP (ORDER BY m.name) AS usual_name,
       m.sport_group,
       COUNT(*)                              AS times,
       ROUND(AVG(m.miles), 1)                AS miles,
       ROUND(MAX(m.mph), 1)                  AS best_mph
FROM public.v_strava_activity_metrics m
JOIN public.profiles p ON p.id = m.profile_id
WHERE p.full_name = 'Nate Hansen'
  AND m.route_key IS NOT NULL
GROUP BY m.route_key, m.sport_group
HAVING COUNT(*) >= 2
ORDER BY times DESC
LIMIT 3;
