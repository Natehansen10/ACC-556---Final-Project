-- ACC 556: Family Health Tracker. 09: demo data for the class presentation.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project" ONLY.
--
-- WHAT THIS DOES
--   Gives every person in The Hansen Family made-up history from Oct 1, 2026 to yesterday:
--     * one goal for October (ended Oct 31) and a NEW goal for November (still running),
--       so each person has exactly one goal at a time;
--     * check-ins for each goal, at a completion rate chosen below.
--   THE CHECK-INS ARE NOT REAL. They exist so the Leaderboard and Trends have two months to show.
--
-- WHAT IT REPLACES (read this first)
--   It DELETES every goal the family has now, and with them their check-ins and pauses.
--   Before deleting, it copies them into three backup tables (demo_backup_*).
--   10_restore_real_data.sql puts them back. Logins, profiles, prizes, and Strava
--   connections are not touched. Strava activities stay; only their link to a check-in goes.
--
-- HOW TO CHANGE THE STORY
--   Edit the VALUES list in step 3. One row = one person's goal for one month:
--     who:    'nate', 'juice', or a slot number '1'..'8'. Everyone who is not Nate or Juice gets a
--             slot in alphabetical order by name (step 0 shows who gets which slot).
--     rate:   percent of planned sessions that get a check-in (100 = never missed).
--   Safe to run again: it wipes the goals and rebuilds them. The backup is made only the first
--   time, so a second run can never overwrite the real data with the made-up data.
--
-- Run step 0 on its own first and read the result. Then run the whole file (nothing selected),
-- so BEGIN ... COMMIT run together. If it stops with an error, fix the cause and run the whole
-- file again: it starts over cleanly, and the backup of the real data is never overwritten.

-- ============================================================
-- 0. PREVIEW: who is in the family, and which plan each person gets
-- ============================================================
-- Nate and Juice are matched by name. ILIKE = LIKE that ignores upper/lower case.
-- If "who" is wrong for someone, change the two ILIKE patterns here AND in step 3.
SELECT p.full_name,
       COALESCE(CASE WHEN p.full_name ILIKE 'nate%'  THEN 'nate'
                     WHEN p.full_name ILIKE '%juice%' THEN 'juice' END,
                (((ROW_NUMBER() OVER (PARTITION BY (p.full_name ILIKE 'nate%' OR p.full_name ILIKE '%juice%')
                                      ORDER BY p.full_name) - 1) % 8) + 1)::TEXT) AS who,
       (SELECT COUNT(*) FROM public.goals g WHERE g.user_id = p.id) AS goals_now,
       (SELECT COUNT(*) FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
        WHERE g.user_id = p.id) AS checkins_now
FROM public.profiles p
WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
ORDER BY p.full_name;

BEGIN;

-- ============================================================
-- 1. BACK UP the real goals, pauses, and check-ins (first run only)
-- ============================================================
-- CREATE TABLE ... AS SELECT copies the rows into a new table.
-- IF NOT EXISTS: on a second run the backup already exists, so it is left alone.
CREATE TABLE IF NOT EXISTS public.demo_backup_goals AS
SELECT g.*
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001';

CREATE TABLE IF NOT EXISTS public.demo_backup_goal_pauses AS
SELECT gp.*
FROM public.goal_pauses gp
WHERE gp.goal_id IN (SELECT id FROM public.demo_backup_goals);

CREATE TABLE IF NOT EXISTS public.demo_backup_checkins AS
SELECT c.*
FROM public.checkins c
WHERE c.goal_id IN (SELECT id FROM public.demo_backup_goals);

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.demo_backup_goals       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_backup_goal_pauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_backup_checkins    ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_backup_goals, public.demo_backup_goal_pauses, public.demo_backup_checkins
    FROM anon, authenticated;

-- ============================================================
-- 2. REMOVE the family's current goals
-- ============================================================
-- ON DELETE CASCADE removes each goal's check-ins and pauses with it.
DELETE FROM public.goals g
USING public.profiles p
WHERE p.id = g.user_id
  AND p.family_id = 'f0000000-0000-4000-8000-000000000001';

