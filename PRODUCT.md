# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **The Hansen family** (about 8 people, all ages, mostly on phones). Each person has one or more daily health habits. They open the app once or twice a day to check in and to see how everyone else is doing.
- **Dad**, recovering from a heart transplant. His recovery runs on daily habits: meds on time, weigh-ins, blood pressure, walks. The family takes part so he isn't doing it alone. He is the reason the app exists, so the app must work for someone who is not technical and may be tired.
- **The ACC 556 professor and class.** Nate presents the app live in 5 minutes (Nov 30, Dec 2, Dec 7). The professor may point at any screen or query and ask Nate to explain it. Trends and Leaderboard are shown most after Today.

## Product Purpose

Everyone in the family sets a goal, checks in each day, and sees everyone's progress on one family board. Success means people check in daily without being reminded, and Dad feels supported. It is also a database class final project: every number comes from plain SQL the student can explain, though the app itself no longer shows the queries.

## Positioning

A private board for one family, built around one person's recovery. Not a fitness app, not social media: no strangers, no feeds, no streak-shaming.

## Operating Context

- Daily ritual: open on a phone, tap today's circle for each habit, optionally add a note (e.g. "BP 128/82"), glance at the family.
- Check-ins are allowed for today or yesterday only, own goals only.
- Strava can check in matching goals automatically. The family agreed to share workouts with each other: everyone in the family sees each workout's details (name, sport, distance, time, heart rate, and today's route on a map with its start and finish left off) and, on Volume, each connected person's totals. Another family sees nothing. Strava's API terms are stricter than this; it is a family decision (see README).
- Monthly prize: the family is ranked by completion rate; a family admin awards the prize after the month ends. Everyone who finished above 90% wins.
- Live classroom demo on a projector or laptop, plus phones in the family.

## Capabilities and Constraints

- Screens: Sign in, Today (with the family pulse and cheers), Goals, Leaderboard, Trends, Volume, Journey (maps and distance pictures), a page per person, a page per month (with the prize reveal), Setup (signed in but not yet added to the family).
- No sign-up. Accounts are created by the admin (Nate).
- Goal frequency can't be edited; end the goal and add a new one. A goal can be paused and resumed (check-ins kept), ended (history kept), or deleted (check-ins removed).
- Stack: Next.js 16 App Router, React Server Components, Server Actions, Tailwind v4, raw SQL via `postgres`. No chart library, component kit, or animation library: charts are plain HTML/CSS on purpose so they are explainable.
- As of Nov 30, 2026 the presentation is about the finished app, not explaining each query, so new features may add tables, queries, SVG charts, and browser-side motion. Auth and the family-scoping rule (every query filters on the logged-in person's family) do not change.
- Trends keeps the "Show as table" view. SQL and "how this is calculated" notes are not shown in the app.

## Brand Commitments

- Name in the header is the family's name ("The Hansen Family"). Product name: Family Health Tracker.
- Voice: plain, warm, short. Encouraging without hype. No guilt for missed days.

## Evidence on Hand

- Real family data starts November 2026. No earlier history, no testimonials, no metrics to cite. Do not invent any in the app's copy.
- For the class presentations, `sql/09_demo_backfill.sql` replaces the family's goals and check-ins with made-up demo data from Oct 1, 2026 (one goal per person per month). The real rows are kept in backup tables; `sql/10_restore_real_data.sql` puts them back. While the demo data is loaded, the numbers on screen are not real.

## Product Principles

1. **Obvious on first sight.** Someone who has never seen a screen knows what to do without being told.
2. **Checking in is the main event.** It should take one tap and feel good.
3. **Together, not competitive.** The leaderboard motivates; it never shames.
4. **Every number is explainable.** The rows behind a chart are one tap away.
5. **Simple over clever.** Fewer controls, fewer words, no heavy dependencies.

## Accessibility & Inclusion

- WCAG AA contrast, visible keyboard focus, tap targets at least 44px on phones, labels on every input.
- No information by color alone (done/not done uses fill plus a check mark).
- Chart tooltips work on hover and keyboard focus. Respect `prefers-reduced-motion`.
- No horizontal scroll at 390px.
