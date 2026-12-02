-- ACC 556: Family Health Tracker. 18: the SQL the app runs, ready to paste into Supabase.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project", SQL Editor.
--
-- WHAT THIS IS
--   The app's own queries, with the blanks filled in so each one runs as it is.
--   In the app, three values are filled in for you on every request:
--     your family   -> here: (SELECT id FROM public.families WHERE name = 'The Hansen Family')
--     today         -> here: (now() AT TIME ZONE 'America/Denver')::date
--     you           -> here: the first person whose name starts with "nate" (queries marked "as you")
--   To be someone else, change 'nate%' in that query.
--
-- HOW TO USE IT
--   Select ONE query (from its SELECT or WITH down to the semicolon) and click Run.
--   The Supabase editor only shows the last result, so running the whole file shows only query 24.
--
-- SAFE: every query that runs is a SELECT. Nothing here changes any data.
--   The writes (what a button does) are shown in Part B inside comments, so they can't run by
--   accident. Each one has a SELECT beside it that shows the rows that button would touch.
--   Where the app's query is long, a note says where the full text lives.

-- ####################################################################
-- PART A. READS: what runs when you OPEN a page
-- ####################################################################

-- ============================================================
-- 1. EVERY PAGE: "who is signed in?"                              (lib/auth.ts)
-- ============================================================
-- Your login id is also your profiles.id. This turns it into your name, role, family, and
-- what "today" is on your own clock. Every other query uses that family id.
SELECT p.id, p.full_name, p.role, f.name AS family_name, p.timezone,
       (now() AT TIME ZONE p.timezone)::date                    AS today,
       ((now() AT TIME ZONE p.timezone)::date - 1)              AS yesterday,
       date_trunc('month', now() AT TIME ZONE p.timezone)::date AS month
FROM public.profiles p
JOIN public.families f ON f.id = p.family_id
WHERE p.id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1);

-- ============================================================
-- 2. TODAY: the board (every goal x the last 7 days)              (lib/queries.ts getTodayBoard)
-- ============================================================
-- generate_series makes one row per day. CROSS JOIN pairs every goal with every day.
-- LEFT JOIN checkins marks the days that have a check-in: no row = not done.
SELECT p.full_name,
       g.title,
       d.day::date AS day,
       (c.id IS NOT NULL) AS done,
       c.note,
       (SELECT COUNT(*) FROM public.cheers ch WHERE ch.checkin_id = c.id) AS cheers
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
CROSS JOIN generate_series(((now() AT TIME ZONE 'America/Denver')::date - 6)::timestamp, (now() AT TIME ZONE 'America/Denver')::date::timestamp, INTERVAL '1 day') AS d(day)
LEFT JOIN public.checkins c ON c.goal_id = g.id AND c.checkin_date = d.day::date
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND g.start_date <= (now() AT TIME ZONE 'America/Denver')::date
  AND (g.end_date IS NULL OR g.end_date >= (now() AT TIME ZONE 'America/Denver')::date - 6)
ORDER BY p.full_name, g.title, d.day;

-- ============================================================
-- 3. TODAY: the family pulse (today's check-ins and their times)  (lib/queries.ts getPulse)
-- ============================================================
-- One row = one beat on the heartbeat line. A Strava check-in uses the workout's start time;
-- a hand check-in uses the moment it was saved, turned into Mountain time.
-- The beat's hover card says what the workout was: the note for a hand check-in, and the
-- activity's name, sport, distance, time, and heart rate for a Strava one (NULL otherwise).
SELECT split_part(p.full_name, ' ', 1) AS first_name,
       g.title,
       COALESCE(to_char(a.start_time, 'FMHH12:MI AM'),
                to_char(c.created_at AT TIME ZONE 'America/Denver', 'FMHH12:MI AM')) AS at,
       (c.strava_activity_id IS NOT NULL) AS from_strava,
       c.note,
       a.name AS activity_name,
       a.sport_type,
       ROUND((a.distance_m / 1609.344)::numeric, 1) AS miles,
       ROUND(a.moving_time_s / 60.0)                AS minutes,
       ROUND(a.average_heartrate)                   AS avg_heartrate
FROM public.checkins c
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = g.user_id
LEFT JOIN public.strava_activities a ON a.id = c.strava_activity_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND c.checkin_date = (now() AT TIME ZONE 'America/Denver')::date
ORDER BY c.created_at;

-- ============================================================
-- 4. TODAY (as you): cheers you haven't seen yet                  (lib/queries.ts getNewCheers)
-- ============================================================
-- The banner at the top of your card. seen_at IS NULL = you haven't tapped "Thanks".
SELECT g.title, c.checkin_date,
       array_agg(split_part(p.full_name, ' ', 1) ORDER BY ch.created_at) AS cheered_by
FROM public.cheers ch
JOIN public.checkins c ON c.id = ch.checkin_id
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = ch.from_user_id
WHERE g.user_id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1)
  AND ch.seen_at IS NULL
