# SQL breakdown: Family Health Tracker

Prep sheet. The SQL below is shortened to the part that matters; the full text is in the file named beside each one.

## The one-line version

**11 tables and 2 views in 3NF. Every number on screen is computed by a query, never stored.**

Rule that holds everywhere: every query filters on the logged-in person's `family_id`, so no one sees another family's rows.

## 1. The schema

| Table | One row per | Key idea |
| --- | --- | --- |
| `families` | family | |
| `profiles` | person | `family_id` is one foreign key: one family per person |
| `goals` | goal | `frequency_per_week`, `start_date`, `end_date` (NULL = running) |
| `checkins` | goal per day | `UNIQUE (goal_id, checkin_date)`: no double counting |
| `goal_pauses` | pause | dates kept, so past months never change |
| `monthly_prizes` | family per month | `UNIQUE (family_id, month)` |
| `monthly_prize_winners` | winner | linking table, key `(prize_id, user_id)` |
| `cheers` | person cheering a check-in | linking table, key `(checkin_id, from_user_id)` |
| `strava_connections` | connected person | 1 to 1 with `profiles`, holds tokens |
| `strava_activities` | Strava activity | key is Strava's own id, so re-imports can't duplicate |
| `family_journeys` | shared distance goal | progress is never stored |

Views: `v_goal_monthly_targets` (the monthly target) and `v_strava_activity_metrics` (miles, mph, pace per activity).

Files: `sql/01`, `07`, `08`, `11`, `13`, `16`.

**3NF moves worth saying out loud**
- `checkins` has no `user_id`. The owner is found through `goals`. Storing it would be a transitive dependency.
- Prizes are two tables. `awarded_at` depends on the family and month, not on the winner.
- A Strava check-in does not copy miles or minutes. They stay in `strava_activities` and are read with a JOIN.

## 2. The monthly target (a view)

```sql
CREATE VIEW v_goal_monthly_targets AS
SELECT goal_id, month,
       GREATEST(ROUND(frequency_per_week * (days_in_month - paused_days) / 7.0), 1) AS target
FROM (
  SELECT g.id AS goal_id, m.month_start::date AS month, g.frequency_per_week, ...
  FROM goals g,
       generate_series(date_trunc('month', g.start_date),
                       date_trunc('month', COALESCE(g.end_date, CURRENT_DATE)),
                       INTERVAL '1 month') AS m(month_start)
) x;
```

- `generate_series` makes one row per month each goal was running.
- The target is calculated, not stored. Paused days come out of it.
- File: `sql/08_pause.sql`.

## 3. The leaderboard (the win condition)

```sql
WITH goal_totals AS (
  SELECT p.id, p.full_name, t.goal_id, t.target, COUNT(c.id) AS checkins
  FROM v_goal_monthly_targets t
  JOIN goals g    ON g.id = t.goal_id
  JOIN profiles p ON p.id = g.user_id
  LEFT JOIN checkins c ON c.goal_id = t.goal_id
                      AND c.checkin_date >= t.month
                      AND c.checkin_date <  t.month + INTERVAL '1 month'
  WHERE t.month = DATE '2026-11-01' AND p.family_id = '...'
  GROUP BY p.id, p.full_name, t.goal_id, t.target
)
SELECT full_name,
       ROUND(100.0 * SUM(checkins) / SUM(target), 1) AS completion_pct,
       RANK() OVER (ORDER BY SUM(checkins) * 1.0 / SUM(target) DESC) AS place
FROM goal_totals
GROUP BY id, full_name;
```

- **Two steps on purpose.** The CTE counts check-ins per goal, then the outer query adds each person's goals. In one step the target repeats on every check-in row and comes out many times too big.
- **`LEFT JOIN`** keeps a goal with zero check-ins, so skipping a goal still counts against you.
- **`RANK()`** gives tied people the same place.
- Files: `sql/06_showcase_query.sql`, `lib/queries.ts` (`memberProgress`, `getLeaderboard`).

## 4. Today's board

```sql
SELECT g.id, d.day::date, (c.id IS NOT NULL) AS done
FROM goals g
CROSS JOIN generate_series(today - 6, today, INTERVAL '1 day') AS d(day)
LEFT JOIN checkins c ON c.goal_id = g.id AND c.checkin_date = d.day::date
WHERE p.family_id = $1;
```

- `CROSS JOIN` pairs every goal with each of the last 7 days.
- `LEFT JOIN` marks the days that have a check-in. No row means not done.
- File: `lib/queries.ts` (`getTodayBoard`).

