-- ACC 556: Family Health Tracker. 09: demo data for the class presentation.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project" ONLY.
--
-- WHAT THIS DOES
--   Gives every person in The Hansen Family made-up history from Oct 1, 2026 to yesterday:
--     * one goal for October (ended Oct 31) and one for November (still running),
--       so each person has exactly one goal at a time;
--     * check-ins for each goal, at a completion rate chosen below.
--   THE CHECK-INS ARE NOT REAL. They exist so the Leaderboard and Trends have two months to show.
--
-- THE STORY (prize rule: everyone above 90% for the month wins)
--   October:  Nate, Curt, Jen, Katie, and Lydia finish above 90%. Everyone else is 80% to 90%.
--   November: still in progress, so the last days decide who gets above 90%.
--
-- WHAT IT REPLACES (read this first)
--   It DELETES every goal the family has now, and with them their check-ins and pauses.
--   Before deleting, it copies them into three backup tables (demo_backup_*).
--   10_restore_real_data.sql puts them back. Logins, profiles, and Strava connections are not
--   touched. Strava activities stay; only their link to a check-in goes.
--   It also removes any Oct or Nov 2026 prize already awarded, because that prize was decided
--   on demo data. Award it again in the app after this runs.
--
-- HOW TO CHANGE THE STORY
--   Edit the VALUES list in step 3. One row = one person's goal for one month:
--     who:    a first name in lower case ('nate', 'juice', 'curt', 'jen', 'katie', 'lindsey',
--             'lydia'), or a slot number '1'..'8'. Anyone whose name isn't matched gets a slot,
--             in alphabetical order (step 0 shows who gets what).
--     rate:   percent of planned sessions that get a check-in (100 = never missed).
--             The number of check-ins is the planned sessions x rate, rounded.
--   Safe to run again: it wipes the goals and rebuilds them. The backup is made only the first
--   time, so a second run can never overwrite the real data with the made-up data.
--
-- Run step 0 on its own first and read the result. Then run the whole file (nothing selected),
-- so BEGIN ... COMMIT run together. If it stops with an error, fix the cause and run the whole
-- file again: it starts over cleanly, and the backup of the real data is never overwritten.

-- ============================================================
-- 0. PREVIEW: who is in the family, and which plan each person gets
-- ============================================================
-- People are matched by first name. If "who" is wrong for someone, change the ILIKE
-- patterns here AND in step 3 (they must be the same).
WITH people AS (
    SELECT n.*,
           -- People matched by name keep that name as "who". Everyone else gets a slot 1..8.
           COALESCE(n.named,
                    (((ROW_NUMBER() OVER (PARTITION BY (n.named IS NULL) ORDER BY n.full_name) - 1) % 8) + 1)::TEXT) AS who
    FROM (
        -- ILIKE = LIKE that ignores upper/lower case. 'jen%' matches Jen, Jenny, Jennifer.
        SELECT p.id AS user_id,
               p.full_name,
               CASE WHEN p.full_name ILIKE 'nate%'    THEN 'nate'
                    WHEN p.full_name ILIKE '%juice%'  THEN 'juice'
                    WHEN p.full_name ILIKE 'curt%'    THEN 'curt'
                    WHEN p.full_name ILIKE 'jen%'     THEN 'jen'
                    WHEN p.full_name ILIKE 'katie%'   THEN 'katie'
                    WHEN p.full_name ILIKE 'lindsey%' THEN 'lindsey'
                    WHEN p.full_name ILIKE 'lydia%'   THEN 'lydia' END AS named
        FROM public.profiles p
        WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
    ) n
)
SELECT pe.full_name,
       pe.who,
       (SELECT COUNT(*) FROM public.goals g WHERE g.user_id = pe.user_id) AS goals_now,
       (SELECT COUNT(*) FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
        WHERE g.user_id = pe.user_id) AS checkins_now
FROM people pe
ORDER BY pe.full_name;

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
-- 2. REMOVE the family's current goals, and prizes awarded on demo data
-- ============================================================
-- ON DELETE CASCADE removes each goal's check-ins and pauses with it.
DELETE FROM public.goals g
USING public.profiles p
WHERE p.id = g.user_id
  AND p.family_id = 'f0000000-0000-4000-8000-000000000001';