GROUP BY c.id, g.title, c.checkin_date
ORDER BY c.checkin_date DESC;

-- ============================================================
-- 5. GOALS: every goal with this month's progress                 (lib/queries.ts getFamilyGoals)
-- ============================================================
-- The ring on each goal card = month_checkins / month_target. The target comes from the view.
SELECT p.full_name,
       g.title,
       g.frequency_per_week,
       t.target AS month_target,
       (SELECT COUNT(*) FROM public.checkins c
         WHERE c.goal_id = g.id
           AND c.checkin_date >= date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date
           AND c.checkin_date <  (date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date) + INTERVAL '1 month')::date) AS month_checkins,
       (SELECT gp.paused_on FROM public.goal_pauses gp
         WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL) AS paused_on,
       g.end_date,
       g.strava_sport_type
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
LEFT JOIN public.v_goal_monthly_targets t
       ON t.goal_id = g.id AND t.month = date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND (g.end_date IS NULL OR g.end_date >= date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date)
ORDER BY p.full_name, g.created_at;

-- ============================================================
-- 6. GOALS: the row of squares (which days each goal was done)    (lib/queries.ts getGoalDays)
-- ============================================================
SELECT p.full_name, g.title, c.checkin_date
FROM public.checkins c
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = g.user_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND c.checkin_date >= date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date
ORDER BY p.full_name, g.title, c.checkin_date;

-- ============================================================
-- 7. THE MONTHLY TARGET: what the view calculates                 (sql/08_pause.sql)
-- ============================================================
-- target = ROUND(times per week x days not paused / 7). Never stored: worked out every time.
SELECT p.full_name, g.title, t.month, t.frequency_per_week, t.days_in_month, t.target
FROM public.v_goal_monthly_targets t
JOIN public.goals g    ON g.id = t.goal_id
JOIN public.profiles p ON p.id = g.user_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
ORDER BY t.month DESC, p.full_name;

-- ============================================================
-- 8. LEADERBOARD: the podium and the race (THE WIN CONDITION)     (lib/queries.ts getLeaderboard)
-- ============================================================
-- Step 1 (the CTE): one row per goal, its target and its check-ins this month.
-- Step 2: add up each person's goals, work out the rate, and RANK() them.
-- To see last month, change both (now() AT TIME ZONE 'America/Denver')::date to ((now() AT TIME ZONE 'America/Denver')::date - INTERVAL '1 month').
WITH goal_totals AS (
    SELECT p.id, p.full_name, t.goal_id, t.target, COUNT(c.id) AS checkins
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g    ON g.id = t.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.checkins c
           ON c.goal_id = t.goal_id
          AND c.checkin_date >= t.month
          AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND t.month = date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date
    GROUP BY p.id, p.full_name, t.goal_id, t.target
)
SELECT RANK() OVER (ORDER BY SUM(checkins)::numeric / SUM(target) DESC) AS place,
       full_name,
       SUM(checkins) AS checkins,
       SUM(target)   AS target,
       ROUND(100.0 * SUM(checkins) / SUM(target), 1) AS completion_pct,
       (100.0 * SUM(checkins) / SUM(target) > 90)    AS above_prize_line
FROM goal_totals
GROUP BY id, full_name
ORDER BY place, full_name;

-- ============================================================
-- 9. LEADERBOARD: prizes already awarded and who won              (monthly_prizes + winners)
-- ============================================================
SELECT to_char(pr.month, 'Mon YYYY') AS month,
       to_char(pr.awarded_at AT TIME ZONE 'America/Denver', 'Mon FMDD, YYYY') AS awarded_on,
       string_agg(p.full_name, ', ' ORDER BY p.full_name) AS winners
FROM public.monthly_prizes pr
LEFT JOIN public.monthly_prize_winners w ON w.prize_id = pr.id
LEFT JOIN public.profiles p              ON p.id = w.user_id
WHERE pr.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
GROUP BY pr.id, pr.month, pr.awarded_at
ORDER BY pr.month DESC;

