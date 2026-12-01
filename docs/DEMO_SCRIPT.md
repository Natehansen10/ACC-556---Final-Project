# Live demo script (about 5 minutes)

**Bold** = what you click. Quotes = what you say, in your own words.
Times are a guide. If you are running long, skip the steps marked *(cut if short on time)*.

## Before you walk up (do this 10 minutes early)

1. Laptop on the projector, browser zoom at 110%, notifications off.
2. Sign in at https://acc556finalproject.vercel.app as yourself (admin).
3. **Leave one of your goals unchecked for today.** You check it in live.
4. Open **Journey** once so the maps and Strava have loaded, then go back to **Today**.
5. Decide the prize moment:
   - If November is **not** awarded yet: you will award it live (step 5a).
   - If it **is** awarded: you will press **Play the reveal** instead (step 5b).
6. Second tab: Supabase > SQL Editor, with the "your check-ins, newest first" query from
   `sql/18_app_queries.sql` (Part B, the first SELECT) pasted in and already run once.
7. Phone in your pocket, signed in, in case the projector laptop misbehaves.
8. Text one family member: "Check in around [your time slot]." A live beat on the Pulse is the best moment you can get.

## 1. Why this exists (30 seconds)

**Show Today.**

> "My dad had a heart transplant. His recovery runs on daily habits: meds on time, walks,
> weigh-ins. So our whole family sets a health goal and checks in every day, and we all see
> each other's progress. He's not doing it alone. This is the app we use."

**Point at the Family pulse.**

> "This line is our family's heartbeat for today. Every check-in is one beat, at the time it
> happened."

## 2. Check in, live (40 seconds)

**Tap your unchecked goal.** The ring fills and bursts.

> "Checking in is one tap. That just saved one row in the database."

**Point at the new beat on the pulse.**

> "And there's my beat."

*(cut if short on time)* **Switch to the Supabase tab and click Run.**

> "Here's the same thing in the database. That top row is the tap I just made. The app is
> just running SQL for me and drawing the answer."

**Back to the app.**

## 3. Cheer someone (20 seconds)

**Scroll to Family. Tap a heart on someone's tile.** It bursts.

> "The point is encouragement, so anyone can cheer anyone's check-in. They see it next time
> they open the app."

## 4. Goals (20 seconds)

**Tap Goals.**

> "Every goal is a ring for the month and a square for each day. Green squares are days done.
> I can see at a glance who's on pace and who needs a nudge."

## 5. Leaderboard and the prize (60 seconds)

**Tap Leaderboard.** Let the podium animate. Don't talk over it.

> "This is the win condition from my first proposal: rank everyone by completion rate and
> award a prize. Everyone who finishes the month above 90% wins, so it's not one person
> every time."

**Scroll to the race.**

> "This is the same data as a race. The dashed line is 90%."

**5a. If November is not awarded: pick Nov, tap Award Nov 2026 prize, confirm. Then tap Play the reveal.**

> "November just ended, so let's award it."

**5b. If it is already awarded: pick Nov, tap Play the reveal.**

Let the reveal run to the winners. Stay quiet until the names land.

> "Those winners are saved in the database, and that month is now locked."

## 6. Trends (30 seconds)

**Tap Trends.** Read the headline sentence on screen out loud.

> "Each report writes its own headline, so you know what you're looking at."

**Point at a name on the right of the chart.** The other lines fade.

**Tap Streaks.**

> "Streaks are a chain. Filled links are days in a row right now."

*(cut if short on time)* **Tap Weekdays.**

## 7. Volume (20 seconds)

**Tap Volume.**

> "Some of us connected Strava. Our runs, rides, and walks come in on their own and check in
> our goals for us. Up top is everything the family did together."

## 8. Journey, the fun part (70 seconds)

**Tap Journey.**

> "Then we asked: where could all those miles take us? So we picked places to travel to
> together. Every mile anyone logs moves us along."

**Point at a map. Hover the car or boat.**

> "The car is us. It turns into a boat over the ocean. At our pace over the last year, it
> tells us how many days until we get there."

**Scroll to the pictures. Let them animate.**

> "Same miles, six ways. We've climbed Everest this many times. This is how far we are to
> the Moon."

**Hover the Moon picture** to show the years left. Let the number get the laugh.

**Click the Moon.** The cow jumps over it.

> "And every one of these has something hidden in it."

*(cut if short on time)* **Click the Everest flag** for the fireworks.

## 9. Close (20 seconds)

**Tap your initial in the header** to open your own page.

> "Everyone has their own page: their year, streaks, trophies, and who cheers them most.
> Under all of it is one Postgres database with eleven tables, and every number you saw is
> calculated by a query, not stored. But the part that matters is that my dad opens this
> every morning, and so do the rest of us."

Stop there. Take questions.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| The goal tap shows an error | You already checked in. Tap again to undo, then tap once more. |
| A map is blank | The map service is slow. Say "the map loads from OpenStreetMap" and scroll to the pictures. |
| Strava numbers look stale | Skip the "today" line. The totals are still right. |
| The Award button is missing | November is already awarded, or you aren't signed in as the admin. Use Play the reveal. |
| The whole site won't load | Switch to your phone and hold it up, or mirror it. |
| A page looks empty | You may be on the wrong month. Pick Nov on the Leaderboard. |
| You blank on what to say | Read the headline sentence on Trends. It is always true. |

## If the professor asks about the SQL

Open `docs/SQL_BREAKDOWN.md`. The last table has short answers to seven likely questions.
The one to lead with: **"Every number is calculated by a query, never stored. The monthly
target is a view, and the leaderboard is a CTE, a LEFT JOIN, and RANK."**
