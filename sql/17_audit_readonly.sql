-- ACC 556: Family Health Tracker. 17: a read-only audit of the live data.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project", SQL Editor.
--
-- SELECT ONLY. This file changes nothing: no INSERT, UPDATE, DELETE, or ALTER anywhere in it.
-- Run the whole file. It returns seven results; the notes say what a healthy answer looks like.

-- ============================================================
-- 1. HOW MUCH DATA: rows in every table
-- ============================================================
SELECT 'families' AS table_name, COUNT(*) AS row_count FROM public.families
UNION ALL SELECT 'profiles', COUNT(*) FROM public.profiles
UNION ALL SELECT 'goals', COUNT(*) FROM public.goals
UNION ALL SELECT 'goal_pauses', COUNT(*) FROM public.goal_pauses
UNION ALL SELECT 'checkins', COUNT(*) FROM public.checkins
UNION ALL SELECT 'cheers', COUNT(*) FROM public.cheers
UNION ALL SELECT 'monthly_prizes', COUNT(*) FROM public.monthly_prizes
UNION ALL SELECT 'monthly_prize_winners', COUNT(*) FROM public.monthly_prize_winners
UNION ALL SELECT 'strava_connections', COUNT(*) FROM public.strava_connections
UNION ALL SELECT 'strava_activities', COUNT(*) FROM public.strava_activities
UNION ALL SELECT 'family_journeys', COUNT(*) FROM public.family_journeys;

-- ============================================================
-- 2. RULES THE APP ENFORCES (not the database). Expected: every count is 0.
-- ============================================================
-- These rules span two tables, so a simple constraint can't hold them. The app's SQL checks
-- them on every write. A number above 0 means a row got in some other way (the SQL Editor).
SELECT 'check-ins before their goal started' AS rule, COUNT(*) AS broken
FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
WHERE c.checkin_date < g.start_date
UNION ALL
SELECT 'check-ins after their goal ended', COUNT(*)
FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
WHERE g.end_date IS NOT NULL AND c.checkin_date > g.end_date
UNION ALL
SELECT 'cheers on your own check-in', COUNT(*)
FROM public.cheers ch JOIN public.checkins c ON c.id = ch.checkin_id JOIN public.goals g ON g.id = c.goal_id
WHERE g.user_id = ch.from_user_id
UNION ALL
SELECT 'cheers from another family', COUNT(*)
FROM public.cheers ch
JOIN public.checkins c   ON c.id = ch.checkin_id
JOIN public.goals g      ON g.id = c.goal_id
JOIN public.profiles own ON own.id = g.user_id
JOIN public.profiles fan ON fan.id = ch.from_user_id
WHERE own.family_id IS DISTINCT FROM fan.family_id
UNION ALL
SELECT 'prize winners from another family', COUNT(*)
FROM public.monthly_prize_winners w
JOIN public.monthly_prizes pr ON pr.id = w.prize_id
JOIN public.profiles p        ON p.id = w.user_id
WHERE p.family_id IS DISTINCT FROM pr.family_id
UNION ALL
SELECT 'Strava check-ins using someone else''s activity', COUNT(*)
FROM public.checkins c
JOIN public.goals g             ON g.id = c.goal_id
JOIN public.strava_activities a ON a.id = c.strava_activity_id
WHERE a.profile_id <> g.user_id
UNION ALL
SELECT 'people with no family (they see the "not set up" page)', COUNT(*)
FROM public.profiles WHERE family_id IS NULL
UNION ALL
SELECT 'goals still open for more than one pause', COUNT(*)
FROM (SELECT goal_id FROM public.goal_pauses WHERE resumed_on IS NULL GROUP BY goal_id HAVING COUNT(*) > 1) x;

-- ============================================================
-- 3. THE LEADERBOARD, COMPUTED TWO WAYS. Expected: "agree" is true on every row.
-- ============================================================
-- Way A is the app's way: the target comes from the view v_goal_monthly_targets.
-- Way B ignores the view: it lists every day of the month, drops the paused days, and
-- applies the formula by hand. This month and last month, every family.
WITH months AS (
    SELECT (date_trunc('month', now() AT TIME ZONE 'America/Denver') - k * INTERVAL '1 month')::date AS month
    FROM generate_series(0, 1) AS k
),
way_a AS (
    SELECT g.user_id, t.month,
           SUM(t.target) AS target,
           SUM((SELECT COUNT(*) FROM public.checkins c
                WHERE c.goal_id = t.goal_id
                  AND c.checkin_date >= t.month
                  AND c.checkin_date <  (t.month + INTERVAL '1 month')::date)) AS checkins
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g ON g.id = t.goal_id
    JOIN months m       ON m.month = t.month
    GROUP BY g.user_id, t.month
),
goal_days AS (
    -- one row per goal per month it was running, with the number of days that were not paused
    SELECT g.id AS goal_id, g.user_id, g.frequency_per_week, m.month,
           COUNT(*) FILTER (WHERE NOT EXISTS (
               SELECT 1 FROM public.goal_pauses gp
               WHERE gp.goal_id = g.id
                 AND gp.paused_on <= d.day::date
                 AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day::date))) AS live_days
    FROM public.goals g
    JOIN months m
      ON m.month >= date_trunc('month', g.start_date)::date
     AND m.month <= date_trunc('month', COALESCE(g.end_date, (now() AT TIME ZONE 'America/Denver')::date))::date
    CROSS JOIN LATERAL generate_series(m.month::timestamp,
                                       (m.month + INTERVAL '1 month' - INTERVAL '1 day')::timestamp,
                                       INTERVAL '1 day') AS d(day)
    GROUP BY g.id, g.user_id, g.frequency_per_week, m.month
),
way_b AS (
    SELECT gd.user_id, gd.month,
           SUM(GREATEST(ROUND(gd.frequency_per_week * gd.live_days / 7.0), 1)) AS target,
           SUM((SELECT COUNT(*) FROM public.checkins c
                WHERE c.goal_id = gd.goal_id
                  AND EXTRACT(YEAR FROM c.checkin_date)  = EXTRACT(YEAR FROM gd.month)
                  AND EXTRACT(MONTH FROM c.checkin_date) = EXTRACT(MONTH FROM gd.month))) AS checkins
    FROM goal_days gd
    WHERE gd.live_days > 0
    GROUP BY gd.user_id, gd.month
)
SELECT f.name AS family,
       to_char(b.month, 'Mon YYYY') AS month,
       p.full_name,
       a.checkins AS checkins_app, a.target AS target_app,
       b.checkins AS checkins_by_hand, b.target AS target_by_hand,
       ROUND(100.0 * b.checkins / b.target, 1) AS completion_pct,
       (a.checkins IS NOT DISTINCT FROM b.checkins AND a.target IS NOT DISTINCT FROM b.target) AS agree
