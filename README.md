# Family Health Tracker: ACC 556 final project app

A small web app for the Hansen family, on top of the 3NF schema in the **"ACC556 Final Project"**
Supabase project.

**Why it exists:** my dad had a heart transplant, and his recovery runs on daily habits:
weigh-ins, blood pressure, medications, walks. This app lets the whole family take part.
Everyone sets a health goal, checks in each day, and sees everyone's progress.

**Win condition:** see every family member's check-ins against their calculated monthly target,
ranked by completion rate, and award the month's prize to everyone who finished above 90%.

## The screens

| Screen | What it shows | What you do there |
| --- | --- | --- |
| **Today** (`/`) | The family pulse (a heartbeat line with one beat per check-in today, at the time it happened), your goals with a day ring, then a tile per family member: their circle fills as they check in today, a row of dots shows their week (check = done, faint dot = missed), and a heart cheers their latest check-in. Point at (or tap, or tab to) a beat on the pulse to see what that workout was. The arrow on each tile shows that person's workout today in a small card. | Tap one of your goals when it's done (tap again to undo). "Mark yesterday done" and "Add a note" sit under each goal. Tap the heart on a family member's tile to cheer (it bursts); new cheers for you show at the top of your card until you tap Thanks. Tap a tile's arrow to open that person's "Today's workout" card (on a phone, the first tap shows the small card and the second opens the page). |
| **Goals** (`/goals`) | Your goals first, then a card per family member. Each goal is a ring (this month's check-ins out of the target), a row of squares (one per day of the month), and chips for the streak and whether it is on pace. | Add a goal, rename it, pause and resume it, end it, or delete it. |
| **Leaderboard** (`/leaderboard`) | The win condition: everyone ranked by completion rate for a month. Everyone stands on a lit podium: first in the middle on the tallest block, places two to five each a step lower, and sixth place down on one shared step. Under it, "the race": each person's circle runs along a lane to their rate, with the 90% prize line marked. | A family admin awards the prize once the month is over. A link opens that month's page. |
| **Monthly page** (`/month/2026-11`) | One month on one spread: the family's numbers, the winners, everyone's days, the month's awards (longest streak, most cheered, biggest fan, most miles, busiest day), and notes people wrote. | Once the month is over, **Play the reveal** counts the places up from last to first on a full screen, then shows the winners. |
| **Person page** (`/people/<id>`) | One person: **Today's workout** (a heartbeat line that beats at the workout's real average heart rate, then the workout's details; a calm resting line when nothing is logged yet), their last 26 weeks as a grid of days (point at, tap, or tab to a day to see what the workout was), this month's goals, records, trophies (prizes won), cheers received, and the Strava deep dive. The same details show on your own page and on everyone else's. | Tap any name on Today, Goals, or the Leaderboard. Your own is the circle with your initial in the header. |
| **Trends** (`/trends`) | Four reports, each with a one-sentence headline, a picture (hover, tap, or tab to any mark for its numbers), and the table of rows behind it: monthly (a line per person, with the prize line), weekly (a bubble per person per week), streaks (a chain of links per goal), and day of week (seven columns, the best day picked out). | Pick a report and a person (or everyone). |
| **Volume** (`/volume`) | Run, ride, swim, and walk (hikes included) distance, plus pickleball time, over the last week, month, 3 months, 6 months, or year, added up from Strava and drawn as a column chart per sport (one column per day, week, or month). Only people who connected Strava appear. On top: **Together** (the family's combined miles, time, and feet climbed, with each person's share). | "Import my past year" pulls your older Strava activities. This page shows totals; each workout is on Today and on the person's page. People who have not connected Strava are not listed. |
| **Journey** (`/journey`) | The places the family is travelling to together, each on its own map (several at once; every mile counts toward all of them), with the family's marker as a car on land and a boat over the ocean. Below: six animated pictures of the family's Strava distance (a bear climbing Everest, a runner lapping a track, a cougar walking Provo to Salt Lake City, an airplane circling the world, a boat crossing the Atlantic, a rocket to the Moon), for the last month, 3 months, 6 months, or all time. Point at (or tap) a picture to see how long the next arrival takes at the family's pace, and point at the car or boat on a map to see how long that journey has left. | A family admin adds a journey: pick a destination from the list (or search, or tap the map), and the miles are filled in. Each journey can be deleted. |

Plus **Sign in** (`/login`). There is no public sign-up: the admin creates accounts.

## What's in here

| Path | What it is |
| --- | --- |
| `sql/01_schema.sql` | **Run once.** 6 tables + 1 view (3NF), and the one real family. Drops everything first. |
| `sql/02_remove_demo_data.sql` | One-time cleanup: removes the fictional demo families and logins from earlier versions. Never touches real data. |
| `sql/03_lock_down_api.sql` | Turns off Supabase's public table API. Run after `01`. |
| `sql/04_add_member.sql` | Adds family members (after you create their logins) to The Hansen Family, several at once. |
| `sql/05_verify.sql` | Eight integrity checks. |
| `sql/07_strava.sql` | **Run once.** Adds Strava: `strava_connections`, `strava_activities`, and two columns. Deletes nothing. |
| `sql/08_pause.sql` | **Run once.** Adds pausing: the `goal_pauses` table, and paused days come out of the view's target. Deletes nothing. Run it **before** deploying this version: the app reads the new table. |
| `sql/11_level_up.sql` | **Run once.** Adds `cheers`, `family_journeys`, and four columns on `strava_activities` (elevation, start time, heart rate, route). Deletes nothing. Run it **before** deploying this version. |
| `sql/13_journey_map.sql` | **Run once.** Adds the journey's start, end, and road to `family_journeys`, so Volume can draw it on a map. The app works before and after it runs. |
| `sql/14_strava_any.sql` | Optional. Sets every running goal of everyone who connected Strava to "Any activity from Strava", then checks in this month's activities that hadn't counted yet. Has a preview step. |
| `sql/12_demo_cheers.sql` | Optional, for the class demo: made-up cheers on the demo check-ins. Goes away with `10_restore_real_data.sql`. |
| `sql/15_demo_family.sql` | "The Demo Family": 5 fictional people, their goals, check-ins, and cheers for the last two months up to today, for the professor's access. Safe to re-run (it rebuilds itself and never touches The Hansen Family). Part 2 adds the professor's login. |
| `sql/28_demo_visitor.sql` | **Run before deploying `/demo`.** The one-click demo login: gives the fictional Emma in The Demo Family a random password the app keeps server-side, and locks her email and password. Run again after any re-run of `15`. |
| `sql/16_strava_deep_dive.sql` | **Run before deploying the deep dive.** Adds Strava's Relative Effort and start point to `strava_activities`, and the view `v_strava_activity_metrics` (miles, mph, pace, route key per activity) that the Strava deep dive on each person's page reads. Then tap **Sync everyone** on Volume to fill the new columns. |
| `sql/19_accounts.sql` | **Run before deploying sign-up.** Adds `families.invite_code` (the invite link) and an index on `profiles.family_id`. Deletes nothing. |
| `sql/20_profiles.sql` | **Run before deploying profiles.** Adds the bio, prompts, and birthday columns to `profiles`, and `profile_photos` (one small photo per person). Deletes nothing. |
| `sql/21_goal_kinds_and_challenges.sql` | **Run before deploying the pushup challenge.** Adds goal kinds (`habit`, `count`, `distance`), `goal_sets` (each logged set of reps), `checkins.amount`, and `challenges` (family challenges like "100 pushups a day"). Every existing goal becomes a `habit` and works as before. Deletes nothing; safe to re-run. |
| `sql/22_milestones_and_events.sql` | **Run before deploying milestones.** Adds `events` and `event_people` (races and big days, who is in, and each person's finish time), `personal_milestones` ("1,000 miles this year"), and `earned_milestones` (every milestone earned, and whether its celebration has played). Deletes nothing; safe to re-run. |
| `sql/23_prize_and_journey_deadline.sql` | **Run before deploying the prize card.** Adds `monthly_prize_plans` (what each month's prize is, named by an admin) and two optional columns on `family_journeys`: `end_date` (finish by) and `reward`. The prize rule and `monthly_prizes` are unchanged. Deletes nothing; safe to re-run. |
| `sql/24_medallions.sql` | **Run before deploying medallions.** Adds `earned_milestones.earned_on` (the real day a medallion was earned), `strava_best_efforts` (fastest mile and 5K inside each run), and `strava_activities.efforts_checked_at`. Deletes nothing; safe to re-run. |
| `sql/06_showcase_query.sql` | The "SQL I'm proud of", for the video: who is winning the month. A CTE, `LEFT JOIN`, `GROUP BY`, and `RANK()`. Runs as is in the SQL Editor. |
| `proxy.ts` | Runs before every page: refreshes the login cookie, sends signed-out visitors to `/login`. |
| `lib/auth.ts` | Who is logged in → their profile → their family, in one SQL lookup. |
| `lib/queries.ts` | Every read the app makes, as plain SQL. |
| `lib/reports.ts` | The four Trends reports: each is one SQL string, run exactly as written. |
| `lib/people.ts`, `lib/month.ts` | The reads for a person's page and for the monthly page. |
| `lib/workouts.ts` | What each workout was: one query that joins check-ins to their Strava activity, for the whole family today (Today page) or one person's 26 weeks (person page). Filters on the viewer's `family_id`. |
| `components/workout.tsx`, `components/workout-peek.tsx` | The workout hover cards, the "Today's workout" card with its heartbeat line, and the arrow on each Today tile. |
| `components/route-map.tsx` | The map on "Today's workout" that draws the route from start to finish (runs in the browser). |
| `components/pulse.tsx` | The family pulse: one SVG path drawn on the server from today's check-in times. |
| `components/reveal.tsx` | The prize reveal (full screen, runs in the browser). |
| `components/together.tsx` | The journey card, the Together card, and the route sketch. |
| `components/milestones.tsx` | The six animated pictures on Journey: plain SVG drawn on the server, moved by SVG's own `<animateMotion>`. |
| `components/journey-map.tsx` | The journey map and its picker (Leaflet with OpenStreetMap). The browser calls three free public services: OpenStreetMap tiles, Nominatim place search, and the OSRM demo router for road miles (straight-line distance if it doesn't answer). |
| `components/trend-charts.tsx` | The four Trends pictures and their headlines, drawn on the server from each report's rows. No chart library. |
| `components/charts.tsx` | The Volume column charts and the shared tooltip (`Tip`). It also still holds the earlier Trends bar charts, which the page no longer uses. |
| `components/race.tsx`, `components/podium.tsx` | The Leaderboard's race and podium. |
| `components/egg.tsx` | The click-for-a-surprise wrapper around each Journey picture. |
| `lib/strava.ts` | Strava: tokens, sync, and the auto check-in SQL. `app/strava/connect` and `app/strava/callback` handle the Strava sign-in. |
| `app/actions.ts` | Every write: sign in/out, check in/undo, add/pause/resume/end/delete a goal, award a prize. |

## How it fits together

**"Auth tells me who you are, SQL decides what you see."**

1. **Login:** Supabase Auth checks the email and password and puts a session in a cookie. That's
   the only thing Supabase's API is used for.
2. **Who you are:** the login's id is also your `profiles.id`. One SQL query turns it into your
   name, role, and `family_id` (`lib/auth.ts`).
3. **What you see:** every query filters on that `family_id`, and every write checks the row is
   yours. Family and member ids never come from the URL or a form, so you can't see or change
   another family's data by editing a link.
4. **The database:** the Next.js server runs plain SQL (`postgres` library) over Supabase's
   transaction pooler, using `DATABASE_URL`. The browser never talks to the tables, and
   `03_lock_down_api.sql` closes the public table API.

Monthly targets are never stored. A goal has a weekly frequency, a `start_date`, and an `end_date`
(empty while it's running). The view `v_goal_monthly_targets` lists every month each goal was
running and calculates `ROUND(frequency × days_in_month / 7)`.

### The rules (small on purpose)

| Rule | Why |
| --- | --- |
| One family per person (`profiles.family_id` is one foreign key). You only ever see your own family. | Privacy, and a simple model. |
| Check-ins are for today or yesterday only, your own goals only. Once a month's prize is awarded, that month is closed: on the 1st, "yesterday" can no longer be changed. | Past months stop changing, so an awarded prize matches the board. |
| One check-in per goal per day (`UNIQUE (goal_id, checkin_date)`). | No double counting. |
| A goal can be renamed any time (check-ins point at its id, not its name). Its times-per-week can't be edited. To change it, end the goal and add a new one. | Old months keep the frequency they had, with no snapshot table. |
| A goal starts on the 1st of the month it's created in and counts the full month, every month it runs. | One formula, easy to check by hand; the start date matches the target. |
| Pausing a goal keeps its check-ins. Paused days come out of the month's target (`goal_pauses` holds each pause's dates). | A break doesn't hurt your rate, and past months never change. |
| Ending a goal is permanent and keeps its history. Deleting removes the goal and its check-ins. | Three clear choices: take a break, stop, or erase. |
| You can cheer someone else's check-in once (`cheers` primary key = check-in + sender), never your own. Undoing a check-in removes its cheers. | A cheer belongs to a check-in, so it can't outlive it. |
| A journey's progress is never stored. It is the sum of connected people's run, ride, walk, and hike distance since that journey's start date. The family can track up to 8 journeys at once, and every mile counts toward all of them. | One source of truth: the activities. |
| "How long is left" = the distance left ÷ the family's pace. The pace is each person's own average miles per day, added together. A person's average covers the last year, or the time since their first Strava activity if that is shorter (never less than 30 days). Everest uses feet climbed per day the same way. | One pace, worked out in one query, so every estimate on the page agrees. Averaging each person over their own history means someone who connected Strava three months ago is not diluted across a year they have no data for. The 30-day floor stops one long ride from a new connection spiking the pace. |
| A journey with a road all the way uses road miles. Otherwise (an ocean, a pole) it uses the shortest line over the globe, and nothing is saved for the route: the line is worked out from the two ends. | A road can't be recomputed without the router; a straight line can. |
| Only a family `admin` can award the prize, once the month is over. Everyone above 90% wins. | One rule everyone can reach, so the board motivates without one person always winning. `RANK()` still gives tied members the same place on the board. |

## One-time setup

### 1. Supabase (project "ACC556 Final Project")

1. **Authentication > Sign In / Providers:** turn **on** "Allow new users to sign up" (people create
   their own accounts and join with an invite link; see Accounts and invites). Keep Email on.
2. **SQL Editor:** run `sql/01_schema.sql`, then `sql/03_lock_down_api.sql`. (`01` wipes everything;
   never run it again once the family is using the app.) If the database still has the old demo
   data, run `sql/02_remove_demo_data.sql` once.
3. **Authentication > Users > Add user > Create new user** for each family member. Enter email +
   password and check **Auto Confirm User**. Give each person their password.
4. **SQL Editor:** put everyone's email and first name in `sql/04_add_member.sql` and run it once.
   You = `admin` (can award the prize); everyone else = `member`. Family emails are never committed
   to this repo; keep the filled-in copy to yourself.

### 2. Vercel

Settings > Environment Variables, for Production and Preview (see `.env.example`):

- `DATABASE_URL`: Supabase > Connect > Transaction pooler, with your database password.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: public by design; they
  only allow sign-in.

Then redeploy.

### 3. Run it on your laptop (Windows PowerShell)

```bash
git clone https://github.com/Natehansen10/ACC-556---Final-Project; cd ACC-556---Final-Project
```

```bash
Copy-Item .env.example .env.local; notepad .env.local
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000 and sign in. Checks before you commit: `npm run typecheck` and `npm run lint`.

## Access for the professor

The rubric asks that the professor can use the app without being logged in as me. They get their
own login, `professor@demo-family.invalid` (password in the write-up, never in this public repo), as
an admin of **The Demo Family** (`sql/15_demo_family.sql`): five fictional people with a year of
made-up Strava activities, check-ins, cheers, journeys, a race, and a workout invite. The professor
has two goals of their own (Run 30 min, 3 times a week; Golf, once a week) with a year of runs and
rounds behind them. Every query
filters on the viewer's `family_id`, so a login in the demo family never sees The Hansen Family's
real data. Loaded on the live database Dec 7, 2026.

1. SQL Editor: run Parts 0 and 1 of `sql/15_demo_family.sql`. Re-running them rebuilds the family
   with fresh dates (and deletes the professor's login).
2. Put a password in Part 2 (never commit it) and run it: it creates the login and the profile.
3. Run Part 3 once: pg_cron calls `demo.fill` every 15 minutes, so the family keeps checking in.
   Stop it with `SELECT cron.unschedule('demo-family-live');`.

The demo family's Strava connections are placeholders that never call Strava (see the file's
header).

## Public demo link

`/demo` (https://acc556finalproject.vercel.app/demo) signs any visitor in as Emma, one of the five
fictional people in The Demo Family, with no password to type. It is read-only: every Server
Action refuses that login (`lib/demo.ts`, checked by `node scripts/check-demo-guard.mjs`), and
`proxy.ts` keeps it off Strava connect, setup, join and password reset. Signing out only signs out
that browser. Set up with `sql/28_demo_visitor.sql`; turn it off with
`DELETE FROM demo_access.visitor;`.

## Phase 4 video

The full script, step by step with what to click and what to say, is in
[`docs/VIDEO_SCRIPT.md`](docs/VIDEO_SCRIPT.md). The SQL it runs live is `sql/06_showcase_query.sql`.
What's left after that is in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Known limits (honest list)

- One family per person. Someone in two families (yours and the in-laws') isn't supported yet.
- Password reset and sign-up confirmation emails only reach family members once Supabase has a
  custom email sender (see Password reset). A signed-in person can change their password at `/reset`.
- Real data starts in November 2026, so there is no earlier history, and the first prize can be
  awarded on Dec 1.
- The demo family's Strava data is made up (sql/15), so its workouts are not real recordings.
- Check-ins record that a habit happened, not a measurement. Weight or blood pressure goes in the
  note for now.
- Prizes are awarded by a button, not automatically on the 1st of the month.
- Trends reports cover the logged-in person's family only, and "change vs last month" needs two
  months of data (from December on).
- No route-level loading skeleton. With Next.js 16.2.10, a root `loading.tsx` made Server
  Action responses hang the form on "Saving…" in production builds (reproduced, then removed).

## Strava

Each person can connect their own Strava account. Activities then check in matching goals
automatically ("Run" goals count Strava runs, "Daily walk" counts walks).

**How it works**

1. **Connect** (Today page, your card): you approve the app on strava.com. Strava sends back a
   one-time code; the server trades it for tokens and saves them in `strava_connections`.
2. **Sync**: when Strava's webhook says something changed (seconds after an upload), when you
   open Today (at most every 10 minutes), when you tap **Sync now**, or in the nightly safety sync
   (3 AM Utah time, for anyone not synced in 6 hours), the server asks
   Strava for this month's activities and inserts the new ones into `strava_activities`
   (`ON CONFLICT (id) DO NOTHING` on Strava's own activity id, so nothing imports twice).
3. **Auto check-in**: each new activity whose type matches a goal's "Counts from Strava" setting
   becomes that day's check-in, with `checkins.strava_activity_id` pointing at the activity.

**Rules**

| Rule | Why |
| --- | --- |
| Everyone in the family sees everyone else's workout details: the activity's name, sport, distance, moving time, pace or speed, feet climbed, average heart rate, Relative Effort, start time, and the route. They show on the Pulse, on each Today tile's arrow, and on each person's page (Today's workout, the 26-week grid, the deep dive). Volume shows run, ride, swim, and walk totals. | The family agreed to share workouts with each other. **This goes past Strava's API terms**, which say a person's Strava data may only be shown to that person. It is a family decision, for people who connected Strava themselves. If the app were ever opened beyond the family, these details and Volume would have to become private to their owner again. |
| Sharing stops at the family. Every query that reads a workout joins `profiles` and filters on the viewer's `family_id`, which comes from their login, never from the URL. | Another family sees nothing: not a name, not a total. |
| A route is drawn on a real map in the workout card on that person's page, for the family only. The card shows today, or a past day picked from the 26-week grid, and only that one day's route is sent. The whole route is drawn, start to finish, with a dark dot at the start. Everywhere else a route is only ever a small sketch with no map. | The family wanted to see where a workout went, the way Strava shows it, and decided the start and finish are fine to show: only the family can open these pages. This means a route, including where it began and ended (often someone's home), reaches the browser of a signed-in family member, and OpenStreetMap is asked for the map pictures of that area (it is not told who or why). If the app were ever opened beyond the family, the ends of each route would need to be hidden first. |
| A family admin sees "Sync everyone" on Volume. It runs the sync and the past-year import for every connected person, using the tokens each person stored when they connected. | So Volume is complete without every person opening the app. It does only what each person's own buttons do. |
| "Import my past year" (Volume) saves activities from before this month. It never creates check-ins, and linking a goal to Strava only counts this month's activities. | Past months on the Leaderboard must not change after the fact. |
| `Run` also matches TrailRun and VirtualRun; `Ride` matches VirtualRide, GravelRide, and so on (`sport_type LIKE '%' \|\| goal type`). | Strava has many variants of the same sport. |
| One activity checks in one goal, once (`UNIQUE strava_activity_id`). One check-in per goal per day still holds. | No double counting. |
| Strava can fill in any day this month, not just today or yesterday. | An activity is proof, so a missed day can count. |
| Linking a goal to Strava checks it in for this month's already-imported activities right away. After that, only newly imported activities create check-ins, so undoing one sticks. | Linking works immediately, and you stay in control. |
| Minutes and distance stay in `strava_activities`; they are not copied into `checkins`. | 3NF: they depend on the activity, not the check-in. |

**Setup**

0. Each person's route sketch, elevation, heart rate, and start time are shared with the family (see the rules above). After running `sql/11_level_up.sql`, tap **Sync everyone** on Volume once so older activities get those details.
1. Supabase SQL Editor: run `sql/07_strava.sql` once. Do this **before** deploying this version:
   the app reads the new columns.
2. strava.com/settings/api: create an API application.
   - Website: `https://acc556finalproject.vercel.app`
   - Authorization Callback Domain: `acc556finalproject.vercel.app` (use `localhost` when testing locally)
3. Vercel > Settings > Environment Variables: add `STRAVA_CLIENT_ID` (Config) and
   `STRAVA_CLIENT_SECRET` (Secret) for Production, then redeploy. Without them, Strava stays hidden.
4. Check the app's athlete limit on strava.com/settings/api. This app allows 10 athletes, enough
   for the whole family (8). Brand-new Strava apps can start at 1 ("Single Player Mode") until
   Strava raises the limit.

**Known limits**

- At most 10 people can connect (the Strava app's athlete limit).
- Tokens are stored in the database as plain text. The tables are closed to the public API, and only
  the server reads them, but a production app would encrypt them.
- Strava's brand guidelines ask for their official "Connect with Strava" button and a "Powered by
  Strava" mark; this version uses a plain orange button.

## Strava webhooks and the nightly sync

Strava calls `/api/strava/webhook` whenever a connected person uploads, edits, or deletes an
activity, or removes the app on strava.com. The app answers at once and then runs that person's
normal sync, so the workout and its check-in show up without anyone opening the app. A deleted
activity is deleted here too (its check-in stays). Removing the app on strava.com forgets the
person's tokens and activities, the same as **Disconnect**.

Strava does not sign its events, so an event is only a hint: the sync always reads the facts from
Strava with the person's own token, and events from any other subscription are ignored.

`vercel.json` also runs `/api/cron/strava` once a night (10:00 UTC, 3 AM in Utah). It syncs anyone
not synced in the last 6 hours, in case a webhook was missed.

**Setup (once)**

1. Make two random strings (for example `openssl rand -hex 16`, twice). In Vercel > Settings >
   Environment Variables add `STRAVA_WEBHOOK_VERIFY_TOKEN` (the first) and `CRON_SECRET` (the
   second). Deploy.
2. On your laptop, with the same values as Vercel:
   `STRAVA_CLIENT_ID=... STRAVA_CLIENT_SECRET=... STRAVA_WEBHOOK_VERIFY_TOKEN=... node scripts/strava-webhook.mjs create https://<your-app>.vercel.app`
   Strava checks the address right away; a `201` with an `id` means it worked.
3. Add `STRAVA_WEBHOOK_SUBSCRIPTION_ID` (that id) in Vercel and redeploy.
4. Check: upload or edit a Strava activity, then look for `Strava webhook activity ...` in Vercel's
   logs. `node scripts/strava-webhook.mjs view` shows the subscription; `delete <id>` removes it.


## Accounts and invites

Anyone can create an account (**Create an account** on the sign-in card). A new account belongs to
no family until setup (`/setup`): **Start a family** (they become its first admin) or **Join a
family** with an invite code. Until then they see nothing.

The **Family** page (`/family`, the **Invite** link on Today) has the family's invite link,
`/join/<code>`. Anyone with the link can join, so an admin can **Make a new link** at any time (the
old one stops working). The link opens a page naming the family, then sign-up or sign-in, then setup
with the family already filled in. On the same page admins can make others admins, remove someone,
and rename the family. Anyone can leave. Removing or leaving only unlinks the person: their login,
goals, and check-ins stay with them, and they can join again with a link. A family always keeps at
least one admin.

| Rule | Why |
| --- | --- |
| One family per person (`profiles.family_id`). Setup refuses if you already have one. | Every query scopes to the viewer's one family. Two families per person would touch all of them. |
| Invite codes: 8 characters from 31 letters and digits with no look-alikes (0/O, 1/I/L). | Easy to read out loud; about 850 billion codes, so guessing one doesn't work. |
| Before joining, an invite page shows only the family name, size, and up to four first names. | Enough to know it's the right family, nothing more. |
| The time zone comes from the person's phone at setup. | "Today" is right for family in other time zones. |

**Setup (once)**

1. Run `sql/19_accounts.sql` in the Supabase SQL Editor.
2. Supabase > Authentication > Sign In / Providers: turn on **Allow new users to sign up**.
3. Same page, Email: **Confirm email**. Until Supabase has a custom email sender (see Password
   reset), turn it **off**, or new family members never get the confirmation email. With it off,
   someone could sign up with an email they don't own, but they still see nothing until they have an
   invite link. Turn it back on once custom SMTP is set up.
4. In URL Configuration, keep `https://<your-app>.vercel.app/auth/confirm` in Redirect URLs (the
   confirmation link uses it too).


## Profiles

Everyone has a profile page (`/profile`, **Edit profile** on your own page): a photo, your name, a
160-character bio, three short prompts (training for, favorite workout, fun fact), and an optional
birthday (month and day only). The family sees them at the top of your page. The photo replaces
your initial everywhere a circle with your name shows (Today, Goals, the race, Family, the header).

The photo is cropped in the browser (drag to move, slide to zoom) and saved as a 512 x 512 JPEG of
about 40 to 80 KB in `profile_photos`. It is served by `/api/photo/<id>`, which, like every page,
only answers people in the same family. Each new photo gets a new address (`?v=<time>`), so phones
can keep it cached. Run `sql/20_profiles.sql` before deploying.

## Big families on Today

Up to 8 other people, Today shows a full tile for each. From 9, the Family section becomes a
grid of faces (newest check-in first, then people still to go, then people with no goals today).
The ring around each face fills as they check in; a check badge means done for the day. Filter
chips switch between All, Checked in, and Not yet. Tap a face and their full tile (goals, week,
cheer, workout) slides up in a sheet. **Pin** up to 6 people to keep their full tile above the
grid. Pins are saved in a cookie on that phone or laptop, not in the database, so there is no SQL
to run and each device keeps its own.

On a busy day (more than 24 check-ins), beats on the Family pulse that land within about 35
minutes of each other share one taller spike, and its card lists who checked in.

## Add to Home Screen

On an iPhone or iPad, Today shows a small "Put it on your home screen" card until the app is
opened from the home screen. **Show me** opens a three-step guide (Share, Add to Home Screen,
Add). On Android and desktop Chrome the card appears only when the browser offers to install,
and its **Install** button opens that prompt. **Not now** hides the card on that device for 14 days.

## Password reset

**Forgot your password?** on the sign-in card opens `/forgot`. Supabase emails a link; the link
opens `/auth/confirm`, which signs the person in for that one purpose and sends them to `/reset`
to pick a new password (at least 8 characters, typed twice). The answer on `/forgot` is the same
whether or not the email has an account.

**Setup (once, in Supabase)**

1. Authentication > URL Configuration: set **Site URL** to the production address, and add
   `https://<your-app>.vercel.app/auth/confirm` (and `http://localhost:3000/auth/confirm` for local
   testing) to **Redirect URLs**.
2. **Custom SMTP (required for the family).** Supabase's built-in sender only delivers to members of
   the Supabase project's team, at about 2 emails an hour
   ([Supabase docs](https://supabase.com/docs/guides/auth/auth-smtp)). So until this step only your
   own email gets reset links. Set up a sender (Resend's free plan works: verify a domain you own,
   then follow [Resend's Supabase guide](https://resend.com/docs/send-with-supabase-smtp)) and enter
   it under Authentication > Emails > SMTP Settings.
3. **Recommended:** in Authentication > Emails > Reset Password, change the link to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset`.
   With Supabase's default template the link only works in the same browser that asked for it;
   this one works anywhere, including when the email is opened on a phone and the app lives on the
   home screen. (`/auth/confirm` handles both kinds of link.)
