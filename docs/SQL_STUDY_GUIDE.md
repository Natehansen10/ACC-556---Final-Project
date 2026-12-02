# SQL study guide for the presentation

> **Read this first.** This guide was written on Nov 30, 2026, before the app grew. It is still
> right about the ideas (section 2), the target view, Leaderboard, Today, Goals, Trends, and Volume.
> It does **not** cover what was added after: cheers, Pulse, person pages, the family Journey,
> the monthly page, the Strava deep dive, or the demo family. The database is now 11 tables and
> 2 views, not the smaller set in section 1.
> For the current, complete picture use `docs/SQL_BREAKDOWN.md` and the runnable queries in
> `sql/18_app_queries.sql`. Use this guide for the concept review and the drill table.

How to use this: read section 1 once, then drill section 2 (the ideas) until you can say each one out loud without looking. Sections 3 to 8 go screen by screen. If the professor points at a screen, find its section and use the "Say this" line.

Every query lives in one of four files:

| File | What is in it |
| --- | --- |
| `lib/queries.ts` | Every read for Today, Goals, Leaderboard, Volume |
| `lib/reports.ts` | The four Trends reports, one query each |
| `app/actions.ts` | Every write (check in, goals, award the prize) |
| `sql/01_schema.sql`, `sql/08_pause.sql` | The tables and the one view |

---

## 1. The database in one minute

The core tables, as of Nov 30 (the app now has 11 tables and 2 views; see `docs/SQL_BREAKDOWN.md` for the full list). Say them in this order, because each one hangs off the one before it.

| Table | One row is | Points to |
| --- | --- | --- |
| `families` | a family | |
| `profiles` | a person | `families` (their family) |
| `goals` | a goal a person set | `profiles` (its owner) |
| `checkins` | one goal done on one day | `goals` |
| `goal_pauses` | one pause of a goal | `goals` |
| `monthly_prizes` | a prize awarded for one family and month | `families` |
| `monthly_prize_winners` | one winner of one prize | `monthly_prizes`, `profiles` |
| `strava_connections`, `strava_activities` | a person's Strava link, and one row per activity | `profiles` |

- **The chain to remember:** family -> person -> goal -> check-in. Almost every query walks that chain with JOINs.
- **No `user_id` on `checkins`.** The owner is found through the goal. Storing it twice would be a transitive dependency (check-in -> goal -> owner), which breaks third normal form.
- **`UNIQUE (goal_id, checkin_date)`** on `checkins`: one check-in per goal per day. The database enforces it, not the app.
- **Targets are never stored.** The view `v_goal_monthly_targets` calculates them when asked.

**Say this:** "It's in third normal form. Every fact is stored once. A check-in only knows its goal, and the goal knows its owner."

---

## 2. The nine ideas that explain every query

If you know these nine, you can explain any line in the app.

### 2.1 JOIN vs LEFT JOIN
- **JOIN** keeps only rows that match on both sides.
- **LEFT JOIN** keeps every row from the left side, and fills the right side with NULL when nothing matches.
- **Where it matters here:** goals LEFT JOIN check-ins. A goal with zero check-ins must stay in the result as 0. With a plain JOIN it would disappear, and skipping a goal would make your rate look better.

### 2.2 GROUP BY and aggregates
- `GROUP BY` folds many rows into one row per group. `COUNT`, `SUM`, `MAX`, `MIN` say what to do with the rows in each group.
- `COUNT(c.id)` counts only rows where `c.id` is not NULL. That is why a goal with no check-ins counts as 0 after a LEFT JOIN, not 1.
- `COUNT(*)` counts rows, NULL or not.

### 2.3 CTE (`WITH name AS (...)`)
- A named step. The query below it can use that name like a table.
- **Why we use them:** to do things in two steps. Step 1 counts check-ins per goal. Step 2 adds goals up per person. In one step, the target would repeat on every check-in row and get added up many times.