-- ============================================================
-- 10. TRENDS > MONTHLY: rate, place, and change vs last month     (lib/reports.ts, exact text)
-- ============================================================
-- RANK() ranks inside each month. LAG() reads the same person's month before.
WITH goal_month AS (
    SELECT g.user_id,
           t.goal_id,
           t.month,
           t.target,
           COUNT(c.id) AS checkins
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g ON g.id = t.goal_id
    LEFT JOIN public.checkins c
           ON c.goal_id = t.goal_id
          AND c.checkin_date >= t.month
          AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
    -- Stop at today's month in your timezone. The view's CURRENT_DATE is UTC, which is
    -- already next month from 5 PM Mountain on a month's last day.
    WHERE t.month <= date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)
    GROUP BY g.user_id, t.goal_id, t.month, t.target
),
member_month AS (
    SELECT p.id AS user_id,
           p.full_name,
           gm.month,
           SUM(gm.checkins) AS checkins,
           SUM(gm.target)   AS target,
           ROUND(100.0 * SUM(gm.checkins) / NULLIF(SUM(gm.target), 0), 1) AS completion_pct
    FROM goal_month gm
    JOIN public.profiles p ON p.id = gm.user_id
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND (NULL::uuid IS NULL OR p.id = NULL::uuid)
    GROUP BY p.id, p.full_name, gm.month
)
SELECT to_char(month, 'Mon YYYY') AS month_label,
       full_name                  AS member,
       checkins,
       target,
       completion_pct,
       RANK() OVER (PARTITION BY month ORDER BY completion_pct DESC NULLS LAST) AS place,
       completion_pct - LAG(completion_pct) OVER (PARTITION BY user_id ORDER BY month) AS change_vs_last_month
FROM member_month
ORDER BY month DESC, place, member;

-- ============================================================
-- 11. TRENDS > WEEKLY: check-ins per person per week vs their goal (lib/reports.ts, exact text)
-- ============================================================
WITH this_week AS (
    -- Weeks start on Sunday. EXTRACT(DOW) is 0 on Sunday ... 6 on Saturday,
    -- so today minus DOW days = this week's Sunday.
    SELECT (now() AT TIME ZONE 'America/Denver')::date - EXTRACT(DOW FROM (now() AT TIME ZONE 'America/Denver')::date)::int AS sunday
),
weeks AS (
    SELECT generate_series((t.sunday - 35)::timestamp,
                           t.sunday::timestamp,
                           INTERVAL '1 week')::date AS week_start
    FROM this_week t
),
member_week AS (
    SELECT w.week_start,
           p.full_name,
           COUNT(c.id) AS checkins,
           (SELECT COALESCE(SUM(g2.frequency_per_week), 0)
            FROM public.goals g2
            WHERE g2.user_id = p.id
              AND g2.start_date <= w.week_start + 6
              AND (g2.end_date IS NULL OR g2.end_date >= w.week_start)
              -- a goal paused for the whole week is not part of that week's goal
              AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                              WHERE gp.goal_id = g2.id
                                AND gp.paused_on <= w.week_start
                                AND (gp.resumed_on IS NULL OR gp.resumed_on > w.week_start + 6))) AS weekly_goal
    FROM weeks w
    CROSS JOIN public.profiles p
    LEFT JOIN public.goals g ON g.user_id = p.id
    LEFT JOIN public.checkins c
           ON c.goal_id = g.id
          AND c.checkin_date >= w.week_start
          AND c.checkin_date <  w.week_start + 7
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND (NULL::uuid IS NULL OR p.id = NULL::uuid)
    GROUP BY w.week_start, p.id, p.full_name
)
SELECT to_char(week_start, 'Mon FMDD') AS week_of,
       full_name                     AS member,
       checkins,
       weekly_goal,
       ROUND(100.0 * checkins / NULLIF(weekly_goal, 0), 1) AS pct_of_goal
FROM member_week
WHERE weekly_goal > 0 OR checkins > 0      -- skip people with no goal that week
ORDER BY week_start DESC, member;

-- ============================================================
-- 12. TRENDS > STREAKS: days in a row, now and longest ever        (lib/reports.ts, exact text)
-- ============================================================
-- The trick: a date minus its row number is the same for every day of one unbroken run.
WITH days AS (
    SELECT c.goal_id,
           c.checkin_date,
           c.checkin_date - (ROW_NUMBER() OVER (PARTITION BY c.goal_id
                                                ORDER BY c.checkin_date))::int AS streak_label
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND (NULL::uuid IS NULL OR p.id = NULL::uuid)
),
streaks AS (
    SELECT goal_id,
           MAX(checkin_date) AS last_day,
           COUNT(*)          AS days
    FROM days
    GROUP BY goal_id, streak_label
)
SELECT p.full_name AS member,
       g.title     AS goal,
       COALESCE(MAX(s.days) FILTER (WHERE s.last_day >= (now() AT TIME ZONE 'America/Denver')::date - 1), 0) AS current_streak,
       COALESCE(MAX(s.days), 0) AS longest_streak,
       COALESCE(SUM(s.days), 0) AS total_checkins
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
LEFT JOIN streaks s    ON s.goal_id = g.id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND (NULL::uuid IS NULL OR p.id = NULL::uuid)
  AND g.end_date IS NULL