FROM way_b b
JOIN public.profiles p ON p.id = b.user_id
JOIN public.families f ON f.id = p.family_id
LEFT JOIN way_a a      ON a.user_id = b.user_id AND a.month = b.month
ORDER BY f.name, b.month DESC, completion_pct DESC;

-- ============================================================
-- 4. AWARDED PRIZES vs THE BOARD TODAY. Expected: "matches_board" is true on every row.
-- ============================================================
-- For every prize already awarded: is each person a saved winner, and are they above 90% on
-- the board as it stands now? A false row means the month changed after the prize was awarded
-- (a goal was deleted, or someone used "Mark yesterday done" on the 1st).
WITH rates AS (
    SELECT g.user_id, t.month,
           100.0 * SUM((SELECT COUNT(*) FROM public.checkins c
                        WHERE c.goal_id = t.goal_id
                          AND c.checkin_date >= t.month
                          AND c.checkin_date <  (t.month + INTERVAL '1 month')::date))
                 / SUM(t.target) AS pct
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g ON g.id = t.goal_id
    GROUP BY g.user_id, t.month
)
SELECT f.name AS family,
       to_char(pr.month, 'Mon YYYY') AS month,
       p.full_name,
       ROUND(r.pct, 1) AS completion_pct_now,
       (w.user_id IS NOT NULL) AS saved_as_winner,
       (r.pct > 90)            AS above_90_now,
       ((w.user_id IS NOT NULL) = (r.pct > 90)) AS matches_board
FROM public.monthly_prizes pr
JOIN public.families f ON f.id = pr.family_id
JOIN public.profiles p ON p.family_id = pr.family_id
JOIN rates r           ON r.user_id = p.id AND r.month = pr.month
LEFT JOIN public.monthly_prize_winners w ON w.prize_id = pr.id AND w.user_id = p.id
ORDER BY pr.month DESC, r.pct DESC;

-- ============================================================
-- 5. STRAVA: who is connected, how fresh, and how complete
-- ============================================================
-- missing_details > 0 means activities saved before sql/11 or sql/16: tap "Sync everyone".
-- A last_synced more than a day old means that person hasn't opened the app (or revoked access).
SELECT p.full_name,
       to_char(sc.last_synced_at AT TIME ZONE 'America/Denver', 'Mon FMDD, FMHH12:MI AM') AS last_synced,
       COUNT(a.id)                                   AS activities,
       MIN(a.activity_date)                          AS oldest,
       MAX(a.activity_date)                          AS newest,
       COUNT(a.id) FILTER (WHERE a.start_time IS NULL) AS missing_details,
       (SELECT COUNT(*) FROM public.goals g
         WHERE g.user_id = p.id AND g.end_date IS NULL AND g.strava_sport_type IS NOT NULL) AS goals_linked_to_strava
FROM public.strava_connections sc
JOIN public.profiles p ON p.id = sc.profile_id
LEFT JOIN public.strava_activities a ON a.profile_id = p.id
GROUP BY p.id, p.full_name, sc.last_synced_at
ORDER BY p.full_name;

-- ============================================================
-- 6. JOURNEYS: miles so far and the family's pace (the numbers on the Journey page)
-- ============================================================
SELECT j.title,
       j.start_date,
       j.target_miles,
       ROUND((COALESCE(SUM(a.distance_m), 0) / 1609.344)::numeric, 1) AS miles_so_far,
       ROUND((100.0 * COALESCE(SUM(a.distance_m), 0) / 1609.344 / j.target_miles)::numeric, 1) AS pct_of_the_way,
       (j.start_lat IS NOT NULL)      AS on_the_map,
       (j.route_polyline IS NOT NULL) AS has_a_road
FROM public.family_journeys j
JOIN public.profiles p ON p.family_id = j.family_id
JOIN public.strava_connections sc ON sc.profile_id = p.id
LEFT JOIN public.strava_activities a
       ON a.profile_id = p.id
      AND a.activity_date >= j.start_date
      AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
           OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
GROUP BY j.id, j.title, j.start_date, j.target_miles, j.start_lat, j.route_polyline, j.created_at
ORDER BY j.created_at;

-- ============================================================
-- 7. LOCK-DOWN: can the public API read any table? Expected: api_can_read is false everywhere.
-- ============================================================
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT')          AS api_can_read,
       has_table_privilege('authenticated', c.oid, 'SELECT') AS signed_in_api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v')
ORDER BY c.relname;