### 2.4 Window functions (`... OVER (...)`)
- A window function looks at other rows without folding them together. Every row stays.
- `RANK() OVER (PARTITION BY month ORDER BY pct DESC)`: number the people 1, 2, 3 inside each month. Ties get the same number.
- `LAG(x) OVER (PARTITION BY person ORDER BY month)`: the same person's value from the row before. Used for "change vs last month".
- `ROW_NUMBER() OVER (PARTITION BY goal ORDER BY date)`: 1, 2, 3 with no ties. Used for streaks.
- `SUM(COUNT(*)) OVER ()`: the grand total across all rows. Used for "share of all check-ins".

### 2.5 `generate_series`
- Makes rows out of nothing: a list of numbers or dates.
- **Where:** the 7 days on Today, the months a goal ran (in the view), the last 6 weeks (Weekly report), the time buckets on Volume.
- **Why:** so a day or week with nothing in it still shows up, as a 0.

### 2.6 NULL helpers
- `COALESCE(x, 0)`: use x, or 0 if x is NULL.
- `NULLIF(x, 0)`: turn 0 into NULL. Used under a division so "divide by zero" becomes NULL, not an error.

### 2.7 EXISTS / NOT EXISTS
- "Is there at least one row like this?" It returns true or false and stops at the first match.
- **Where:** "is this goal paused right now?" and "was this goal paused on this day?".

### 2.8 Views
- A saved query with a name. It stores no data. `v_goal_monthly_targets` runs its SELECT every time it is read, so targets are always current.

### 2.9 Safety: parameters, constraints, transactions
- **Parameters** (`${familyId}`, `$1`): values are sent separately from the SQL text, so a value can never change the query. That prevents SQL injection.
- **Constraints** (`UNIQUE`, `CHECK`, foreign keys): rules the database enforces even if the app has a bug.
- **Transaction** (`BEGIN ... COMMIT`, `sql.begin`): several statements that all succeed or all undo. Awarding the prize uses one, so a prize is never saved without its winners.
- **`ON CONFLICT DO NOTHING`**: if the row already exists, skip it quietly. Used so a Strava activity is never imported twice.

---

## 3. The view: where targets come from

`v_goal_monthly_targets` (in `sql/08_pause.sql`). One row per goal per month the goal was running.

**The rule:** target = times per week x (days in the month - paused days) / 7, rounded, and at least 1.

How it works, line by line:
- `generate_series(first month of the goal, last month of the goal, '1 month')` lists every month the goal touched. If the goal has not ended, the last month is the current one.
- `days_in_month`: the last day of that month, as a number (30, 31, 28).
- `paused_days`: for each pause that overlaps the month, the days of overlap, added up. `LEAST` and `GREATEST` clip the pause to the month's edges.
- `WHERE paused_days < days_in_month`: a goal paused for the whole month gets no row, so it has no target that month.

**Example:** walk 5x per week in November. 5 x 30 / 7 = 21.4, rounds to 21.

**Say this:** "Targets aren't stored. The view calculates them from the goal: times per week, times the days in the month, over seven."

**If asked "why a view and not a table?":** "A table would need code to fill it every month, and it could go stale. The view is always right because it's calculated from the goal itself."

**If asked "how can someone be over 100%?":** "The target is a goal, not a cap. There's one check-in allowed per day, so a 6-a-week goal has a target of 26 in November but up to 30 possible days."

---

## 4. Leaderboard

### 4.1 `memberProgress` (the building block)
Used by the Leaderboard and by the prize award, so the number you see is the number that decides the prize.

Two steps:
1. **Inner query (per goal):** from the view, take this month's target for each goal. LEFT JOIN the check-ins that fall inside the month. `COUNT(c.id)` = check-ins for that goal.
2. **Outer query (per person):** `profiles` LEFT JOIN that result, `SUM` the check-ins and targets per person.