GROUP BY p.full_name, g.title
ORDER BY current_streak DESC, longest_streak DESC, member, goal;

-- ============================================================
-- 13. TRENDS > WEEKDAYS: which day the family checks in most       (lib/reports.ts, exact text)
-- ============================================================
-- SUM(COUNT(*)) OVER () is the grand total, so each day's share comes out of the same query.
SELECT to_char(c.checkin_date, 'FMDay') AS weekday,
       COUNT(*)                         AS checkins,
       COUNT(DISTINCT g.user_id)        AS people,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS share_pct
FROM public.checkins c
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = g.user_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND (NULL::uuid IS NULL OR p.id = NULL::uuid)
GROUP BY EXTRACT(DOW FROM c.checkin_date), to_char(c.checkin_date, 'FMDay')
ORDER BY EXTRACT(DOW FROM c.checkin_date);

-- ============================================================
-- 14. VOLUME: distance per person, per sport, per day (Week view)  (lib/queries.ts getVolume)
-- ============================================================
-- "buckets" lists the last 7 days. Change '1 day' to '7 days' or '1 month', and 7 to 13 or 12,
-- for the other ranges: it is the same query. CROSS JOIN gives everyone every sport and every
-- day, so a rest day shows as 0 instead of going missing.
WITH buckets AS (
    SELECT k AS bucket_no,
           (((now() AT TIME ZONE 'America/Denver')::date + 1) - k * INTERVAL '1 day')::date           AS first_day,
           (((now() AT TIME ZONE 'America/Denver')::date + 1) - (k - 1) * INTERVAL '1 day')::date - 1 AS last_day
    FROM generate_series(1, 7) AS k
)
SELECT p.full_name,
       s.sport,
       b.first_day,
       COUNT(a.id) AS activities,
       ROUND((COALESCE(SUM(a.distance_m), 0) / 1609.344)::numeric, 1) AS miles,
       ROUND(COALESCE(SUM(a.moving_time_s), 0) / 60.0)                AS minutes
FROM public.profiles p
JOIN public.strava_connections sc ON sc.profile_id = p.id
CROSS JOIN (VALUES ('Run', 1), ('Ride', 2), ('Swim', 3), ('Walk', 4), ('Pickleball', 5)) AS s(sport, sort_order)
CROSS JOIN buckets b
LEFT JOIN public.strava_activities a
       ON a.profile_id = p.id
      AND (a.sport_type LIKE '%' || s.sport OR (s.sport = 'Walk' AND a.sport_type = 'Hike'))
      AND a.activity_date BETWEEN b.first_day AND b.last_day
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
GROUP BY p.full_name, s.sport, s.sort_order, b.bucket_no, b.first_day
HAVING COUNT(a.id) > 0            -- the app keeps the zeros for the chart; hidden here to keep it short
ORDER BY p.full_name, s.sort_order, b.first_day;