-- A prize for these months could only have been decided on demo data. CASCADE removes its winners.
DELETE FROM public.monthly_prizes
WHERE family_id = 'f0000000-0000-4000-8000-000000000001'
  AND month IN (DATE '2026-10-01', DATE '2026-11-01');

-- ============================================================
-- 3. THE PLAN: one goal per person per month
-- ============================================================
-- A working table that joins each person to their plan rows. Step 5 drops it again.
-- (It is a normal table, not a temporary one: the Supabase SQL editor can drop a temporary
-- table between statements, which fails with: relation "demo_plan" does not exist.)
DROP TABLE IF EXISTS public.demo_plan;
CREATE TABLE public.demo_plan AS
WITH people AS (
    SELECT w.*,
           ROW_NUMBER() OVER (ORDER BY w.full_name) AS person_no   -- used to stagger missed days
    FROM (
    SELECT n.*,
           -- People matched by name keep that name as "who". Everyone else gets a slot 1..8.
           COALESCE(n.named,
                    (((ROW_NUMBER() OVER (PARTITION BY (n.named IS NULL) ORDER BY n.full_name) - 1) % 8) + 1)::TEXT) AS who
    FROM (
        -- ILIKE = LIKE that ignores upper/lower case. 'jen%' matches Jen, Jenny, Jennifer.
        SELECT p.id AS user_id,
               p.full_name,
               CASE WHEN p.full_name ILIKE 'nate%'    THEN 'nate'
                    WHEN p.full_name ILIKE '%juice%'  THEN 'juice'
                    WHEN p.full_name ILIKE 'curt%'    THEN 'curt'
                    WHEN p.full_name ILIKE 'jen%'     THEN 'jen'
                    WHEN p.full_name ILIKE 'katie%'   THEN 'katie'
                    WHEN p.full_name ILIKE 'lindsey%' THEN 'lindsey'
                    WHEN p.full_name ILIKE 'lydia%'   THEN 'lydia' END AS named
        FROM public.profiles p
        WHERE p.family_id = 'f0000000-0000-4000-8000-000000000001'
    ) n
    ) w
)
SELECT pe.user_id, pe.full_name, pe.person_no,
       v.month::DATE AS month, v.title, v.category, v.frequency_per_week, v.unit, v.minutes, v.rate