- `c.checkin_date >= t.month AND c.checkin_date < t.month + 1 month`: inside the month. The first day counts, the first day of the next month does not.
- `profiles LEFT JOIN`: a person with no goals still appears, with a target of 0.
- `WHERE p.family_id = ...`: only this family.

### 4.2 `getLeaderboard`
Wraps `memberProgress` in a CTE and adds three columns:
- `pct` = 100 x check-ins / target. `NULLIF(target, 0)` avoids dividing by zero.
- `place` = `RANK() OVER (ORDER BY check-ins / target DESC)`. Tied people share a place.
- `won` = `EXISTS (...)`: is there a winner row for this person, this family, this month?

### 4.3 `getGoalBreakdown`
The per-goal lines under each person. Same joins as step 1 above, one row per goal.

### 4.4 `getMonths` and `getPrizeStatus`
- `getMonths`: `SELECT DISTINCT month` from the view for this family. These are the month buttons.
- `getPrizeStatus`: when the prize was awarded (NULL if not yet), and whether the month is over (`month + 1 month <= today`).

### 4.5 Awarding the prize (`awardPrize` in `app/actions.ts`)
One transaction, three statements:
1. Check the month is over.
2. `INSERT INTO monthly_prizes ... ON CONFLICT DO NOTHING RETURNING id`. If nothing comes back, the prize was already awarded.
3. `INSERT INTO monthly_prize_winners` everyone from `memberProgress` whose rate is above 90%.

**The rule:** everyone above 90% wins. Exactly 90% does not. It can be several people or no one.

**Say this:** "The leaderboard and the prize use the same query, so what you see is what decides the prize. Awarding runs in one transaction: the prize row and the winner rows are saved together or not at all."

**If asked "why two tables for prizes?":** "`awarded_at` depends on the family and month, not on the winner. Splitting them keeps it in third normal form and lets a month have several winners: one row each."

---

## 5. Today

### `getTodayBoard`
One row per goal per day for the last 7 days, for the whole family.

- `CROSS JOIN generate_series(today - 6, today, '1 day')`: every goal gets 7 rows, one per day. CROSS JOIN means "every combination".
- `LEFT JOIN checkins ON goal and that day`: `done` is true if a check-in exists for that goal on that day.
- `counts`: was the goal running that day? It must be on or after its start date, on or before its end date, and not inside a pause (`NOT EXISTS` a pause covering that day).
- The second `NOT EXISTS`: a goal that is paused right now is left off the board.

The page then draws each row as a dot: done, missed, today not yet, or blank if the goal was not running.

**Say this:** "generate_series makes the seven days, so a day with no check-in still has a row. The LEFT JOIN tells me if it was done."

### Checking in (`logCheckin`, `undoCheckin`)
- Check-in = one `INSERT INTO checkins`. Undo = one `DELETE`.
- Before inserting, `checkDay` reads the goal and confirms it is yours, it is running, and the date is today or yesterday.
- If you tap twice, the `UNIQUE (goal_id, checkin_date)` constraint rejects the second insert. The app catches that error and says "Already checked in".

**If asked "what stops me checking in for someone else?":** "The goal id is checked in SQL against the logged-in person: `WHERE g.id = ... AND g.user_id = me`. Who you are comes from the login, never from the page."

---

## 6. Goals

### `getFamilyGoals`
One row per goal, with this month's progress.

- `LEFT JOIN v_goal_monthly_targets ON goal AND month`: this month's target, or NULL if the goal has none this month.
- Two small subqueries in the SELECT list count check-ins: this month, and all time.
- A third subquery finds the open pause, if any (`resumed_on IS NULL`).
- `ORDER BY`: running goals first, then paused, then ended.