-- ============================================================
-- 15. VOLUME > TOGETHER: the family's combined numbers, last 30 days
-- ============================================================
-- The app adds these up from query 14's rows. This is the same total in one query.
SELECT ROUND((SUM(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                                           OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
              / 1609.344)::numeric, 1)                         AS miles_on_foot_and_bike,
       COUNT(*)                                                AS activities,
       ROUND(SUM(a.moving_time_s) / 3600.0, 1)                 AS hours_moving,
       ROUND((SUM(a.elevation_gain_m) * 3.28084)::numeric)     AS feet_climbed
FROM public.strava_activities a
JOIN public.profiles p ON p.id = a.profile_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND a.activity_date > (now() AT TIME ZONE 'America/Denver')::date - 30;

-- ============================================================
-- 16. JOURNEY: each journey, and each person's miles toward it     (lib/queries.ts getJourneys)
-- ============================================================
-- Progress is never stored. It is the SUM of everyone's Strava distance since the journey's
-- start date. CROSS JOIN journeys x people, so someone with no miles still shows as 0.
SELECT j.title,
       j.target_miles,
       j.start_date,
       p.full_name,
       ROUND((COALESCE(SUM(a.distance_m), 0) / 1609.344)::numeric, 1) AS miles
FROM public.family_journeys j
CROSS JOIN public.profiles p
JOIN public.strava_connections sc ON sc.profile_id = p.id
LEFT JOIN public.strava_activities a
       ON a.profile_id = p.id
      AND a.activity_date >= j.start_date
      AND (a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
           OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')
WHERE j.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
GROUP BY j.id, j.title, j.target_miles, j.start_date, j.created_at, p.id, p.full_name
ORDER BY j.created_at, miles DESC;

-- ============================================================
-- 17. JOURNEY: the family's pace (miles a day)                     (lib/queries.ts getFamilyPace)
-- ============================================================
-- "Days left" on every journey and picture = miles left / the family's miles_per_day.
-- Each person is averaged over their OWN history (the last year, or since their first activity
-- if that is shorter, never less than 30 days). The family's pace is those averages added up:
-- the total of the miles_per_day column below.
SELECT COALESCE(split_part(p.full_name, ' ', 1), 'THE FAMILY') AS person,
       MAX(x.days) AS days_averaged_over,
       ROUND(SUM(x.meters / x.days / 1609.344)::numeric, 1)   AS miles_per_day,
       ROUND(SUM(x.climb_m / x.days * 3.28084)::numeric)      AS feet_climbed_per_day
FROM (
    SELECT a.profile_id,
           GREATEST((now() AT TIME ZONE 'America/Denver')::date - MIN(a.activity_date) + 1, 30) AS days,
           COALESCE(SUM(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                                               OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'), 0) AS meters,
           COALESCE(SUM(a.elevation_gain_m), 0) AS climb_m
    FROM public.strava_activities a
    JOIN public.profiles pr ON pr.id = a.profile_id
    WHERE pr.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND a.activity_date >  (now() AT TIME ZONE 'America/Denver')::date - 365
      AND a.activity_date <= (now() AT TIME ZONE 'America/Denver')::date
    GROUP BY a.profile_id
) x
JOIN public.profiles p ON p.id = x.profile_id
GROUP BY ROLLUP (p.full_name)          -- ROLLUP adds the last row: the whole family
ORDER BY (p.full_name IS NULL), miles_per_day DESC;

-- ============================================================
-- 18. JOURNEY: the six pictures (all time)                         (lib/queries.ts getFamilyDistance)
-- ============================================================
-- One query gives miles and meters climbed. The page divides: Everest = 8,848.86 m,
-- a lap = 400 m, Provo to Salt Lake = 45 mi, the Earth = 24,901 mi, the Atlantic = 3,460 mi,
-- the Moon = 238,855 mi.
SELECT ROUND((x.meters / 1609.344)::numeric)           AS miles,
       ROUND((x.climb_m / 8848.86)::numeric, 2)        AS times_up_everest,
       ROUND((x.meters / 400)::numeric)                AS laps_of_a_track,
       ROUND((x.meters / 1609.344 / 45)::numeric, 1)   AS provo_to_salt_lake_trips,
       ROUND((100 * x.meters / 1609.344 / 24901)::numeric, 1) AS pct_around_the_world,
       ROUND((x.meters / 1609.344 / 3460)::numeric, 2) AS atlantic_crossings,
       ROUND((238855 - x.meters / 1609.344)::numeric)  AS miles_to_the_moon
FROM (
    SELECT COALESCE(SUM(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride'
                                                 OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'), 0)::float8 AS meters,
           COALESCE(SUM(a.elevation_gain_m), 0)::float8 AS climb_m
    FROM public.strava_activities a
    JOIN public.profiles p ON p.id = a.profile_id
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
) x;

-- ============================================================
-- 19. PERSON PAGE (as you): the header numbers                     (lib/people.ts getPerson)
-- ============================================================
SELECT p.full_name,
       (SELECT MIN(c.checkin_date) FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
         WHERE g.user_id = p.id) AS first_check_in,
       (SELECT COUNT(*) FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
         WHERE g.user_id = p.id) AS check_ins,
       (SELECT COUNT(*) FROM public.cheers ch
          JOIN public.checkins c ON c.id = ch.checkin_id
          JOIN public.goals g    ON g.id = c.goal_id
         WHERE g.user_id = p.id) AS cheers_received,
       (SELECT COUNT(*) FROM public.cheers ch WHERE ch.from_user_id = p.id) AS cheers_given,
       (SELECT COUNT(*) FROM public.monthly_prize_winners w WHERE w.user_id = p.id) AS prizes
FROM public.profiles p
WHERE p.id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1);

-- ============================================================
-- 20. PERSON PAGE (as you): biggest fans                           (lib/people.ts getFans)
-- ============================================================
SELECT split_part(p.full_name, ' ', 1) AS fan, COUNT(*) AS cheers
FROM public.cheers ch
JOIN public.checkins c ON c.id = ch.checkin_id
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = ch.from_user_id
WHERE g.user_id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1)
GROUP BY p.id, p.full_name
ORDER BY cheers DESC, fan
LIMIT 5;

-- ============================================================
-- 21. MONTHLY PAGE: whole family days this month                   (lib/month.ts getMonthTotals)
-- ============================================================
-- A whole family day = everyone with a goal running that day checked in at least once.
-- "running" = who was expected each day. per_day compares expected with who showed up.
WITH days AS (
    SELECT d::date AS day
    FROM generate_series(date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date::timestamp), (now() AT TIME ZONE 'America/Denver')::date::timestamp, INTERVAL '1 day') AS d
),
family_checkins AS (
    SELECT c.checkin_date AS day, g.user_id
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
),
running AS (
    SELECT DISTINCT d.day, g.user_id
    FROM days d
    JOIN public.goals g    ON g.start_date <= d.day AND (g.end_date IS NULL OR g.end_date >= d.day)
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                      WHERE gp.goal_id = g.id AND gp.paused_on <= d.day
                        AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day))
)
SELECT r.day,
       COUNT(*) AS people_expected,
       COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM family_checkins fc
                                      WHERE fc.day = r.day AND fc.user_id = r.user_id)) AS people_checked_in,
       (COUNT(*) = COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM family_checkins fc
                                                  WHERE fc.day = r.day AND fc.user_id = r.user_id))) AS whole_family_day