## 5. Streaks (gaps and islands)

```sql
WITH days AS (
  SELECT goal_id, checkin_date,
         checkin_date - ROW_NUMBER() OVER (PARTITION BY goal_id ORDER BY checkin_date)::int AS streak_label
  FROM checkins
),
streaks AS (
  SELECT goal_id, MAX(checkin_date) AS last_day, COUNT(*) AS days
  FROM days GROUP BY goal_id, streak_label
)
SELECT MAX(days) FILTER (WHERE last_day >= today - 1) AS current_streak,
       MAX(days)                                      AS longest_streak
FROM streaks GROUP BY goal_id;
```

- The trick: **date minus row number is the same for every day in one unbroken run.** Group by it and each group is a streak.
- `FILTER` picks out the streak that is still alive.
- File: `lib/reports.ts` (streaks).

## 6. Month over month

```sql
SELECT month, full_name, completion_pct,
       RANK() OVER (PARTITION BY month ORDER BY completion_pct DESC)           AS place,
       completion_pct - LAG(completion_pct) OVER (PARTITION BY user_id ORDER BY month) AS change_vs_last_month
FROM member_month;
```

- `LAG` reads the same person's previous month, so the change is one subtraction.
- `PARTITION BY month` ranks inside each month.
- File: `lib/reports.ts` (monthly).

## 7. Day of week

```sql
SELECT to_char(checkin_date, 'FMDay') AS weekday, COUNT(*) AS checkins,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS share_pct
FROM checkins ...
GROUP BY EXTRACT(DOW FROM checkin_date), to_char(checkin_date, 'FMDay');
```

- `SUM(COUNT(*)) OVER ()` is the grand total, so each day's share is computed in the same query.
- File: `lib/reports.ts` (weekday).

## 8. Writes that protect themselves

**Check in.** The `UNIQUE` constraint rejects a second check-in for the same goal and day.

**Cheer.** An `INSERT ... SELECT` that only finds the row when it is someone else's check-in in your own family:

```sql
INSERT INTO cheers (checkin_id, from_user_id)
SELECT c.id, $me
FROM checkins c JOIN goals g ON g.id = c.goal_id JOIN profiles p ON p.id = g.user_id
WHERE c.id = $checkin AND p.family_id = $my_family AND g.user_id <> $me
ON CONFLICT DO NOTHING;
```

- A made-up id, your own check-in, or another family's check-in inserts nothing.
- `ON CONFLICT DO NOTHING` makes a double tap harmless.

**Award the prize.** One transaction: insert the prize row, then insert a winner row for everyone above 90%, using the same `memberProgress` SQL the leaderboard shows. A prize is never saved without its winners, and the winners always match the board.

File: `app/actions.ts`.

## 9. Strava

**Import without duplicates**

```sql
INSERT INTO strava_activities (...) VALUES (...)
ON CONFLICT (id) DO UPDATE SET elevation_gain_m = EXCLUDED.elevation_gain_m, ...
RETURNING id, (xmax = 0) AS is_new;
```

- The primary key is Strava's own activity id, so the same activity can never be saved twice.
- `xmax = 0` is true only for rows this statement inserted. Only new activities become check-ins.

**Activity becomes a check-in**

```sql
INSERT INTO checkins (goal_id, checkin_date, strava_activity_id)
SELECT DISTINCT ON (g.id, a.activity_date) g.id, a.activity_date, a.id
FROM strava_activities a JOIN goals g ON g.user_id = a.profile_id
WHERE g.strava_sport_type = 'Any' OR a.sport_type LIKE '%' || g.strava_sport_type
ON CONFLICT DO NOTHING;
```

- `DISTINCT ON` keeps one check-in per goal per day.
- `LIKE '%Run'` also matches TrailRun and VirtualRun.

File: `lib/strava.ts`.

**What a workout was (shared inside the family)**

```sql
SELECT w.day, w.goal, w.note, a.name, a.sport_type, a.distance_m, a.moving_time_s,
       a.average_heartrate, a.suffer_score
FROM (
  SELECT g.user_id AS member_id, c.checkin_date AS day, g.title AS goal, c.note,
         c.strava_activity_id AS activity_id
  FROM checkins c JOIN goals g ON g.id = c.goal_id
  UNION ALL
  SELECT sa.profile_id, sa.activity_date, NULL, NULL, sa.id
  FROM strava_activities sa
  WHERE NOT EXISTS (SELECT 1 FROM checkins c WHERE c.strava_activity_id = sa.id)
) w
JOIN profiles p ON p.id = w.member_id
LEFT JOIN strava_activities a ON a.id = w.activity_id
WHERE p.family_id = $family AND w.day BETWEEN $from AND $to;
```