### Writes
- **Add a goal:** `INSERT INTO goals` with `start_date` = the 1st of this month.
- **Pause:** `INSERT INTO goal_pauses ... SELECT ... WHERE` the goal is yours, not ended, and `NOT EXISTS` an open pause. The checks are inside the INSERT, so it is one safe statement.
- **Resume:** `UPDATE goal_pauses SET resumed_on = today`.
- **End:** `UPDATE goals SET end_date = today`. History is kept.
- **Delete:** `DELETE FROM goals`. `ON DELETE CASCADE` removes its check-ins and pauses.

**If asked "why can't I edit times per week?":** "Then past months would change after the fact. To change it you end the goal and start a new one, so the old goal keeps its own history."

---

## 7. Trends (four reports, `lib/reports.ts`)

All four take the same parameters: `$1` family, `$2` person or NULL for everyone, `$3` today.
`($2 IS NULL OR p.id = $2)` is how one query serves both "everyone" and "one person".

### 7.1 Monthly: "Month over month"
Three steps:
1. `goal_month`: check-ins and target per goal per month (same pattern as the Leaderboard, for every month).
2. `member_month`: add up per person per month, and calculate `completion_pct`.
3. Final SELECT adds two window functions:
   - `RANK() OVER (PARTITION BY month ORDER BY completion_pct DESC)`: place within each month.
   - `completion_pct - LAG(completion_pct) OVER (PARTITION BY user_id ORDER BY month)`: change from that person's previous month.

**Say this:** "PARTITION BY month restarts the ranking each month. LAG reaches back one row for the same person, so I can subtract last month from this month."

### 7.2 Weekly
1. `this_week`: today minus its day-of-week number = this week's Sunday. (`EXTRACT(DOW)` is 0 on Sunday.)
2. `weeks`: `generate_series` makes the last 6 Sundays.
3. `member_week`: `weeks CROSS JOIN profiles` gives every person every week. LEFT JOIN check-ins inside that week and count them. A subquery adds up `frequency_per_week` for the goals that were running that week (and not paused the whole week). That sum is the weekly goal.

**Say this:** "CROSS JOIN gives every person a row for every week, even a week with nothing. Then I count that week's check-ins against the sum of their weekly frequencies."

### 7.3 Streaks (the cleverest one)
The trick is called "gaps and islands".

1. `days`: for each goal, number its check-ins 1, 2, 3 by date (`ROW_NUMBER`). Then subtract that number from the date.
   - Days in a row give the **same** answer. Nov 10, 11, 12 minus 1, 2, 3 = Nov 9, Nov 9, Nov 9.
   - A gap changes the answer. Nov 14 minus 4 = Nov 10.
   - So that answer (`streak_label`) is the same for every day in one streak.
2. `streaks`: `GROUP BY goal_id, streak_label`. Each group is one streak. `COUNT(*)` is its length, `MAX(checkin_date)` its last day.
3. Final SELECT, per goal:
   - `longest_streak` = `MAX(days)`.
   - `current_streak` = `MAX(days) FILTER (WHERE last_day >= today - 1)`: only a streak that reached today or yesterday counts as current.

**Say this:** "If I number the check-ins and subtract that number from the date, every day in an unbroken run lands on the same value. So I group by that value, and each group is one streak."

Practice this one with the Nov 10, 11, 12, 14 example. It is the one most likely to get a follow-up.

### 7.4 Day of week
- `GROUP BY` the weekday of each check-in. `COUNT(*)` = check-ins that day, `COUNT(DISTINCT g.user_id)` = how many different people.
- `ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1)`: this day's count over the grand total. `SUM(...) OVER ()` with empty brackets means "across all rows".
- `ORDER BY EXTRACT(DOW ...)`: Sunday first, not alphabetical.

---

## 8. Volume (`getVolume` in `lib/queries.ts`)

One row per connected person, per sport, per time bucket.