FROM running r
GROUP BY r.day
ORDER BY r.day;

-- ============================================================
-- 22. MONTHLY PAGE: notes people wrote this month                  (lib/month.ts getMonthNotes)
-- ============================================================
SELECT split_part(p.full_name, ' ', 1) AS first_name, g.title, c.checkin_date, c.note
FROM public.checkins c
JOIN public.goals g    ON g.id = c.goal_id
JOIN public.profiles p ON p.id = g.user_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND c.checkin_date >= date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date)::date
  AND c.note IS NOT NULL AND c.note <> ''
ORDER BY c.checkin_date DESC, c.created_at DESC
LIMIT 6;

-- ============================================================
-- 23. STRAVA (as you): your recent activities                      (lib/queries.ts getMyStravaActivities)
-- ============================================================
-- The list on your own Today card. counted_for = the goal it checked in, if any.
SELECT a.name, a.sport_type, a.activity_date,
       ROUND((a.distance_m / 1609.344)::numeric, 1) AS miles,
       ROUND(a.moving_time_s / 60.0)                AS minutes,
       g.title AS counted_for
FROM public.strava_activities a
LEFT JOIN public.checkins c ON c.strava_activity_id = a.id
LEFT JOIN public.goals g    ON g.id = c.goal_id
WHERE a.profile_id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1)
ORDER BY a.activity_date DESC, a.id DESC
LIMIT 5;

-- ============================================================
-- 23b. WORKOUTS: what each person's workout was                    (lib/workouts.ts getWorkouts)
-- ============================================================
-- The whole family, today: the cards on the Today tiles' arrows. The person page runs the same
-- query for one person and 26 weeks (add: AND p.id = that person, and widen the dates).
-- A workout is a check-in; a Strava check-in brings its activity along (LEFT JOIN keeps hand
-- check-ins, with NULLs). UNION ALL adds Strava activities that are not a check-in.
-- The family shares these with each other. The fence is p.family_id: another family gets no rows.
-- The start point (start_lat, start_lng) is never selected.
SELECT split_part(p.full_name, ' ', 1) AS first_name,
       w.day,
       w.goal,
       w.note,
       COALESCE(to_char(a.start_time, 'FMHH12:MI AM'),
                to_char(w.saved_at AT TIME ZONE 'America/Denver', 'FMHH12:MI AM')) AS at,
       a.name,
       a.sport_type,
       ROUND((a.distance_m / 1609.344)::numeric, 1)   AS miles,
       ROUND(a.moving_time_s / 60.0)                  AS minutes,
       ROUND((a.elevation_gain_m * 3.28084)::numeric) AS feet_climbed,
       ROUND(a.average_heartrate)                     AS avg_heartrate,
       a.suffer_score                                 AS relative_effort
FROM (
    SELECT g.user_id AS member_id, c.checkin_date AS day, g.title AS goal, c.note,
           c.created_at AS saved_at, c.strava_activity_id AS activity_id
    FROM public.checkins c
    JOIN public.goals g ON g.id = c.goal_id
    UNION ALL
    SELECT sa.profile_id, sa.activity_date, NULL, NULL, sa.imported_at, sa.id
    FROM public.strava_activities sa
    WHERE NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.strava_activity_id = sa.id)
) w
JOIN public.profiles p ON p.id = w.member_id
LEFT JOIN public.strava_activities a ON a.id = w.activity_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
  AND w.day = (now() AT TIME ZONE 'America/Denver')::date
ORDER BY p.full_name, COALESCE(a.start_time, (w.saved_at AT TIME ZONE 'America/Denver')::time) DESC;

