-- ACC 556: Family Health Tracker. 15: the demo family (fictional), for the professor's access.
-- Author: Nate Hansen
-- Environment: Supabase project "ACC556 Final Project", SQL Editor.
-- Run AFTER every numbered schema file through 27 (it uses goal pauses, cheers, Strava, events,
-- prize plans, workout plans, and journeys).
--
-- WHAT IT MAKES
--   "The Demo Family": 5 fictional people with goals, a year of made-up Strava activities
--   (walks, runs, rides, hikes, swims, lifting), check-ins, cheers, best efforts, a paused goal,
--   two journeys, an upcoming race, a workout invite, and this month's prize.
--   The month before last already has its prize awarded. LAST month is left open, so the
--   professor (an admin in this family, see Part 2) can press "Award prize" on the Leaderboard.
--   Someone signed in to this family sees a full, realistic app and never sees The Hansen
--   Family: every query in the app filters on the viewer's family_id.
--
-- IT STAYS LIVE (Part 3)
--   All the made-up rows come from one function, demo.fill(from, to). It only writes rows whose
--   time has already passed, and it skips rows that already exist. Part 3 runs it every 15
--   minutes with pg_cron, so the demo family keeps walking, running, and checking in through
--   the day, the same as a real family. Without Part 3 the data stops on the day you ran this.
--
-- THE FAKE STRAVA CONNECTIONS NEVER CALL STRAVA
--   Volume, Journey, and the deep dive only list people with a strava_connections row, so each
--   demo person gets one. Its tokens are placeholders, its token never "expires" (2099), and
--   last_synced_at is 2099, so every sync path (opening Today, "Sync everyone", the nightly cron,
--   the best-efforts backfill) sees it as just synced and skips it. Athlete ids are negative and
--   activity ids start at 8,000,000,000,000, so neither can collide with a real Strava id.
--
-- SAFE TO RUN AGAIN
--   Part 0 deletes the old demo family (and the professor's login) first, then Part 1 rebuilds
--   it with fresh dates. It never touches The Hansen Family. Run Part 2 again after it.
--
-- WHY IT WRITES TO auth.users
--   profiles.id is a foreign key to auth.users(id) (every person is a login). The 5 family
--   logins have no password, so nobody can sign in as them. Their emails end in ".invalid", a
--   domain reserved so it can never be a real address.
--
-- FIXED IDS, so the script can find its own rows:
--   family     f2000000-0000-4000-8000-000000000001
--   people     d0000000-0000-4000-8000-00000000000N   (N = 1..5)
--   professor  d0000000-0000-4000-8000-000000000099
--   goals      e0000000-0000-4000-8000-0000000000NN

-- ------------------------------------------------------------
-- Part 0: remove the previous demo family. ON DELETE CASCADE does the rest:
-- login -> profile -> goals -> check-ins -> cheers, Strava, prize wins; family -> its prizes.
-- ------------------------------------------------------------
BEGIN;

DELETE FROM auth.users       WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.families  WHERE id = 'f2000000-0000-4000-8000-000000000001';
DROP SCHEMA IF EXISTS demo CASCADE;

-- ------------------------------------------------------------
-- Part 1: build it
-- ------------------------------------------------------------
INSERT INTO public.families (id, name) VALUES
    ('f2000000-0000-4000-8000-000000000001', 'The Demo Family');

-- Placeholder logins (no password, cannot sign in).
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
SELECT '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email,
       '{}'::jsonb, '{}'::jsonb, now(), now()
FROM (VALUES
        ('d0000000-0000-4000-8000-000000000001'::uuid, 'robert@demo-family.invalid'),
        ('d0000000-0000-4000-8000-000000000002'::uuid, 'linda@demo-family.invalid'),
        ('d0000000-0000-4000-8000-000000000003'::uuid, 'emma@demo-family.invalid'),
        ('d0000000-0000-4000-8000-000000000004'::uuid, 'jake@demo-family.invalid'),
        ('d0000000-0000-4000-8000-000000000005'::uuid, 'sofia@demo-family.invalid')
     ) AS v(id, email);

INSERT INTO public.profiles (id, full_name, family_id, timezone, role, bio, training_for, favorite_workout) VALUES
    ('d0000000-0000-4000-8000-000000000001', 'Robert', 'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'member',
     'Two years past my heart surgery. The daily walk is non-negotiable.', 'Walking the Turkey Trot', 'Morning walk around Wash Park'),
    ('d0000000-0000-4000-8000-000000000002', 'Linda',  'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'member',
     'Yoga, books, and any trail with a view.', NULL, 'Red Rocks loop'),
    ('d0000000-0000-4000-8000-000000000003', 'Emma',   'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'member',
     'Running my first half marathon this spring.', 'Colfax Half Marathon', 'Saturday long run'),
    ('d0000000-0000-4000-8000-000000000004', 'Jake',   'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'member',
     'New to lifting. Bikes everywhere.', NULL, 'Cherry Creek ride'),
    ('d0000000-0000-4000-8000-000000000005', 'Sofia',  'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'member',
     'Swim on Saturdays, sleep more on weeknights.', NULL, 'Sloan''s Lake run');

-- Goals. Same rule as the real app: a goal starts on the 1st of the month it's created in.
-- m2 = the 1st of the month before last, m1 = the 1st of last month, m0 = the 1st of this month
-- (in Denver time, like the app). strava = the Strava sport that checks the goal in by itself.
WITH m AS (
    SELECT date_trunc('month', now() AT TIME ZONE 'America/Denver')::date                         AS m0,
           (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '1 month')::date  AS m1,
           (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '2 months')::date AS m2
)
INSERT INTO public.goals (id, user_id, title, category, frequency_per_week, unit, strava_sport_type,
                          start_date, end_date, created_at)
SELECT v.id::uuid, v.user_id::uuid, v.title, v.category, v.freq, v.unit, v.strava,
       s.start_date,
       CASE WHEN v.ended THEN (m.m0 - 1) END,                    -- ended on the last day of last month
       s.start_date::timestamp AT TIME ZONE 'America/Denver'
FROM m,
     (VALUES
    -- id                                      person                                  goal                  category       /wk unit       strava            starts ended
    ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Daily walk',          'Fitness',     7, 'walks',    'Walk',           'm2', false),
    ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Take meds on time',   'Fitness',     7, NULL,       NULL,             'm2', false),
    ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001', 'Morning weigh-in',    'Fitness',     7, NULL,       NULL,             'm2', false),
    ('e0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000002', 'Yoga',                'Mindfulness', 3, 'sessions', NULL,             'm2', false),
    ('e0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000002', 'Read before bed',     'Sleep',       5, NULL,       NULL,             'm2', false),
    ('e0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000003', 'Run',                 'Fitness',     4, 'runs',     'Run',            'm2', false),
    ('e0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000004', 'Strength training',   'Fitness',     3, 'sessions', 'WeightTraining', 'm1', false),
    ('e0000000-0000-4000-8000-000000000008', 'd0000000-0000-4000-8000-000000000005', 'Meditate',            'Mindfulness', 5, NULL,       NULL,             'm2', true),
    ('e0000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000005', 'Lights out by 10:30', 'Sleep',       5, NULL,       NULL,             'm0', false)
     ) AS v(id, user_id, title, category, freq, unit, strava, starts, ended)
CROSS JOIN LATERAL (
    SELECT CASE v.starts WHEN 'm2' THEN m.m2 WHEN 'm1' THEN m.m1 ELSE m.m0 END AS start_date
) s;

-- One real-looking pause: Linda took a week off reading last month. Those 7 days come out of
-- her target (the view's rule), and demo.fill skips them.
INSERT INTO public.goal_pauses (goal_id, paused_on, resumed_on)
SELECT 'e0000000-0000-4000-8000-000000000005',
       (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '1 month')::date + 9,
       (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '1 month')::date + 16;

-- Strava connections with placeholder tokens (see the header: they never call Strava).
INSERT INTO public.strava_connections (profile_id, athlete_id, access_token, refresh_token,
                                       expires_at, last_synced_at, connected_at)
SELECT p.id, -1000 - right(p.id::text, 1)::int, 'demo-no-token', 'demo-no-token',
       TIMESTAMPTZ '2099-01-01', TIMESTAMPTZ '2099-01-01',
       now() - INTERVAL '1 year'
FROM public.profiles p
WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001';

-- ------------------------------------------------------------
-- The generator: schema "demo" (the app never reads it; Supabase's API doesn't expose it).
-- ------------------------------------------------------------
CREATE SCHEMA demo;
REVOKE ALL ON SCHEMA demo FROM PUBLIC;

-- Each person's follow-through on goals that are checked in by hand.
CREATE TABLE demo.people (
    n              INTEGER PRIMARY KEY,
    id             UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    follow_through NUMERIC(3,2) NOT NULL
);
INSERT INTO demo.people VALUES
    (1, 'd0000000-0000-4000-8000-000000000001', 0.97),   -- Robert: very consistent
    (2, 'd0000000-0000-4000-8000-000000000002', 0.86),   -- Linda
    (3, 'd0000000-0000-4000-8000-000000000003', 0.80),   -- Emma
    (4, 'd0000000-0000-4000-8000-000000000004', 0.60),   -- Jake: just started
    (5, 'd0000000-0000-4000-8000-000000000005', 0.75);   -- Sofia

-- Five routes in Denver parks (drawn loops, Google's encoded polyline format).
CREATE TABLE demo.routes (
    code      TEXT PRIMARY KEY,
    start_lat NUMERIC(9,6) NOT NULL,
    start_lng NUMERIC(9,6) NOT NULL,
    polyline  TEXT NOT NULL
);
INSERT INTO demo.routes VALUES
    ('wash_park', 39.701, -104.962388, 'gbiqF|ms_SsE?mE`@wD~@wCvAwBbB{AhBgAhB}@fBw@jBo@nB[vB@|Bh@zBzAtBhCbBlDhA`El@jETdE?zDKtDQpDUrD[vDg@rDw@bDmAdCcBxAuBb@aCO_C{@yByAmBkB_BsByAuBsA}BqAmCoAaDgAyDw@kE]'),
    ('city_park', 39.7475, -104.941853, '{drqFpmo_S{Bv@oBhBcBnCsA`DiAfDcAjDaApD}@`Es@tEe@jFKzFP|Fp@jFlAjE`B|CjBpBnBjAnBp@jBb@jBZnBPtBCvBg@tBuAhBmCrA}Dz@cFZwF@yFQmF_@}Ec@qEi@kEm@kEw@kEeAcEyAmDkBcCyBiA_CI'),
    ('sloans_lake', 39.749, -105.041856, 'gnrqFr~b`S{Bx@oBnAeBxAcB|AaBdB_BpByAhCkA`Ds@zDUhELjEl@~DhAfDzAjCdBpBdB|AfBrAhBlAnBdAvBx@`CdCIbCw@rBiB~AqCdAmDh@}DR{DDwDAqDEoDKqDUwDg@yD_AoDyAyCqBsB_CcAgCQcCZ'),
    ('cherry_creek', 39.718, -104.955, 'ollqFv_r_Sb[mg@b[sc@b[k_@b[w^b[gb@b[uf@b[}g@b[{d@b[k`@b[m^b[_a@b[qe@b[ah@b[af@b[qa@b[q^b[{_@b[id@b[wg@b[ag@b[{b@b[__@b[a_@b[_c@c[~b@c[`_@c[~^c[zb@c[`g@c[vg@c[hd@c[z_@c[p^c[pa@c[`f@c[`h@c[pe@c[~`@c[l^c[j`@c[zd@c[|g@c[tf@c[fb@c[v^c[j_@c[rc@c[lg@'),
    ('red_rocks', 39.664, -105.204048, '_{aqFhtbaSuA|@sA`@{ALkBHwB^wBpAeBfCaAzDUvEZvE`A~DtAvCxAtBnA`B~@bBt@xBt@rCdA`D|ArCpBfB~B^zBq@hB_ChAsDj@kERgEFmDNwCkCj@sCn@mDb@kEF{E_@uEiAqDmBsB_Ck@_CTsB|@aBjA');

-- Each person's Strava habits. days = ISO weekdays it can happen on (1 = Monday ... 7 = Sunday).
-- chance = how often it happens on one of those days. pace = seconds per mile.
-- A routine with max_mi = 0 has no distance (lifting): it lasts 45 to 60 minutes.
CREATE TABLE demo.routines (
    n        INTEGER NOT NULL REFERENCES demo.people(n),
    slot     INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 9),
    sport    TEXT    NOT NULL,
    title    TEXT,                     -- NULL = "Morning Run" style, from the hour
    days     TEXT    NOT NULL,
    chance   NUMERIC(3,2) NOT NULL,
    min_mi   NUMERIC(5,2) NOT NULL,
    max_mi   NUMERIC(5,2) NOT NULL,
    pace     INTEGER NOT NULL,
    hr       INTEGER NOT NULL,
    hour     INTEGER NOT NULL,
    route    TEXT REFERENCES demo.routes(code),
    climb_ft_per_mi INTEGER NOT NULL,
    PRIMARY KEY (n, slot)
);
INSERT INTO demo.routines VALUES
    (1, 1, 'Walk',           NULL,             '1234567', 0.93,  1.6,  3.2, 1150, 102,  9, 'wash_park',    15),
    (2, 1, 'Walk',           NULL,             '1357',    0.70,  2.0,  3.5, 1020, 108, 18, 'city_park',    12),
    (2, 2, 'Hike',           'Red Rocks Hike', '6',       0.50,  3.0,  6.0, 1500, 118,  9, 'red_rocks',   250),
    (3, 1, 'Run',            NULL,             '1235',    0.80,  3.0,  6.5,  545, 152,  6, 'wash_park',    20),
    (3, 2, 'Run',            'Long Run',       '6',       0.85,  7.0, 12.0,  565, 150,  7, 'cherry_creek', 18),
    (4, 1, 'Ride',           NULL,             '37',      0.70, 14.0, 32.0,  212, 138, 17, 'cherry_creek', 25),
    (4, 2, 'WeightTraining', NULL,             '135',     0.75,  0.0,  0.0,    0, 120, 18, NULL,            0),
    (5, 1, 'Run',            NULL,             '24',      0.60,  2.0,  4.0,  600, 155,  7, 'sloans_lake',  15),
    (5, 2, 'Swim',           NULL,             '6',       0.55,  0.6,  1.1, 1900, 130,  8, NULL,            0);

-- When each hand-checked goal usually gets tapped (local time), plus up to 90 minutes.
CREATE TABLE demo.goal_times (
    goal_id UUID PRIMARY KEY REFERENCES public.goals(id) ON DELETE CASCADE,
    at      TIME NOT NULL
);
INSERT INTO demo.goal_times VALUES
    ('e0000000-0000-4000-8000-000000000002', '07:45'),   -- meds
    ('e0000000-0000-4000-8000-000000000003', '06:30'),   -- weigh-in
    ('e0000000-0000-4000-8000-000000000004', '17:30'),   -- yoga
    ('e0000000-0000-4000-8000-000000000005', '21:00'),   -- reading
    ('e0000000-0000-4000-8000-000000000008', '06:00'),   -- meditate
    ('e0000000-0000-4000-8000-000000000009', '22:15');   -- lights out

-- Goals checked in by a Strava sport the goals table's own list doesn't include (Golf).
CREATE TABLE demo.goal_sports (
    goal_id    UUID PRIMARY KEY REFERENCES public.goals(id) ON DELETE CASCADE,
    sport_type TEXT NOT NULL
);

-- demo.fill(from, to): every made-up row for those days whose time has passed. Idempotent:
-- the same day always makes the same rows (hashtext, never random()), and ON CONFLICT skips
-- rows that already exist. Returns how many activities and check-ins it added.
CREATE FUNCTION demo.fill(p_from DATE, p_to DATE)
RETURNS TABLE (activities INTEGER, checkins INTEGER)
LANGUAGE plpgsql
SET search_path = public, demo
AS $$
DECLARE
    v_acts INTEGER;
    v_strava INTEGER;
    v_hand INTEGER;
BEGIN
    -- 1. Strava activities.
    WITH days AS (
        SELECT d::date AS d FROM generate_series(p_from, p_to, INTERVAL '1 day') AS d
    ),
    picked AS (
        SELECT r.*, p.id AS profile_id, days.d,
               (abs(hashtext(r.n || '/' || r.slot || '/' || days.d || '/d')) % 1000) / 1000.0 AS f1,
               (abs(hashtext(r.n || '/' || r.slot || '/' || days.d || '/p')) % 1000) / 1000.0 AS f2,
               (abs(hashtext(r.n || '/' || r.slot || '/' || days.d || '/h')) % 1000) / 1000.0 AS f3
        FROM demo.routines r
        JOIN demo.people p ON p.n = r.n
        CROSS JOIN days
        WHERE position(extract(isodow FROM days.d)::text IN r.days) > 0
          AND abs(hashtext(r.n || '/' || r.slot || '/' || days.d)) % 1000 < r.chance * 1000
    ),
    shaped AS (
        SELECT x.*,
               x.min_mi + x.f1 * (x.max_mi - x.min_mi)                    AS miles,
               make_time(x.hour, (x.f3 * 50)::int, 0)                     AS start_time
        FROM picked x
    ),
    timed AS (
        SELECT s.*,
               CASE WHEN s.max_mi = 0 THEN 2700 + (s.f2 * 900)::int
                    ELSE (s.miles * s.pace * (0.94 + s.f2 * 0.14))::int END AS moving_s
        FROM shaped s
    )
    INSERT INTO public.strava_activities
        (id, profile_id, name, sport_type, activity_date, distance_m, moving_time_s,
         elevation_gain_m, start_time, average_heartrate, summary_polyline, start_lat, start_lng,
         suffer_score, efforts_checked_at, imported_at)
    SELECT 8000000000000 + t.n * 100000000::bigint + (t.d - DATE '2020-01-01') * 10 + t.slot,
           t.profile_id,
           COALESCE(t.title,
                    CASE WHEN t.hour < 12 THEN 'Morning ' WHEN t.hour < 17 THEN 'Afternoon ' ELSE 'Evening ' END
                    || CASE t.sport WHEN 'WeightTraining' THEN 'Weight Training' ELSE t.sport END),
           t.sport,
           t.d,
           round(t.miles * 1609.344, 1),
           t.moving_s,
           round(t.miles * t.climb_ft_per_mi * (0.8 + t.f1 * 0.4) / 3.28084, 1),
           t.start_time,
           t.hr - 6 + (t.f3 * 12)::int,
           rt.polyline, rt.start_lat, rt.start_lng,
           round(t.moving_s / 60.0 * greatest(t.hr - 90, 5) / 25.0)::int,
           now(),                                     -- best efforts are made below, not read from Strava
           ((t.d + t.start_time) AT TIME ZONE 'America/Denver') + t.moving_s * INTERVAL '1 second'
    FROM timed t
    LEFT JOIN demo.routes rt ON rt.code = t.route
    WHERE ((t.d + t.start_time) AT TIME ZONE 'America/Denver') + t.moving_s * INTERVAL '1 second' <= now()
    ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS v_acts = ROW_COUNT;

    -- 2. Best efforts inside the runs (the speed medallions read these).
    INSERT INTO public.strava_best_efforts (activity_id, name, elapsed_s)
    SELECT a.id, e.name, round(a.moving_time_s / (a.distance_m / 1609.344) * e.miles * e.faster)::int
    FROM public.strava_activities a
    JOIN demo.people p ON p.id = a.profile_id
    CROSS JOIN (VALUES ('1 mile', 1.0, 0.94), ('5K', 3.10686, 0.97)) AS e(name, miles, faster)
    WHERE a.sport_type = 'Run'
      AND a.activity_date BETWEEN p_from AND p_to
      AND a.distance_m >= e.miles * 1609.344
    ON CONFLICT DO NOTHING;

    -- 3. Check-ins from Strava: the app's own matching rule (lib/strava.ts, syncStrava).
    WITH made AS (
        INSERT INTO public.checkins (goal_id, checkin_date, strava_activity_id, created_at)
        SELECT DISTINCT ON (g.id, a.activity_date)
               g.id, a.activity_date, a.id, a.imported_at
        FROM public.strava_activities a
        JOIN demo.people p ON p.id = a.profile_id
        JOIN public.goals g ON g.user_id = a.profile_id
        WHERE a.activity_date BETWEEN p_from AND p_to
          AND ((g.strava_sport_type IS NOT NULL
                AND (g.strava_sport_type = 'Any' OR a.sport_type LIKE '%' || g.strava_sport_type))
               OR EXISTS (SELECT 1 FROM demo.goal_sports gs
                          WHERE gs.goal_id = g.id AND gs.sport_type = a.sport_type))
          AND a.activity_date >= g.start_date
          AND (g.end_date IS NULL OR a.activity_date <= g.end_date)
          AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                          WHERE gp.goal_id = g.id
                            AND gp.paused_on <= a.activity_date
                            AND (gp.resumed_on IS NULL OR gp.resumed_on > a.activity_date))
        ORDER BY g.id, a.activity_date, a.id
        ON CONFLICT DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO v_strava FROM made;

    -- 4. Check-ins by hand: about (times per week / 7) x that person's follow-through.
    WITH made AS (
        INSERT INTO public.checkins (goal_id, checkin_date, note, created_at)
        SELECT g.id, d::date,
               CASE WHEN g.title = 'Morning weigh-in' AND abs(hashtext(g.id::text || d::text || 'n')) % 4 = 0
                    THEN 'BP ' || (118 + abs(hashtext(d::text)) % 12) || '/' || (74 + abs(hashtext(d::text || 'd')) % 8)
               END,
               (d::date + gt.at + (abs(hashtext(g.id::text || d::text || 't')) % 90) * INTERVAL '1 minute')
                   AT TIME ZONE 'America/Denver'
        FROM public.goals g
        JOIN demo.people p     ON p.id = g.user_id
        JOIN demo.goal_times gt ON gt.goal_id = g.id
        CROSS JOIN generate_series(greatest(p_from, g.start_date),
                                   least(p_to, COALESCE(g.end_date, p_to)),
                                   INTERVAL '1 day') AS d
        WHERE g.strava_sport_type IS NULL
          AND abs(hashtext(g.id::text || d::text)) % 1000
              < 1000 * p.follow_through * LEAST(1.0, g.frequency_per_week / 7.0 + 0.05)
          AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                          WHERE gp.goal_id = g.id
                            AND gp.paused_on <= d::date
                            AND (gp.resumed_on IS NULL OR gp.resumed_on > d::date))
          AND (d::date + gt.at + (abs(hashtext(g.id::text || d::text || 't')) % 90) * INTERVAL '1 minute')
                  AT TIME ZONE 'America/Denver' <= now()
        ON CONFLICT DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO v_hand FROM made;

    -- 5. Cheers: about 1 in 6 (check-in, family member) pairs, an hour or two later.
    --    Marked seen, so nobody gets a "new cheers" banner for made-up cheers.
    INSERT INTO public.cheers (checkin_id, from_user_id, created_at, seen_at)
    SELECT c.id, fan.id,
           c.created_at + (30 + abs(hashtext(c.id::text || fan.id::text || 'c')) % 120) * INTERVAL '1 minute',
           now()
    FROM public.checkins c
    JOIN public.goals g     ON g.id = c.goal_id
    JOIN demo.people own    ON own.id = g.user_id
    JOIN demo.people fan    ON fan.id <> own.id               -- you can't cheer yourself
    WHERE c.checkin_date BETWEEN p_from AND p_to
      AND abs(hashtext(c.id::text || fan.id::text)) % 6 = 0
      AND c.created_at + (30 + abs(hashtext(c.id::text || fan.id::text || 'c')) % 120) * INTERVAL '1 minute' <= now()
    ON CONFLICT DO NOTHING;

    RETURN QUERY SELECT v_acts, v_strava + v_hand;
END;
$$;
REVOKE ALL ON FUNCTION demo.fill(DATE, DATE) FROM PUBLIC;

-- A year of history, up to right now.
SELECT * FROM demo.fill(((now() AT TIME ZONE 'America/Denver')::date - 364),
                        (now() AT TIME ZONE 'America/Denver')::date);

-- The month before last: prize awarded with the app's rule (app/actions.ts, awardPrize):
-- everyone whose check-ins / target is ABOVE 90% wins. Can be several people or no one.
-- Last month is left unawarded on purpose, for the professor to award live.
WITH m AS (
    SELECT (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '2 months')::date AS m2
),
per_person AS (
    SELECT g.user_id,
           SUM(gt.checkins) AS checkins,
           SUM(gt.target)   AS target
    FROM (SELECT t.goal_id, t.target, COUNT(c.id) AS checkins
          FROM public.v_goal_monthly_targets t
          CROSS JOIN m
          LEFT JOIN public.checkins c
                 ON c.goal_id = t.goal_id
                AND c.checkin_date >= t.month
                AND c.checkin_date <  t.month + INTERVAL '1 month'
          WHERE t.month = m.m2
            AND t.goal_id::text LIKE 'e0000000-%'
          GROUP BY t.goal_id, t.target) gt
    JOIN public.goals g ON g.id = gt.goal_id
    GROUP BY g.user_id
),
prize AS (
    INSERT INTO public.monthly_prizes (family_id, month, awarded_at)
    SELECT 'f2000000-0000-4000-8000-000000000001', m2,
           ((m2 + INTERVAL '1 month')::date + TIME '08:00') AT TIME ZONE 'America/Denver'
    FROM m
    RETURNING id
)
INSERT INTO public.monthly_prize_winners (prize_id, user_id)
SELECT prize.id, pp.user_id
FROM prize, per_person pp
WHERE pp.target > 0
  AND 100.0 * pp.checkins / pp.target > 90;

-- What the prize is, for last month and this month (the prize card on the Leaderboard).
INSERT INTO public.monthly_prize_plans (family_id, month, title, details)
SELECT 'f2000000-0000-4000-8000-000000000001', m.month, v.title, v.details
FROM (VALUES (1, 'Winners pick Sunday dinner', 'Everyone above 90% picks a restaurant.'),
             (0, 'Movie night, winners choose', 'Popcorn is on Robert.')) AS v(k, title, details)
CROSS JOIN LATERAL (
    SELECT (date_trunc('month', now() AT TIME ZONE 'America/Denver') - v.k * INTERVAL '1 month')::date AS month
) m;

-- Two journeys on the Journey page. No road saved, so the app draws the shortest line.
INSERT INTO public.family_journeys (family_id, title, target_miles, start_date,
                                    start_lat, start_lng, end_lat, end_lng, reward)
VALUES
    ('f2000000-0000-4000-8000-000000000001', 'Denver to Chicago', 1003,
     (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '2 months')::date,
     39.7392, -104.9903, 41.8781, -87.6298, 'Deep dish pizza night'),
    ('f2000000-0000-4000-8000-000000000001', 'Denver to the Grand Canyon', 500,
     (date_trunc('month', now() AT TIME ZONE 'America/Denver'))::date,
     39.7392, -104.9903, 36.0544, -112.1401, NULL);

-- An upcoming race: Emma and Robert are in.
WITH e AS (
    INSERT INTO public.events (family_id, created_by, title, kind, event_date, start_time, location, distance_mi)
    VALUES ('f2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000003',
            'Family 5K at City Park', 'race',
            (now() AT TIME ZONE 'America/Denver')::date + 12, '08:00', 'City Park, Denver', 3.1)
    RETURNING id
)
INSERT INTO public.event_people (event_id, user_id)
SELECT e.id, v.u::uuid FROM e,
       (VALUES ('d0000000-0000-4000-8000-000000000003'), ('d0000000-0000-4000-8000-000000000001')) AS v(u);

-- A workout invite for tomorrow: Linda asked everyone to walk, Robert said yes.
WITH w AS (
    INSERT INTO public.workout_plans (family_id, created_by, sport, plan_date, start_time, location, note)
    VALUES ('f2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'walk',
            (now() AT TIME ZONE 'America/Denver')::date + 1, '18:00', 'City Park', 'Loop and hot chocolate after')
    RETURNING id
)
INSERT INTO public.workout_plan_people (plan_id, user_id, going)
SELECT w.id, 'd0000000-0000-4000-8000-000000000001', true FROM w;

COMMIT;

-- Check: the demo family at a glance, with each person's rate for the last three months.
WITH m AS (
    SELECT (date_trunc('month', now() AT TIME ZONE 'America/Denver') - k * INTERVAL '1 month')::date AS month
    FROM generate_series(0, 2) AS k
)
SELECT p.full_name,
       m.month,
       SUM(t.target)                                        AS target,
       SUM((SELECT COUNT(*) FROM public.checkins c
            WHERE c.goal_id = t.goal_id
              AND c.checkin_date >= t.month
              AND c.checkin_date <  t.month + INTERVAL '1 month')) AS checkins,
       EXISTS (SELECT 1 FROM public.monthly_prize_winners w
               JOIN public.monthly_prizes pr ON pr.id = w.prize_id
               WHERE w.user_id = p.id AND pr.month = m.month) AS won
FROM public.profiles p
JOIN public.goals g ON g.user_id = p.id
JOIN public.v_goal_monthly_targets t ON t.goal_id = g.id
JOIN m ON m.month = t.month
WHERE p.family_id = 'f2000000-0000-4000-8000-000000000001'
GROUP BY p.id, p.full_name, m.month
ORDER BY m.month, p.full_name;

-- ------------------------------------------------------------
-- Part 2: the professor's login, made here (no dashboard step). Run after Part 1, and again
-- after any re-run of Part 1 (Part 0 deletes it).
-- 1. Replace CHANGE-ME with the password you give the professor. Never commit the real one:
--    this repository is public.
-- 2. Run this block. 'admin' lets them press "Award prize" for last month and try the
--    admin-only buttons. Everything they can change is inside The Demo Family.
-- Email confirmation is off for this project, so the login works at once.
-- ------------------------------------------------------------
BEGIN;

DO $$
DECLARE
    v_id       UUID := 'd0000000-0000-4000-8000-000000000099';
    v_email    TEXT := 'professor@demo-family.invalid';
    v_password TEXT := 'CHANGE-ME';                                  -- EDIT
BEGIN
    IF v_password = 'CHANGE-ME' THEN
        RAISE EXCEPTION 'Set the professor''s password in Part 2 first.';
    END IF;

    DELETE FROM auth.users WHERE id = v_id;
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    VALUES ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
            extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
            '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now(),
            '', '', '', '');
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (v_id::text, v_id,
            jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
            'email', now(), now(), now());

    INSERT INTO public.profiles (id, full_name, family_id, timezone, role)
    VALUES (v_id, 'Professor', 'f2000000-0000-4000-8000-000000000001', 'America/Denver', 'admin');
END;
$$;

-- The professor's own training, so their Today, person page, and Volume aren't empty:
-- "Run 30 min" 3 times a week (Mon, Wed, Fri) and Golf once a week (Saturday), both checked in
-- from made-up Strava. Goals start last month, so the awarded month before it doesn't change.
INSERT INTO public.goals (id, user_id, title, category, frequency_per_week, unit, strava_sport_type,
                          start_date, created_at)
SELECT v.id::uuid, 'd0000000-0000-4000-8000-000000000099', v.title, 'Fitness', v.freq, v.unit, v.strava,
       m1, m1::timestamp AT TIME ZONE 'America/Denver'
FROM (SELECT (date_trunc('month', now() AT TIME ZONE 'America/Denver') - INTERVAL '1 month')::date AS m1) m,
     (VALUES ('e0000000-0000-4000-8000-000000000010', 'Run 30 min', 3, 'runs',   'Run'),
             ('e0000000-0000-4000-8000-000000000011', 'Golf',       1, 'rounds', NULL)
     ) AS v(id, title, freq, unit, strava);
INSERT INTO demo.goal_sports VALUES ('e0000000-0000-4000-8000-000000000011', 'Golf');

INSERT INTO demo.people VALUES (6, 'd0000000-0000-4000-8000-000000000099', 0.90);
INSERT INTO demo.routines VALUES
    (6, 1, 'Run',  NULL, '135', 0.95, 3.1, 3.6,  540, 150,  7, 'city_park', 15),
    (6, 2, 'Golf', NULL, '6',   0.90, 4.0, 5.0, 2300, 105,  9, NULL,        40);
INSERT INTO public.strava_connections (profile_id, athlete_id, access_token, refresh_token,
                                       expires_at, last_synced_at, connected_at)
VALUES ('d0000000-0000-4000-8000-000000000099', -1099, 'demo-no-token', 'demo-no-token',
        TIMESTAMPTZ '2099-01-01', TIMESTAMPTZ '2099-01-01', now() - INTERVAL '1 year');

SELECT * FROM demo.fill(((now() AT TIME ZONE 'America/Denver')::date - 364),
                        (now() AT TIME ZONE 'America/Denver')::date);

COMMIT;

-- ------------------------------------------------------------
-- Part 3: keep the demo family live (optional). Turns on pg_cron and runs demo.fill for the
-- last two days every 15 minutes. Each run only adds what has happened since the last one.
-- To stop it:  SELECT cron.unschedule('demo-family-live');
-- ------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule(
    'demo-family-live',
    '*/15 * * * *',
    $$SELECT * FROM demo.fill((now() AT TIME ZONE 'America/Denver')::date - 2,
                              (now() AT TIME ZONE 'America/Denver')::date)$$
);