FROM people pe
JOIN (VALUES
    -- who,      month,        title,                                 category,      per week, unit,       minutes, rate
    -- October: above 90% = Nate, Curt, Jen, Katie, Lydia. Everyone else 80% to 90%.
    ('nate',    '2026-10-01', 'Ironman base training 6x per week',    'Fitness',     6,        'sessions', 75,      93),
    ('nate',    '2026-11-01', 'Train for Ironman 6x per week',        'Fitness',     6,        'sessions', 90,      92),
    ('juice',   '2026-10-01', 'Ironman base training 6x per week',    'Fitness',     6,        'sessions', 75,      89),
    ('juice',   '2026-11-01', 'Train for Ironman 6x per week',        'Fitness',     6,        'sessions', 90,      96),
    ('curt',    '2026-10-01', 'Walk for 1 hour 5x per week',          'Fitness',     5,        'walks',    60,      95),
    ('curt',    '2026-11-01', 'Walk for 1 hour 5x per week',          'Fitness',     5,        'walks',    60,      95),
    ('jen',     '2026-10-01', 'Pickleball 4x per week',               'Fitness',     4,        'games',    60,      94),
    ('jen',     '2026-11-01', 'Pickleball 4x per week',               'Fitness',     4,        'games',    60,      88),
    ('katie',   '2026-10-01', 'Walk 5x per week',                     'Fitness',     5,        'walks',    30,      91),
    ('katie',   '2026-11-01', 'Walk 5x per week',                     'Fitness',     5,        'walks',    30,      85),
    ('lindsey', '2026-10-01', 'Walk 5x per week',                     'Fitness',     5,        'walks',    30,      86),
    ('lindsey', '2026-11-01', 'Walk 5x per week',                     'Fitness',     5,        'walks',    30,      95),
    ('lydia',   '2026-10-01', 'Pilates 3x per week',                  'Fitness',     3,        'classes',  45,      92),
    ('lydia',   '2026-11-01', 'Pilates 3x per week',                  'Fitness',     3,        'classes',  45,      92),
    -- Slots, for anyone not matched by name above. October is 80% to 90% for all of them.
    ('1',       '2026-10-01', 'Walk 3x per week',                     'Fitness',     3,        'walks',    30,      85),
    ('1',       '2026-11-01', 'Walk 4x per week for 30 minutes',      'Fitness',     4,        'walks',    30,      88),
    ('2',       '2026-10-01', 'Workout 4x per week for 30 minutes',   'Fitness',     4,        'workouts', 30,      83),
    ('2',       '2026-11-01', 'Workout 5x per week for 30 minutes',   'Fitness',     5,        'workouts', 30,      90),
    ('3',       '2026-10-01', 'Run 20 miles per week',                'Fitness',     4,        'runs',     45,      89),
    ('3',       '2026-11-01', 'Run 25 miles per week',                'Fitness',     5,        'runs',     50,      86),
    ('4',       '2026-10-01', 'Yoga 3x per week',                     'Mindfulness', 3,        'sessions', 40,      85),
    ('4',       '2026-11-01', 'Stretch 10 minutes every day',         'Mindfulness', 7,        'sessions', 10,      87),
    ('5',       '2026-10-01', 'Strength training 3x per week',        'Fitness',     3,        'sessions', 45,      85),
    ('5',       '2026-11-01', 'Strength training 4x per week',        'Fitness',     4,        'sessions', 45,      82),
    ('6',       '2026-10-01', 'Bike 3x per week',                     'Fitness',     3,        'rides',    60,      85),
    ('6',       '2026-11-01', 'Bike 60 miles per week',               'Fitness',     4,        'rides',    60,      94),
    ('7',       '2026-10-01', 'Walk 20 minutes every day',            'Fitness',     7,        'walks',    20,      87),
    ('7',       '2026-11-01', 'Walk 30 minutes every day',            'Fitness',     7,        'walks',    30,      90),
    ('8',       '2026-10-01', 'Swim 2x per week',                     'Fitness',     2,        'swims',    40,      89),
    ('8',       '2026-11-01', 'Swim 3x per week',                     'Fitness',     3,        'swims',    40,      85)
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
--   c) number those planned sessions 1, 2, 3 ... (ROW_NUMBER) and count them (COUNT ... OVER);
--   d) keep = planned sessions x rate, rounded. Those "keep" sessions are spread evenly:
--      FLOOR(n * keep / planned) goes up by exactly 1 on each kept session, "keep" times in all.
--      person_no shifts the pattern so people don't all miss the same days.
INSERT INTO public.checkins (goal_id, checkin_date, duration_minutes, created_at)
SELECT k.goal_id, k.day, k.minutes, (k.day + TIME '18:30') AT TIME ZONE 'America/Denver'
FROM (
    SELECT s.*,
           ROUND(s.planned * s.rate / 100.0)::INTEGER AS keep,
           (s.person_no * 7) % s.planned              AS shift
    FROM (
        SELECT g.id AS goal_id,
               d.day::DATE AS day,
               pl.minutes,
               pl.rate,
               pl.person_no,
               ROW_NUMBER() OVER (PARTITION BY g.id ORDER BY d.day) AS n,
               COUNT(*)     OVER (PARTITION BY g.id)                AS planned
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
) k
WHERE FLOOR((k.n * k.keep + k.shift) / k.planned::NUMERIC)
    > FLOOR(((k.n - 1) * k.keep + k.shift) / k.planned::NUMERIC);

-- The plan has done its job.
DROP TABLE public.demo_plan;

COMMIT;

-- ============================================================
-- 6. CHECK: every goal, its target, and its completion rate
-- ============================================================
-- Each person should have two rows (October and November), one goal per month.
-- wins_prize = above 90% (the app's rule). November is still in progress.
SELECT p.full_name,
       to_char(t.month, 'Mon YYYY') AS month,
       g.title,
       g.frequency_per_week AS per_week,
       COUNT(c.id) AS checkins,
       t.target,
       ROUND(100.0 * COUNT(c.id) / t.target, 1) AS pct,
       (100.0 * COUNT(c.id) / t.target > 90) AS wins_prize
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