-- ============================================================
-- 3. THE PLAN: one goal per person per month
-- ============================================================
-- A working table that joins each person to their plan rows. Step 5 drops it again.
-- (It is a normal table, not a temporary one: the Supabase SQL editor can drop a temporary
-- table between statements, which fails with: relation "demo_plan" does not exist.)
DROP TABLE IF EXISTS public.demo_plan;
CREATE TABLE public.demo_plan AS
WITH people AS (
    SELECT p.id AS user_id,
           p.full_name,
           COALESCE(CASE WHEN p.full_name ILIKE 'nate%'  THEN 'nate'
                         WHEN p.full_name ILIKE '%juice%' THEN 'juice' END,
                    (((ROW_NUMBER() OVER (PARTITION BY (p.full_name ILIKE 'nate%' OR p.full_name ILIKE '%juice%')
                                          ORDER BY p.full_name) - 1) % 8) + 1)::TEXT) AS who,
           ROW_NUMBER() OVER (ORDER BY p.full_name) AS person_no   -- used to stagger missed days
    FROM public.profiles p
    WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
)
SELECT pe.user_id, pe.full_name, pe.person_no,
       v.month::DATE AS month, v.title, v.category, v.frequency_per_week, v.unit, v.minutes, v.rate
FROM people pe
JOIN (VALUES
    -- who,    month,        title,                                   category,      per week, unit,        minutes, rate
    ('nate',  '2026-10-01', 'Ironman base training 6x per week',      'Fitness',     6,        'sessions',  75,      83),
    ('nate',  '2026-11-01', 'Train for Ironman 6x per week',          'Fitness',     6,        'sessions',  90,      92),
    ('juice', '2026-10-01', 'Ironman base training 6x per week',      'Fitness',     6,        'sessions',  75,      88),
    ('juice', '2026-11-01', 'Train for Ironman 6x per week',          'Fitness',     6,        'sessions',  90,      85),
    ('1',     '2026-10-01', 'Walk 3x per week',                       'Fitness',     3,        'walks',     30,      62),
    ('1',     '2026-11-01', 'Walk 4x per week for 30 minutes',        'Fitness',     4,        'walks',     30,      82),
    ('2',     '2026-10-01', 'Workout 4x per week for 30 minutes',     'Fitness',     4,        'workouts',  30,      78),
    ('2',     '2026-11-01', 'Workout 5x per week for 30 minutes',     'Fitness',     5,        'workouts',  30,      71),
    ('3',     '2026-10-01', 'Run 20 miles per week',                  'Fitness',     4,        'runs',      45,      92),
    ('3',     '2026-11-01', 'Run 25 miles per week',                  'Fitness',     5,        'runs',      50,      76),
    ('4',     '2026-10-01', 'Yoga 3x per week',                       'Mindfulness', 3,        'sessions',  40,      54),
    ('4',     '2026-11-01', 'Stretch 10 minutes every day',           'Mindfulness', 7,        'sessions',  10,      87),
    ('5',     '2026-10-01', 'Strength training 3x per week',          'Fitness',     3,        'sessions',  45,      69),
    ('5',     '2026-11-01', 'Strength training 4x per week',          'Fitness',     4,        'sessions',  45,      76),
    ('6',     '2026-10-01', 'Bike 3x per week',                       'Fitness',     3,        'rides',     60,      77),
    ('6',     '2026-11-01', 'Bike 60 miles per week',                 'Fitness',     4,        'rides',     60,      94),
    ('7',     '2026-10-01', 'Walk 20 minutes every day',              'Fitness',     7,        'walks',     20,      97),
    ('7',     '2026-11-01', 'Walk 30 minutes every day',              'Fitness',     7,        'walks',     30,      90),
    ('8',     '2026-10-01', 'Swim 2x per week',                       'Fitness',     2,        'swims',     40,      44),
    ('8',     '2026-11-01', 'Swim 3x per week',                       'Fitness',     3,        'swims',     40,      69)
) AS v(who, month, title, category, frequency_per_week, unit, minutes, rate)
  ON v.who = pe.who;