-- ####################################################################
-- PART B. WRITES: what runs when you TAP a button
-- ####################################################################
-- The statement the button runs is inside a comment (so it can't run here). In the app the
-- blanks (${...}) are filled in from your login, never from the page.
-- Under each one is a SELECT you CAN run, showing the rows that button reads or would touch.
-- The best way to see a write: tap the button in the app, then run the SELECT again.

-- ------------------------------------------------------------
-- TAP A GOAL (check in)                                            (app/actions.ts logCheckin)
-- ------------------------------------------------------------
-- First the app checks the goal is yours, not paused, the day is today or yesterday, and that
-- month's prize isn't awarded yet. Then:
--
--   INSERT INTO public.checkins (goal_id, checkin_date, note)
--   VALUES (${goal}, ${today}, ${note});
--
-- A second tap the same day is stopped by UNIQUE (goal_id, checkin_date).
--
-- TAP AGAIN (undo)                                                 (undoCheckin)
--
--   DELETE FROM public.checkins WHERE goal_id = ${goal} AND checkin_date = ${today};
--
-- Its cheers go with it (ON DELETE CASCADE).
-- See it: your check-ins, newest first. Tap a goal in the app, run this again, and a row appears.
SELECT g.title, c.checkin_date, c.note,
       to_char(c.created_at AT TIME ZONE 'America/Denver', 'Mon FMDD, FMHH12:MI:SS AM') AS saved_at,
       (c.strava_activity_id IS NOT NULL) AS from_strava
FROM public.checkins c
JOIN public.goals g ON g.id = c.goal_id
WHERE g.user_id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1)
ORDER BY c.created_at DESC
LIMIT 10;

-- ------------------------------------------------------------
-- TAP A HEART (cheer)                                              (cheer / uncheer / thankCheers)
-- ------------------------------------------------------------
--   INSERT INTO public.cheers (checkin_id, from_user_id)
--   SELECT c.id, ${you}
--   FROM public.checkins c
--   JOIN public.goals g    ON g.id = c.goal_id
--   JOIN public.profiles p ON p.id = g.user_id
--   WHERE c.id = ${checkin}
--     AND p.family_id = ${your_family}     -- only inside your family
--     AND g.user_id <> ${you}              -- never your own check-in
--   ON CONFLICT DO NOTHING;                 -- a double tap does nothing
--
-- Tap again:   DELETE FROM public.cheers WHERE checkin_id = ${checkin} AND from_user_id = ${you};
-- Tap Thanks:  UPDATE public.cheers SET seen_at = now() ...   (every unseen cheer on YOUR check-ins)
--
-- See it: the newest cheers in the family.
SELECT fan.full_name AS cheered_by, own.full_name AS for_person, g.title, c.checkin_date,
       to_char(ch.created_at AT TIME ZONE 'America/Denver', 'Mon FMDD, FMHH12:MI:SS AM') AS cheered_at,
       (ch.seen_at IS NOT NULL) AS seen
FROM public.cheers ch
JOIN public.checkins c   ON c.id = ch.checkin_id
JOIN public.goals g      ON g.id = c.goal_id
JOIN public.profiles own ON own.id = g.user_id
JOIN public.profiles fan ON fan.id = ch.from_user_id
WHERE own.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
ORDER BY ch.created_at DESC
LIMIT 10;

-- ------------------------------------------------------------
-- GOALS PAGE BUTTONS                                               (app/actions.ts)
-- ------------------------------------------------------------
-- Add goal:   INSERT INTO public.goals (user_id, title, category, frequency_per_week, unit, start_date, strava_sport_type)
--             VALUES (${you}, ${title}, ..., ${first day of this month}, ...);
-- Rename:     UPDATE public.goals SET title = ${new_title} WHERE id = ${goal} AND user_id = ${you};
-- Pause:      INSERT INTO public.goal_pauses (goal_id, paused_on) SELECT g.id, ${today} FROM public.goals g
--             WHERE g.id = ${goal} AND g.user_id = ${you} AND g.end_date IS NULL AND NOT EXISTS (an open pause);
-- Resume:     UPDATE public.goal_pauses SET resumed_on = ${today} WHERE goal_id = ${goal} AND resumed_on IS NULL;
-- End:        UPDATE public.goals SET end_date = ${today} WHERE id = ${goal} AND user_id = ${you} AND end_date IS NULL;
-- Delete:     DELETE FROM public.goals WHERE id = ${goal} AND user_id = ${you};   -- check-ins, pauses, cheers cascade
-- Strava:     UPDATE public.goals SET strava_sport_type = ${type} WHERE id = ${goal} AND user_id = ${you};
--
-- Every one has "user_id = ${you}", so you can only change your own goals.
-- See it: your goals and everything hanging off them.
SELECT g.title, g.frequency_per_week, g.start_date, g.end_date, g.strava_sport_type,
       (SELECT COUNT(*) FROM public.checkins c WHERE c.goal_id = g.id) AS check_ins,
       (SELECT COUNT(*) FROM public.goal_pauses gp WHERE gp.goal_id = g.id) AS pauses,
       (SELECT gp.paused_on FROM public.goal_pauses gp WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL) AS paused_since
