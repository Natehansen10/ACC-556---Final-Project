# Audit prompt

Paste everything in the box into a new Claude Code session opened on this repository.

```text
Audit the Family Health Tracker in this repo. Find what is wrong. Do NOT fix anything, commit,
push, or merge. I only want a report.

Read first: README.md, PRODUCT.md, sql/*.sql in number order, lib/queries.ts, lib/reports.ts,
lib/people.ts, lib/month.ts, lib/deep-dive.ts, lib/strava.ts, app/actions.ts.

You have no access to my live Supabase database. Work on a local copy:
1. Start local Postgres. Create a database, an "auth" schema with auth.users (id uuid primary
   key, email text), and the roles anon and authenticated.
2. Run sql/01, 03, 07, 08, 11, 13, 16 in that order. Add 8 made-up people to one family, then
   run sql/09 and sql/12. Add made-up strava_connections and a year of strava_activities.
3. Sign-in uses Supabase, which you can't reach. Add a temporary local-only bypass so pages
   render as a chosen person. Never commit it. Remove it before you finish.
4. Run the app with npm run dev and drive it with Playwright (Chromium is installed).

Part 1. Database
- Run sql/05_verify.sql and report every check.
- Check every foreign key, UNIQUE, and CHECK constraint does its job by trying to break it:
  two check-ins for one goal on one day, cheering your own check-in, cheering twice, a prize
  winner from another family, a check-in before the goal's start date.
- Confirm deleting a goal removes its check-ins, pauses, and cheers, and nothing else.
- Confirm no query can return another family's rows. Make a second family and try ids from it
  in /people/<id>, /month/<month>, and in every Server Action that takes an id.

Part 2. Calculations. For each number below, write your own SQL from scratch, run it, and
compare it to what the page shows. Report any difference, with both values.
- Monthly target per goal: ROUND(times per week x days not paused / 7), at least 1.
- Completion rate, place (ties share a place), and who is above 90%, per month.
- Prize winners saved by "Award prize" match the leaderboard for that month exactly.
- Streaks: current and longest, per goal.
- The four Trends reports, including "vs last month".
- Whole family days, and each award on the monthly page.
- Volume totals per person, sport, and time bucket. Check the bucket edges for off-by-one days.
- Journey: miles per journey since its start date, the six pictures for each range, the
  family's miles per day over the last year, and every "days left" estimate.
- Person page: records, grid, trophies, cheers, and the Strava deep dive.
- Dates: set a profile's timezone so "today" differs from the database's UTC date, and check
  that Today, the month in progress, and "today or yesterday only" still behave.

Part 3. Buttons. Click every control as an admin and again as a member. For each, say what you
clicked, what should happen, and what did happen in the page AND in the database.
- Today: check in, undo, mark yesterday, add a note, cheer, uncheer, Thanks.
- Goals: add, rename, pause, resume, end, delete, change the Strava setting.
- Leaderboard: switch month, award the prize (admin only, and only after the month ends),
  open the monthly page, play the reveal.
- Trends: all four reports, the person filter, the table.
- Volume: all five ranges, fold a person, Sync everyone (admin only).
- Journey: add a journey from the list and by tapping the map, delete one, all four ranges,
  hover a picture, hover the car or boat, click each picture's surprise.
- Confirm a member cannot do admin actions even by calling the Server Action directly.
- Check 390px, 768px, and 1440px for horizontal scrolling and anything cut off.
- Check keyboard focus reaches every control, and that reduced motion stops the animations.

Part 4. What I should run on the live database. Write one read-only SQL script (SELECT only,
no changes) that I can paste into the Supabase SQL Editor to confirm the live data is sound:
every table's row count, every check from Part 1 that can run read-only, and this month's
leaderboard computed two different ways so I can see they agree.

Report format:
- Start with a one-line verdict: safe to present tomorrow, or not.
- Then a table of findings, worst first: what is wrong, where (file and line), how to see it,
  and how bad (breaks the demo / wrong number / cosmetic).
- Then what you checked that was fine, in one short list.
- Then what you could not check, and why.
- Say plainly which results came from made-up local data. Do not guess about the live site.
```