1. `buckets` CTE: `generate_series(1, N)` makes N buckets counted back from today. Bucket 1 ends today. `step` is the length of one bucket: `'1 day'`, `'7 days'`, or `'1 month'`. Each bucket gets a `first_day` and a `last_day`.
2. `profiles JOIN strava_connections`: only people who connected Strava.
3. `CROSS JOIN` the five sports and `CROSS JOIN buckets`: every person gets every sport and every bucket.
4. `LEFT JOIN strava_activities` on person, sport, and `activity_date BETWEEN first_day AND last_day`.
5. `GROUP BY` person, sport, bucket. `COUNT` the activities, `SUM` the meters and seconds. `COALESCE(..., 0)` turns an empty bucket into 0.

- `a.sport_type LIKE '%' || s.sport`: `'%Run'` matches Run, TrailRun, and VirtualRun. `||` joins two pieces of text.
- `OR (s.sport = 'Walk' AND a.sport_type = 'Hike')`: hikes count as walks.
- Pickleball is measured in time, because it has no real distance.

**Say this:** "It's the same idea as Today, on a bigger scale. generate_series builds the time buckets, CROSS JOIN gives every person every bucket, and the LEFT JOIN fills in what they did. Empty weeks stay as zero."

**If asked about privacy:** "The query only returns totals. No activity names or single distances leave the database for this page."

### Strava import (`lib/strava.ts`)
- New activities: `INSERT INTO strava_activities ... ON CONFLICT (id) DO NOTHING RETURNING id`. The primary key is Strava's own activity id, so re-importing cannot create duplicates.
- Auto check-in: `INSERT INTO checkins ... SELECT DISTINCT ON (goal, date)` from the new activities joined to the person's goals. `DISTINCT ON` keeps one row per goal per day.

---

## 9. Questions to expect

**"Is this real data?"**
"The app and every query are real. For the presentation I loaded demo goals and check-ins from October 1, using `sql/09_demo_backfill.sql`, so there are two months to show. The real family data is backed up and gets restored after. The Volume page is real Strava data."

**"How do you keep one family from seeing another's data?"**
"Every query filters on `family_id`, and the family id comes from the logged-in person's profile, never from the URL. The tables are also locked from the public API key, so only the server can read them."

**"Where could SQL injection happen?"**
"Nowhere, because every value is a parameter. The SQL text is fixed in the code, and values travel separately."

**"What happens if two people award the prize at once?"**
"`UNIQUE (family_id, month)` on `monthly_prizes`. The second insert hits `ON CONFLICT DO NOTHING`, returns no row, and the app says it was already awarded."

**"Why LEFT JOIN there?"**
"So a goal with no check-ins stays in the result as zero. A plain JOIN would drop it."

**"What does that window function do?"**
Name the three parts: the function, `PARTITION BY` (which rows are compared with each other), `ORDER BY` (in what order). "RANK, within each month, ordered by rate, highest first."

**"What would you change?"**
"Blood pressure and weight are typed into notes. I'd give them their own table so they can be charted. And the 90% prize line is a constant in the code; I'd move it to the family's row so each family could set its own."

---

## 10. Ten-minute drill

Cover the right column and answer out loud.

| Prompt | Answer |
| --- | --- |
| Monthly target formula | times per week x (days in month - paused days) / 7, rounded, at least 1 |
| Why LEFT JOIN check-ins | A goal with none stays as 0 |
| Why two steps (CTE) | In one step the target repeats on every check-in row |
| `RANK` vs `ROW_NUMBER` | RANK gives ties the same number; ROW_NUMBER never ties |
| `LAG` | The previous row's value for the same person |
| `NULLIF(target, 0)` | Avoids dividing by zero |
| `generate_series` | Makes the days, weeks, or months so empty ones show as 0 |
| Streak trick | date minus row number is the same for days in a row |
| What stops double check-ins | `UNIQUE (goal_id, checkin_date)` |
| Prize rule | Everyone above 90% |
| Why a transaction for the prize | Prize and winners saved together or not at all |
| How families are kept apart | Every query filters on `family_id` from the login |