FROM public.goals g
WHERE g.user_id = (SELECT id FROM public.profiles WHERE full_name ILIKE 'nate%' ORDER BY created_at LIMIT 1)
ORDER BY g.created_at DESC;

-- ------------------------------------------------------------
-- AWARD PRIZE (family admin)                                       (app/actions.ts awardPrize)
-- ------------------------------------------------------------
-- One transaction: both inserts save, or neither does.
--
--   BEGIN;
--   INSERT INTO public.monthly_prizes (family_id, month) VALUES (${family}, ${month})
--   ON CONFLICT (family_id, month) DO NOTHING RETURNING id;     -- can't be awarded twice
--
--   INSERT INTO public.monthly_prize_winners (prize_id, user_id)
--   SELECT ${prize}, id FROM member_progress                    -- the Leaderboard's own query
--   WHERE target > 0 AND 100.0 * checkins / target > 90;        -- everyone above 90%
--   COMMIT;
--
-- See it: who WOULD win last month if you awarded it now.
WITH goal_totals AS (
    SELECT p.id, p.full_name, t.target, COUNT(c.id) AS checkins
    FROM public.v_goal_monthly_targets t
    JOIN public.goals g    ON g.id = t.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    LEFT JOIN public.checkins c
           ON c.goal_id = t.goal_id
          AND c.checkin_date >= t.month
          AND c.checkin_date <  (t.month + INTERVAL '1 month')::date
    WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
      AND t.month = (date_trunc('month', (now() AT TIME ZONE 'America/Denver')::date) - INTERVAL '1 month')::date
    GROUP BY p.id, p.full_name, t.goal_id, t.target
)
SELECT full_name,
       ROUND(100.0 * SUM(checkins) / SUM(target), 1) AS completion_pct,
       (100.0 * SUM(checkins) / SUM(target) > 90)    AS would_win
FROM goal_totals
GROUP BY id, full_name
ORDER BY completion_pct DESC;

-- ------------------------------------------------------------
-- STRAVA SYNC (opening Today, or "Sync now")                       (lib/strava.ts syncStrava)
-- ------------------------------------------------------------
-- 1. Save the activities Strava sent. The key is Strava's own id, so nothing is saved twice.
--
--   INSERT INTO public.strava_activities (id, profile_id, name, sport_type, activity_date, distance_m, ...)
--   VALUES (...), (...)
--   ON CONFLICT (id) DO UPDATE SET elevation_gain_m = EXCLUDED.elevation_gain_m, ...
--   RETURNING id, (xmax = 0) AS is_new;       -- is_new = this statement inserted it
--
-- 2. Turn each NEW activity into a check-in on a matching goal: one per goal per day.
--
--   INSERT INTO public.checkins (goal_id, checkin_date, strava_activity_id)
--   SELECT DISTINCT ON (g.id, a.activity_date) g.id, a.activity_date, a.id
--   FROM public.strava_activities a
--   JOIN public.goals g ON g.user_id = a.profile_id
--   WHERE a.id IN (the new ones)
--     AND (g.strava_sport_type = 'Any' OR a.sport_type LIKE '%' || g.strava_sport_type)
--     AND a.activity_date >= g.start_date ... and not ended, not paused
--   ON CONFLICT DO NOTHING;
--
-- See it: check-ins that came from Strava, with the activity behind each one.
SELECT p.full_name, g.title, c.checkin_date, a.sport_type,
       ROUND((a.distance_m / 1609.344)::numeric, 1) AS miles
FROM public.checkins c
JOIN public.strava_activities a ON a.id = c.strava_activity_id
JOIN public.goals g             ON g.id = c.goal_id
JOIN public.profiles p          ON p.id = g.user_id
WHERE p.family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
ORDER BY c.checkin_date DESC
LIMIT 15;

-- ------------------------------------------------------------
-- JOURNEY BUTTONS (family admin)                                   (setJourney / deleteJourney)
-- ------------------------------------------------------------
-- Add journey:    INSERT INTO public.family_journeys (family_id, title, target_miles, start_date, created_by,
--                                                     start_lat, start_lng, end_lat, end_lng, route_polyline)
--                 VALUES (${family}, ${title}, ${miles}, ${start}, ${you}, ...);
-- Delete journey: DELETE FROM public.family_journeys WHERE id = ${journey} AND family_id = ${family};
--
-- 24. See it: the family's journeys as stored. Note there is no "progress" column anywhere.
SELECT title, target_miles, start_date,
       (start_lat IS NOT NULL)      AS picked_on_the_map,
       (route_polyline IS NOT NULL) AS follows_a_road,
       created_at
FROM public.family_journeys
WHERE family_id = (SELECT id FROM public.families WHERE name = 'The Hansen Family')
ORDER BY created_at;
