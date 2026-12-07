-- ACC 556 Final Project: Family Health Tracker
-- 03_showcase_queries.sql: the non-trivial queries, ready to run against 01 + 02.
-- Author: Nate Hansen
--
-- Each query below is the same SQL the app runs (lib/reports.ts, lib/queries.ts), with the
-- app's parameters filled in: the family is The Demo Family (the one your login sees) and
-- "today" is a fixed date so the results don't move.

-- ============================================================
-- Query 1. The win condition: who wins the month, and how each person moved vs last month.
-- Uses: a view (v_goal_monthly_targets), two CTEs, LEFT JOIN, GROUP BY, NULLIF,
--       and two window functions (RANK, LAG).
-- Why it is built this way:
--   * LEFT JOIN, not JOIN: a goal with zero check-ins must still count its target,
--     or skipping a habit would raise your rate instead of lowering it.
--   * Two steps: count check-ins per goal first, then add up per person. In one step the
--     target repeats on every check-in row and gets summed many times over.
--   * Targets are never stored. The view works them out from the goal's times per week,
--     the days in the month, and any paused days.
--   * RANK() gives tied people the same place. Everyone above 90% wins the prize.
-- ============================================================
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
    WHERE t.month <= DATE '2026-12-01'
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
    WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001'      -- The Demo Family
    GROUP BY p.id, p.full_name, gm.month
)
SELECT to_char(month, 'Mon YYYY') AS month_label,
       full_name                  AS member,
       checkins,
       target,
       completion_pct,
       completion_pct > 90        AS wins_prize,
       RANK() OVER (PARTITION BY month ORDER BY completion_pct DESC NULLS LAST) AS place,
       completion_pct - LAG(completion_pct) OVER (PARTITION BY user_id ORDER BY month) AS change_vs_last_month
FROM member_month
ORDER BY month DESC, place, member;

-- ============================================================
-- Query 2. Streaks: each goal's current run of days in a row, and its longest ever.
-- Uses: the "gaps and islands" trick with ROW_NUMBER(), GROUP BY, FILTER, LEFT JOIN.
-- How it works: for days in a row, the date minus its row number is the same value
-- (Dec 1 - 1, Dec 2 - 2, Dec 3 - 3 all land on Nov 30). A gap changes that value, so
-- grouping by it splits the check-ins into runs.
-- ============================================================
WITH days AS (
    SELECT c.goal_id,
           c.checkin_date,
           c.checkin_date - (ROW_NUMBER() OVER (PARTITION BY c.goal_id
                                                ORDER BY c.checkin_date))::int AS streak_label
    FROM public.checkins c
    JOIN public.goals g    ON g.id = c.goal_id
    JOIN public.profiles p ON p.id = g.user_id
    WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001'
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
       COALESCE(MAX(s.days) FILTER (WHERE s.last_day >= DATE '2026-12-07' - 1), 0) AS current_streak,
       COALESCE(MAX(s.days), 0) AS longest_streak,
       COALESCE(SUM(s.days), 0) AS total_checkins
FROM public.goals g
JOIN public.profiles p ON p.id = g.user_id
LEFT JOIN streaks s    ON s.goal_id = g.id
WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001'
  AND g.end_date IS NULL
GROUP BY p.full_name, g.title
ORDER BY current_streak DESC, longest_streak DESC, member, goal;

-- ============================================================
-- Query 3. Volume: each person's Strava miles per sport over the last 30 days, and their
-- share of the family total. Uses: a view, CASE grouping, SUM() OVER () for the share.
-- ============================================================
SELECT p.full_name,
       m.sport_group,
       COUNT(*)                                   AS activities,
       ROUND(SUM(m.miles), 1)                     AS miles,
       ROUND(SUM(m.moving_time_s) / 3600.0, 1)    AS hours,
       ROUND(100.0 * SUM(m.miles) / SUM(SUM(m.miles)) OVER (), 1) AS share_of_family_pct
FROM public.v_strava_activity_metrics m
JOIN public.profiles p ON p.id = m.profile_id
WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001'
  AND m.activity_date > DATE '2026-12-07' - 30
  AND m.miles > 0
GROUP BY p.full_name, m.sport_group
ORDER BY miles DESC;
