-- ACC 556: Family Health Tracker. 14: every Strava activity counts toward a goal.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project" ONLY.
--
-- WHAT THIS DOES
--   For everyone who connected Strava, sets each of their running goals to
--   "Any activity from Strava" (goals.strava_sport_type = 'Any'). From then on, any activity
--   they log on Strava checks in the goal for that day.
--   Then it checks those goals in for THIS MONTH's activities that are already imported and
--   haven't counted for anything yet (the same thing the app does when you change the setting
--   on the Goals page). Past months are never touched, so awarded prizes still match the board.
--
-- WHAT IT DOES NOT TOUCH
--   Goals of people who have not connected Strava, ended goals, and paused goals.
--   It deletes nothing. Anyone can change their own goal back on the Goals page
--   ("Change this goal" > "Counts from Strava").
--
-- GOOD TO KNOW
--   * "Any" means any: a run would also check in a goal like "Stretch before bed". Read the
--     preview in step 0 first. To leave a goal out, add its title to the NOT IN list in step 1.
--   * To change ONLY goals that are already linked to Strava (and leave manual goals manual),
--     use the line marked OPTION B in steps 0 and 1 instead of the line above it.
--   * One activity checks in one goal, once. If a person has two goals, an activity counts for
--     the goal they created first.
--   * If the demo data is loaded (09_demo_backfill.sql), this changes the DEMO goals. The real
--     goals are in the backup tables and come back unchanged, so run this again after
--     10_restore_real_data.sql.
--   Safe to run again: goals already set to 'Any' stay as they are, and no check-in is doubled.

-- ============================================================
-- 0. PREVIEW: run this on its own first. These are the goals that will change.
-- ============================================================
SELECT p.full_name,
       g.title,
       COALESCE(g.strava_sport_type, 'manual only') AS counts_now,
       'Any' AS counts_after
FROM public.goals g
JOIN public.profiles p            ON p.id = g.user_id
JOIN public.strava_connections sc ON sc.profile_id = p.id        -- only people who connected Strava
WHERE g.end_date IS NULL                                          -- still running
  AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp             -- not paused right now
                  WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL)
  AND g.strava_sport_type IS DISTINCT FROM 'Any'
  -- OPTION B: AND g.strava_sport_type IS NOT NULL
ORDER BY p.full_name, g.title;

-- Then run everything from BEGIN to COMMIT together.
BEGIN;

-- ============================================================
-- 1. Set the goals to "Any activity from Strava"
-- ============================================================
UPDATE public.goals g
SET strava_sport_type = 'Any'
FROM public.strava_connections sc
WHERE sc.profile_id = g.user_id
  AND g.end_date IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                  WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL)
  AND g.strava_sport_type IS DISTINCT FROM 'Any'
  -- OPTION B: AND g.strava_sport_type IS NOT NULL
  AND g.title NOT IN ('');   -- to leave goals out, list their titles here: ('Stretch before bed', 'Take meds')

-- ============================================================
-- 2. Check in this month's activities that haven't counted yet
-- ============================================================
-- One check-in per goal per day (DISTINCT ON), from the day's first activity.
-- NOT EXISTS skips activities that already made a check-in, and ON CONFLICT DO NOTHING skips
-- days that already have one, so nothing is counted twice.
-- "This month" is worked out in each person's own time zone, like the app does.
INSERT INTO public.checkins (goal_id, checkin_date, strava_activity_id)
SELECT DISTINCT ON (g.id, a.activity_date)
       g.id, a.activity_date, a.id
FROM public.goals g
JOIN public.profiles p          ON p.id = g.user_id
JOIN public.strava_activities a ON a.profile_id = g.user_id
WHERE g.strava_sport_type = 'Any'
  AND a.activity_date >= date_trunc('month', now() AT TIME ZONE p.timezone)::date
  AND a.activity_date >= g.start_date
  AND (g.end_date IS NULL OR a.activity_date <= g.end_date)
  AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                  WHERE gp.goal_id = g.id
                    AND gp.paused_on <= a.activity_date
                    AND (gp.resumed_on IS NULL OR gp.resumed_on > a.activity_date))
  AND NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.strava_activity_id = a.id)
ORDER BY g.id, a.activity_date, g.created_at, a.id
ON CONFLICT DO NOTHING;

COMMIT;

-- ============================================================
-- 3. CHECK: every connected person's running goals, and this month's check-ins from Strava
-- ============================================================
SELECT p.full_name,
       g.title,
       g.strava_sport_type AS counts,
       COUNT(c.id) FILTER (WHERE c.strava_activity_id IS NOT NULL) AS strava_checkins_this_month,
       COUNT(c.id) AS all_checkins_this_month
FROM public.goals g
JOIN public.profiles p            ON p.id = g.user_id
JOIN public.strava_connections sc ON sc.profile_id = p.id
LEFT JOIN public.checkins c
       ON c.goal_id = g.id
      AND c.checkin_date >= date_trunc('month', now() AT TIME ZONE p.timezone)::date
WHERE g.end_date IS NULL
GROUP BY p.full_name, g.title, g.strava_sport_type
ORDER BY p.full_name, g.title;