-- Locked down like every other table, for the moment it exists.
ALTER TABLE public.demo_plan ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_plan FROM anon, authenticated;

-- ============================================================
-- 4. GOALS: October's goal ended Oct 31; November's is still running
-- ============================================================
INSERT INTO public.goals (user_id, title, category, frequency_per_week, unit, start_date, end_date, created_at)
SELECT pl.user_id, pl.title, pl.category, pl.frequency_per_week, pl.unit,
       pl.month,
       CASE WHEN pl.month = DATE '2026-10-01' THEN DATE '2026-10-31' END,   -- NULL = still running
       pl.month::TIMESTAMP AT TIME ZONE 'America/Denver'
FROM public.demo_plan pl;

-- ============================================================
-- 5. CHECK-INS: from each goal's first day through yesterday
-- ============================================================
-- For each goal:
--   a) list its days (generate_series), up to its end date or yesterday, whichever is first;
--   b) keep the weekdays that fit its frequency (3x a week = Mon, Wed, Fri). ISODOW: 1 = Mon ... 7 = Sun;
--   c) number those planned sessions 1, 2, 3 ... (ROW_NUMBER);
--   d) keep "rate" percent of them, spread evenly. FLOOR(n * rate) goes up by 1 on the sessions
--      that are kept. person_no shifts the pattern so people don't all miss the same days.
INSERT INTO public.checkins (goal_id, checkin_date, duration_minutes, created_at)
SELECT s.goal_id, s.day, s.minutes, (s.day + TIME '18:30') AT TIME ZONE 'America/Denver'
FROM (
    SELECT g.id AS goal_id,
           d.day::DATE AS day,
           pl.minutes,
           pl.rate,
           pl.person_no,
           ROW_NUMBER() OVER (PARTITION BY g.id ORDER BY d.day) AS n
    FROM public.goals g
    JOIN public.demo_plan pl ON pl.user_id = g.user_id AND pl.month = g.start_date
    JOIN (VALUES (1, ARRAY[3]),
                 (2, ARRAY[2,5]),
                 (3, ARRAY[1,3,5]),
                 (4, ARRAY[1,2,4,6]),
                 (5, ARRAY[1,2,3,4,5]),
                 (6, ARRAY[1,2,3,4,5,6]),
                 (7, ARRAY[1,2,3,4,5,6,7])) AS w(frequency_per_week, weekdays)
      ON w.frequency_per_week = g.frequency_per_week
    CROSS JOIN generate_series(
        g.start_date::TIMESTAMP,
        LEAST(COALESCE(g.end_date, 'infinity'::DATE),
              (now() AT TIME ZONE 'America/Denver')::DATE - 1)::TIMESTAMP,
        INTERVAL '1 day') AS d(day)
    WHERE EXTRACT(ISODOW FROM d.day)::INTEGER = ANY (w.weekdays)
) s
WHERE FLOOR((s.n + s.person_no) * s.rate / 100.0) > FLOOR((s.n + s.person_no - 1) * s.rate / 100.0);

-- The plan has done its job.
DROP TABLE public.demo_plan;

COMMIT;

-- ============================================================
-- 6. CHECK: every goal, its target, and its completion rate
-- ============================================================
-- Each person should have two rows (October and November), one goal per month.
SELECT p.full_name,
       to_char(t.month, 'Mon YYYY') AS month,
       g.title,
       g.frequency_per_week AS per_week,
       COUNT(c.id) AS checkins,
       t.target,
       ROUND(100.0 * COUNT(c.id) / t.target, 1) AS pct
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
JOIN public.v_goal_monthly_targets t ON t.goal_id = g.id
LEFT JOIN public.checkins c
       ON c.goal_id = g.id
      AND c.checkin_date >= t.month
      AND c.checkin_date < t.month + INTERVAL '1 month'
WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
GROUP BY p.full_name, t.month, g.title, g.frequency_per_week, t.target
ORDER BY t.month, pct DESC;