- A workout is a check-in. `LEFT JOIN` keeps hand check-ins: their activity columns are NULL, so the card shows the goal and the note.
- `UNION ALL` adds Strava activities that never became a check-in (a second run that day).
- One query feeds the Pulse's hover cards, the Today tile arrows, the 26-week grid, and "Today's workout". Nothing is stored for "today": it reads today's rows.
- The family shares workout details with each other (past Strava's API terms, a family decision). The fence is `p.family_id`: another family gets no rows. The start point is never selected. The route leaves the server as a small sketch, or, for the one day the workout card is showing, as a line for the map with everything within 200 metres of its start and finish cut off.

File: `lib/workouts.ts`.

## 10. Volume and Journey

**Volume buckets**

```sql
WITH buckets AS (
  SELECT k AS bucket_no,
         ((today + 1) - k * step)::date           AS first_day,
         ((today + 1) - (k - 1) * step)::date - 1 AS last_day
  FROM generate_series(1, $buckets) AS k
)
SELECT p.full_name, s.sport, b.bucket_no, COALESCE(SUM(a.distance_m), 0) AS meters
FROM profiles p
JOIN strava_connections sc ON sc.profile_id = p.id
CROSS JOIN (VALUES ('Run'), ('Ride'), ('Swim'), ('Walk'), ('Pickleball')) AS s(sport)
CROSS JOIN buckets b
LEFT JOIN strava_activities a ON a.profile_id = p.id AND a.activity_date BETWEEN b.first_day AND b.last_day
GROUP BY ...;
```

- `CROSS JOIN` gives every person every sport and every period, so a rest week shows as zero, not a missing column.
- One query serves days, weeks, and months: only `step` changes.

**Journey progress and pace**

```sql
-- miles toward each journey: every connected person, since that journey's start date
SELECT j.id, p.full_name, COALESCE(SUM(a.distance_m), 0) AS meters
FROM family_journeys j CROSS JOIN profiles p
JOIN strava_connections sc ON sc.profile_id = p.id
LEFT JOIN strava_activities a ON a.profile_id = p.id AND a.activity_date >= j.start_date
GROUP BY j.id, p.id, p.full_name;

-- pace: each person's own daily average over the last year, added together
WITH per_person AS (
  SELECT a.profile_id,
         GREATEST(today - MIN(a.activity_date) + 1, 30) AS days,   -- their own history length
         SUM(a.distance_m) AS meters
  FROM strava_activities a JOIN profiles p ON p.id = a.profile_id
  WHERE p.family_id = $family AND a.activity_date > today - 365
  GROUP BY a.profile_id
)
SELECT SUM(meters / days) AS meters_per_day FROM per_person;
```

- Progress is a `SUM`, never a stored number.
- "Days left" is the distance left divided by that pace.
- The pace divides each person by their own history, not the family by the longest one. Someone with three months of Strava is averaged over three months. The 30-day floor keeps one big day from a new connection from spiking it.

File: `lib/queries.ts` (`getVolume`, `getJourneys`, `getFamilyPace`).

## 11. Time zones

```sql
(now() AT TIME ZONE p.timezone)::date AS today
```

- "Today" is each person's own date, not the server's. The Pulse uses the same idea to place each check-in at the clock time it happened.

## If the professor asks

| Question | Answer |
| --- | --- |
| Why is the target not stored? | It can be calculated from the goal, so storing it would be a second copy that can go stale. |
| Why `LEFT JOIN` on check-ins? | A regular `JOIN` drops goals with no check-ins, which would make skipping a goal improve your rate. |
| Why a CTE for the leaderboard? | Counting and summing in one step multiplies the target by the number of check-ins. |
| How do you stop double counting? | Constraints: `UNIQUE (goal_id, checkin_date)`, `UNIQUE strava_activity_id`, and composite primary keys on the linking tables. |
| How is data kept private? | Auth says who you are. Every query filters on your `family_id`. Ids never come from the URL without that check. The public table API is switched off (`sql/03`). |
| Is it safe from SQL injection? | Every value is passed as a parameter, never pasted into the SQL text. |
| What would you do next? | Store measurements (weight, blood pressure) as numbers, and encrypt the Strava tokens. |
