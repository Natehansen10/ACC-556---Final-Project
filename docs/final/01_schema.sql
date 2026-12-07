-- ============================================================================================
-- ACC 556 Final Project: Family Health Tracker
-- 01_schema.sql: the full database schema, as it runs in production (Supabase, PostgreSQL 17).
-- Author: Nate Hansen. Generated with pg_dump on Dec 7, 2026 from a database built by the
-- numbered migration files in the repo (sql/01 to sql/27, then sql/15), and checked against
-- production: every column, type, nullability, and constraint matches.
--
-- HOW TO LOAD IT (any PostgreSQL 14+):
--   createdb family_health
--   psql -d family_health -f 01_schema.sql
--   psql -d family_health -f 02_data.sql
--   psql -d family_health -f 03_showcase_queries.sql
-- Run as a superuser (02_data.sql turns off foreign key triggers while it loads).
--
-- SUPABASE STAND-INS (Part 0 below)
--   On Supabase, logins live in auth.users and the roles anon / authenticated exist already.
--   profiles.id is a foreign key to auth.users(id), so Part 0 makes a minimal auth.users and the
--   roles, only so this file loads on plain PostgreSQL. Skip Part 0 on Supabase.
--
-- THE TABLES, BY PART OF THE APP (33 tables, 2 views)
--   Core, the win condition:
--     families               one row per family
--     profiles               one row per person; same id as their login; one family_id each
--     goals                  a habit: owner, title, times per week, start and end date
--     checkins               one per goal per day: UNIQUE (goal_id, checkin_date)
--     goal_pauses            one row per pause; paused days come out of the target
--     monthly_prizes         one per family per month once awarded: UNIQUE (family_id, month)
--     monthly_prize_winners  who won it: PRIMARY KEY (prize_id, user_id), so ties are two rows
--     v_goal_monthly_targets VIEW: every month each goal ran, and its target
--                            = ROUND(times_per_week x days_not_paused / 7)
--   Strava:
--     strava_connections, strava_activities (id = Strava's own id), strava_best_efforts,
--     v_strava_activity_metrics (VIEW: miles, mph, pace, sport group per activity)
--   Family features:
--     cheers, family_journeys, events, event_people, workout_plans, workout_plan_people,
--     challenges, goal_sets, personal_milestones, earned_milestones, monthly_prize_plans,
--     profile_photos
--   Game layer:
--     token_ledger (balance = SUM(delta), never stored), store_items, inventory, equipped,
--     avatars, game_state, game_upgrades, daily_spins, secrets_found, perks_equipped,
--     perk_cheer_laps
--   Schema "demo": the generator for The Demo Family (the professor's login). The app never
--     reads it. demo.fill(from, to) writes the made-up rows; pg_cron runs it every 15 minutes.
-- ============================================================================================

-- --------------------------------------------------------------------------------------------
-- Part 0: Supabase stand-ins (skip on Supabase)
-- --------------------------------------------------------------------------------------------
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')          THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role')  THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
    id    UUID PRIMARY KEY,
    email TEXT
);

-- --------------------------------------------------------------------------------------------
-- Part 1: the schema (pg_dump --schema-only)
-- --------------------------------------------------------------------------------------------
--
-- PostgreSQL database dump
--

\restrict 45MBIU7auB6bH67bKna2ZlOOKH8wrMzCEe3La6pvf8s6XublL9tUGw3Gif0JBMO

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: demo; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA demo;


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: fill(date, date); Type: FUNCTION; Schema: demo; Owner: -
--

CREATE FUNCTION demo.fill(p_from date, p_to date) RETURNS TABLE(activities integer, checkins integer)
    LANGUAGE plpgsql
    SET search_path TO 'public', 'demo'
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


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: goal_sports; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.goal_sports (
    goal_id uuid NOT NULL,
    sport_type text NOT NULL
);


--
-- Name: goal_times; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.goal_times (
    goal_id uuid NOT NULL,
    at time without time zone NOT NULL
);


--
-- Name: people; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.people (
    n integer NOT NULL,
    id uuid NOT NULL,
    follow_through numeric(3,2) NOT NULL
);


--
-- Name: routes; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.routes (
    code text NOT NULL,
    start_lat numeric(9,6) NOT NULL,
    start_lng numeric(9,6) NOT NULL,
    polyline text NOT NULL
);


--
-- Name: routines; Type: TABLE; Schema: demo; Owner: -
--

CREATE TABLE demo.routines (
    n integer NOT NULL,
    slot integer NOT NULL,
    sport text NOT NULL,
    title text,
    days text NOT NULL,
    chance numeric(3,2) NOT NULL,
    min_mi numeric(5,2) NOT NULL,
    max_mi numeric(5,2) NOT NULL,
    pace integer NOT NULL,
    hr integer NOT NULL,
    hour integer NOT NULL,
    route text,
    climb_ft_per_mi integer NOT NULL,
    CONSTRAINT routines_slot_check CHECK (((slot >= 1) AND (slot <= 9)))
);


--
-- Name: avatars; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.avatars (
    user_id uuid NOT NULL,
    skin smallint DEFAULT 2 NOT NULL,
    hair smallint DEFAULT 0 NOT NULL,
    hair_color smallint DEFAULT 1 NOT NULL,
    face smallint DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    build smallint DEFAULT 0 NOT NULL,
    height smallint DEFAULT 2 NOT NULL,
    eyes smallint DEFAULT 0 NOT NULL,
    mouth smallint DEFAULT 0 NOT NULL,
    brows smallint DEFAULT 0 NOT NULL,
    freckles boolean DEFAULT false NOT NULL,
    name text,
    CONSTRAINT avatars_brows_check CHECK (((brows >= 0) AND (brows <= 3))),
    CONSTRAINT avatars_build_check CHECK (((build >= 0) AND (build <= 1))),
    CONSTRAINT avatars_eyes_check CHECK (((eyes >= 0) AND (eyes <= 5))),
    CONSTRAINT avatars_face_check CHECK (((face >= 0) AND (face <= 4))),
    CONSTRAINT avatars_hair_check CHECK (((hair >= 0) AND (hair <= 7))),
    CONSTRAINT avatars_hair_color_check CHECK (((hair_color >= 0) AND (hair_color <= 5))),
    CONSTRAINT avatars_height_check CHECK (((height >= 0) AND (height <= 2))),
    CONSTRAINT avatars_mouth_check CHECK (((mouth >= 0) AND (mouth <= 5))),
    CONSTRAINT avatars_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 20))),
    CONSTRAINT avatars_skin_check CHECK (((skin >= 0) AND (skin <= 5)))
);


--
-- Name: challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    family_id uuid NOT NULL,
    title text NOT NULL,
    unit text DEFAULT 'reps'::text NOT NULL,
    daily_target integer NOT NULL,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT challenges_check CHECK ((ends_on >= starts_on)),
    CONSTRAINT challenges_daily_target_check CHECK (((daily_target >= 1) AND (daily_target <= 10000))),
    CONSTRAINT challenges_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 60))),
    CONSTRAINT challenges_unit_check CHECK (((char_length(unit) >= 1) AND (char_length(unit) <= 20)))
);


--
-- Name: checkins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    goal_id uuid NOT NULL,
    checkin_date date NOT NULL,
    note text,
    duration_minutes integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    strava_activity_id bigint,
    amount integer,
    CONSTRAINT checkins_amount_check CHECK ((amount > 0)),
    CONSTRAINT checkins_duration_minutes_check CHECK ((duration_minutes > 0))
);


--
-- Name: cheers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cheers (
    checkin_id uuid NOT NULL,
    from_user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    seen_at timestamp with time zone
);


--
-- Name: daily_spins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_spins (
    user_id uuid NOT NULL,
    day date NOT NULL,
    prize_kind text NOT NULL,
    amount numeric(8,2) DEFAULT 0 NOT NULL,
    item_id text,
    slice smallint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    n smallint DEFAULT 1 NOT NULL,
    CONSTRAINT daily_spins_n_check CHECK (((n >= 1) AND (n <= 2))),
    CONSTRAINT daily_spins_prize_kind_check CHECK ((prize_kind = ANY (ARRAY['laps'::text, 'tokens'::text, 'boost'::text, 'item'::text, 'jackpot'::text]))),
    CONSTRAINT daily_spins_slice_check CHECK (((slice >= 0) AND (slice <= 8)))
);


--
-- Name: earned_milestones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.earned_milestones (
    user_id uuid NOT NULL,
    code text NOT NULL,
    label text NOT NULL,
    detail text,
    tier text DEFAULT 'small'::text NOT NULL,
    value numeric(12,1),
    earned_at timestamp with time zone DEFAULT now() NOT NULL,
    seen_at timestamp with time zone,
    backfill boolean DEFAULT false NOT NULL,
    earned_on date,
    CONSTRAINT earned_milestones_tier_check CHECK ((tier = ANY (ARRAY['small'::text, 'big'::text])))
);


--
-- Name: equipped; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipped (
    user_id uuid NOT NULL,
    slot text NOT NULL,
    item_id text NOT NULL,
    CONSTRAINT equipped_slot_check CHECK ((slot = ANY (ARRAY['frame'::text, 'banner'::text, 'hat'::text, 'top'::text, 'bottoms'::text, 'shoes'::text, 'extra'::text])))
);


--
-- Name: event_people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_people (
    event_id uuid NOT NULL,
    user_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    result_seconds integer,
    result_note text,
    CONSTRAINT event_people_result_note_check CHECK ((char_length(result_note) <= 280)),
    CONSTRAINT event_people_result_seconds_check CHECK (((result_seconds > 0) AND (result_seconds < 864000)))
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    family_id uuid NOT NULL,
    created_by uuid,
    title text NOT NULL,
    kind text DEFAULT 'race'::text NOT NULL,
    event_date date NOT NULL,
    start_time time without time zone,
    location text,
    distance_mi numeric(6,2),
    link text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT events_distance_mi_check CHECK (((distance_mi > (0)::numeric) AND (distance_mi < (1000)::numeric))),
    CONSTRAINT events_kind_check CHECK ((kind = ANY (ARRAY['race'::text, 'hike'::text, 'ride'::text, 'walk'::text, 'trip'::text, 'other'::text]))),
    CONSTRAINT events_link_check CHECK ((char_length(link) <= 300)),
    CONSTRAINT events_location_check CHECK ((char_length(location) <= 80)),
    CONSTRAINT events_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 80)))
);


--
-- Name: families; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.families (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    invite_code text,
    CONSTRAINT families_invite_code_check CHECK ((invite_code ~ '^[A-HJKMNP-Z2-9]{8}$'::text))
);


--
-- Name: family_journeys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.family_journeys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    family_id uuid NOT NULL,
    title text NOT NULL,
    target_miles integer NOT NULL,
    start_date date NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    start_lat numeric(8,5),
    start_lng numeric(8,5),
    end_lat numeric(8,5),
    end_lng numeric(8,5),
    route_polyline text,
    end_date date,
    reward text,
    CONSTRAINT family_journeys_coordinates CHECK ((((start_lat IS NULL) AND (start_lng IS NULL) AND (end_lat IS NULL) AND (end_lng IS NULL)) OR (((start_lat >= ('-90'::integer)::numeric) AND (start_lat <= (90)::numeric)) AND ((end_lat >= ('-90'::integer)::numeric) AND (end_lat <= (90)::numeric)) AND ((start_lng >= ('-180'::integer)::numeric) AND (start_lng <= (180)::numeric)) AND ((end_lng >= ('-180'::integer)::numeric) AND (end_lng <= (180)::numeric))))),
    CONSTRAINT family_journeys_end_after_start CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT family_journeys_reward_length CHECK (((reward IS NULL) OR ((char_length(reward) >= 2) AND (char_length(reward) <= 80)))),
    CONSTRAINT family_journeys_target_miles_check CHECK (((target_miles >= 1) AND (target_miles <= 100000)))
);


--
-- Name: game_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_state (
    user_id uuid NOT NULL,
    bonus_laps numeric(12,2) DEFAULT 0 NOT NULL,
    last_tick_at timestamp with time zone DEFAULT now() NOT NULL,
    booster_until timestamp with time zone,
    track text DEFAULT 'school'::text NOT NULL,
    taps_day date,
    taps_today integer DEFAULT 0 NOT NULL,
    away_laps numeric(10,2) DEFAULT 0 NOT NULL,
    shades_on date,
    CONSTRAINT game_state_bonus_laps_check CHECK ((bonus_laps >= (0)::numeric)),
    CONSTRAINT game_state_taps_today_check CHECK (((taps_today >= 0) AND (taps_today <= 200))),
    CONSTRAINT game_state_track_check CHECK ((track = ANY (ARRAY['school'::text, 'canyon'::text, 'beach'::text, 'city'::text, 'moon'::text])))
);


--
-- Name: game_upgrades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_upgrades (
    user_id uuid NOT NULL,
    upgrade text NOT NULL,
    level smallint NOT NULL,
    CONSTRAINT game_upgrades_level_check CHECK (((level >= 1) AND (level <= 10))),
    CONSTRAINT game_upgrades_upgrade_check CHECK ((upgrade = ANY (ARRAY['coach'::text, 'pacer'::text, 'shoes'::text, 'water'::text, 'lights'::text])))
);


--
-- Name: goal_pauses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goal_pauses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    goal_id uuid NOT NULL,
    paused_on date NOT NULL,
    resumed_on date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT goal_pauses_check CHECK (((resumed_on IS NULL) OR (resumed_on > paused_on)))
);


--
-- Name: goal_sets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goal_sets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    goal_id uuid NOT NULL,
    set_date date NOT NULL,
    amount integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT goal_sets_amount_check CHECK (((amount >= 1) AND (amount <= 10000)))
);


--
-- Name: goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    category text,
    frequency_per_week integer NOT NULL,
    source text DEFAULT 'custom'::text NOT NULL,
    start_date date NOT NULL,
    end_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    unit text,
    strava_sport_type text,
    kind text DEFAULT 'habit'::text NOT NULL,
    daily_target integer,
    challenge_id uuid,
    CONSTRAINT goals_check CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT goals_daily_target_check CHECK ((((kind = 'count'::text) = (daily_target IS NOT NULL)) AND ((daily_target IS NULL) OR ((daily_target >= 1) AND (daily_target <= 10000))))),
    CONSTRAINT goals_frequency_per_week_check CHECK (((frequency_per_week >= 1) AND (frequency_per_week <= 7))),
    CONSTRAINT goals_kind_check CHECK ((kind = ANY (ARRAY['habit'::text, 'count'::text, 'distance'::text]))),
    CONSTRAINT goals_source_check CHECK ((source = ANY (ARRAY['template'::text, 'custom'::text]))),
    CONSTRAINT goals_strava_sport_type_check CHECK ((strava_sport_type = ANY (ARRAY['Any'::text, 'Run'::text, 'Walk'::text, 'Ride'::text, 'Swim'::text, 'Hike'::text, 'WeightTraining'::text, 'Yoga'::text])))
);


--
-- Name: inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory (
    user_id uuid NOT NULL,
    item_id text NOT NULL,
    qty integer DEFAULT 1 NOT NULL,
    acquired_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_qty_check CHECK ((qty >= 0))
);


--
-- Name: monthly_prize_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_prize_plans (
    family_id uuid NOT NULL,
    month date NOT NULL,
    title text NOT NULL,
    details text,
    set_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monthly_prize_plans_details_check CHECK ((char_length(details) <= 280)),
    CONSTRAINT monthly_prize_plans_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric)),
    CONSTRAINT monthly_prize_plans_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 60)))
);


--
-- Name: monthly_prize_winners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_prize_winners (
    prize_id uuid NOT NULL,
    user_id uuid NOT NULL
);


--
-- Name: monthly_prizes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monthly_prizes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    family_id uuid NOT NULL,
    month date NOT NULL,
    awarded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monthly_prizes_month_check CHECK ((EXTRACT(day FROM month) = (1)::numeric))
);


--
-- Name: perk_cheer_laps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perk_cheer_laps (
    checkin_id uuid NOT NULL,
    from_user_id uuid NOT NULL,
    to_user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: perks_equipped; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perks_equipped (
    user_id uuid NOT NULL,
    slot smallint NOT NULL,
    perk text NOT NULL,
    CONSTRAINT perks_equipped_perk_check CHECK ((perk = ANY (ARRAY['early'::text, 'streak'::text, 'cheer'::text]))),
    CONSTRAINT perks_equipped_slot_check CHECK (((slot >= 0) AND (slot <= 1)))
);


--
-- Name: personal_milestones; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_milestones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    metric text NOT NULL,
    sport text,
    unit text,
    target numeric(10,1) NOT NULL,
    start_date date NOT NULL,
    target_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT personal_milestones_check CHECK (((target_date IS NULL) OR (target_date >= start_date))),
    CONSTRAINT personal_milestones_check1 CHECK (((metric = 'reps'::text) = (unit IS NOT NULL))),
    CONSTRAINT personal_milestones_check2 CHECK (((metric = 'miles'::text) OR (sport IS NULL))),
    CONSTRAINT personal_milestones_metric_check CHECK ((metric = ANY (ARRAY['miles'::text, 'reps'::text]))),
    CONSTRAINT personal_milestones_sport_check CHECK ((sport = ANY (ARRAY['Run'::text, 'Ride'::text, 'Walk'::text]))),
    CONSTRAINT personal_milestones_target_check CHECK (((target > (0)::numeric) AND (target <= (10000000)::numeric))),
    CONSTRAINT personal_milestones_title_check CHECK (((char_length(title) >= 2) AND (char_length(title) <= 80))),
    CONSTRAINT personal_milestones_unit_check CHECK ((char_length(unit) <= 20))
);


--
-- Name: profile_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profile_photos (
    profile_id uuid NOT NULL,
    image bytea NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT profile_photos_image_check CHECK ((octet_length(image) <= 400000))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text NOT NULL,
    avatar_url text,
    family_id uuid,
    timezone text DEFAULT 'America/Denver'::text NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    bio text,
    training_for text,
    favorite_workout text,
    fun_fact text,
    birthday_md text,
    CONSTRAINT profiles_bio_check CHECK ((char_length(bio) <= 160)),
    CONSTRAINT profiles_birthday_md_check CHECK ((birthday_md ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'::text)),
    CONSTRAINT profiles_favorite_workout_check CHECK ((char_length(favorite_workout) <= 80)),
    CONSTRAINT profiles_fun_fact_check CHECK ((char_length(fun_fact) <= 120)),
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text]))),
    CONSTRAINT profiles_training_for_check CHECK ((char_length(training_for) <= 80))
);


--
-- Name: secrets_found; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.secrets_found (
    user_id uuid NOT NULL,
    code text NOT NULL,
    found_at timestamp with time zone DEFAULT now() NOT NULL,
    seen_at timestamp with time zone
);


--
-- Name: store_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_items (
    id text NOT NULL,
    kind text NOT NULL,
    slot text,
    name text NOT NULL,
    blurb text NOT NULL,
    price integer NOT NULL,
    rarity text NOT NULL,
    available_from text,
    available_to text,
    sort integer DEFAULT 100 NOT NULL,
    CONSTRAINT store_items_available_from_check CHECK ((available_from ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'::text)),
    CONSTRAINT store_items_available_to_check CHECK ((available_to ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'::text)),
    CONSTRAINT store_items_check CHECK (((kind = 'booster'::text) = (slot IS NULL))),
    CONSTRAINT store_items_kind_check CHECK ((kind = ANY (ARRAY['frame'::text, 'banner'::text, 'gear'::text, 'booster'::text]))),
    CONSTRAINT store_items_price_check CHECK ((price > 0)),
    CONSTRAINT store_items_rarity_check CHECK ((rarity = ANY (ARRAY['common'::text, 'uncommon'::text, 'rare'::text, 'seasonal'::text]))),
    CONSTRAINT store_items_slot_check CHECK ((slot = ANY (ARRAY['frame'::text, 'banner'::text, 'hat'::text, 'top'::text, 'bottoms'::text, 'shoes'::text, 'extra'::text])))
);


--
-- Name: strava_activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.strava_activities (
    id bigint NOT NULL,
    profile_id uuid NOT NULL,
    name text NOT NULL,
    sport_type text NOT NULL,
    activity_date date NOT NULL,
    distance_m numeric(10,1) DEFAULT 0 NOT NULL,
    moving_time_s integer NOT NULL,
    imported_at timestamp with time zone DEFAULT now() NOT NULL,
    elevation_gain_m numeric(8,1),
    start_time time without time zone,
    average_heartrate numeric(5,1),
    summary_polyline text,
    suffer_score integer,
    start_lat numeric(8,5),
    start_lng numeric(8,5),
    efforts_checked_at timestamp with time zone,
    CONSTRAINT strava_activities_average_heartrate_check CHECK ((average_heartrate > (0)::numeric)),
    CONSTRAINT strava_activities_distance_m_check CHECK ((distance_m >= (0)::numeric)),
    CONSTRAINT strava_activities_elevation_gain_m_check CHECK ((elevation_gain_m >= (0)::numeric)),
    CONSTRAINT strava_activities_moving_time_s_check CHECK ((moving_time_s >= 0)),
    CONSTRAINT strava_activities_start_lat_check CHECK (((start_lat >= ('-90'::integer)::numeric) AND (start_lat <= (90)::numeric))),
    CONSTRAINT strava_activities_start_lng_check CHECK (((start_lng >= ('-180'::integer)::numeric) AND (start_lng <= (180)::numeric))),
    CONSTRAINT strava_activities_suffer_score_check CHECK ((suffer_score >= 0))
);


--
-- Name: strava_best_efforts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.strava_best_efforts (
    activity_id bigint NOT NULL,
    name text NOT NULL,
    elapsed_s integer NOT NULL,
    CONSTRAINT strava_best_efforts_elapsed_s_check CHECK ((elapsed_s > 0)),
    CONSTRAINT strava_best_efforts_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 40)))
);


--
-- Name: strava_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.strava_connections (
    profile_id uuid NOT NULL,
    athlete_id bigint NOT NULL,
    access_token text NOT NULL,
    refresh_token text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    last_synced_at timestamp with time zone,
    connected_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: token_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.token_ledger (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    delta integer NOT NULL,
    source text NOT NULL,
    ref text NOT NULL,
    day date NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT token_ledger_delta_check CHECK ((delta <> 0)),
    CONSTRAINT token_ledger_source_check CHECK ((source = ANY (ARRAY['welcome'::text, 'checkin'::text, 'day_done'::text, 'miles'::text, 'workout'::text, 'reps'::text, 'streak'::text, 'medal'::text, 'cheer'::text, 'plan'::text, 'prize'::text, 'spin'::text, 'secret'::text, 'buy'::text, 'refund'::text, 'upgrade'::text, 'reversal'::text])))
);


--
-- Name: token_ledger_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.token_ledger ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.token_ledger_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: v_goal_monthly_targets; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_goal_monthly_targets AS
 SELECT goal_id,
    month,
    frequency_per_week,
    days_in_month,
    (GREATEST(round((((frequency_per_week * (days_in_month - paused_days)))::numeric / 7.0)), (1)::numeric))::integer AS target
   FROM ( SELECT g.id AS goal_id,
            (m.month_start)::date AS month,
            g.frequency_per_week,
            (EXTRACT(day FROM ((m.month_start + '1 mon'::interval) - '1 day'::interval)))::integer AS days_in_month,
            (COALESCE(( SELECT sum((LEAST(COALESCE(gp.resumed_on, 'infinity'::date), ((m.month_start + '1 mon'::interval))::date) - GREATEST(gp.paused_on, (m.month_start)::date))) AS sum
                   FROM public.goal_pauses gp
                  WHERE ((gp.goal_id = g.id) AND (gp.paused_on < ((m.month_start + '1 mon'::interval))::date) AND (COALESCE(gp.resumed_on, 'infinity'::date) > (m.month_start)::date))), (0)::bigint))::integer AS paused_days
           FROM public.goals g,
            LATERAL generate_series(date_trunc('month'::text, (g.start_date)::timestamp without time zone), date_trunc('month'::text, (COALESCE(g.end_date, CURRENT_DATE))::timestamp without time zone), '1 mon'::interval) m(month_start)) x
  WHERE (paused_days < days_in_month);


--
-- Name: v_strava_activity_metrics; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_strava_activity_metrics AS
 SELECT id,
    profile_id,
    name,
    sport_type,
        CASE
            WHEN (sport_type ~~ '%Run'::text) THEN 'Run'::text
            WHEN (sport_type ~~ '%Ride'::text) THEN 'Ride'::text
            WHEN (sport_type = ANY (ARRAY['Walk'::text, 'Hike'::text])) THEN 'Walk'::text
            WHEN (sport_type ~~ '%Swim'::text) THEN 'Swim'::text
            ELSE sport_type
        END AS sport_group,
    activity_date,
    start_time,
    moving_time_s,
    distance_m,
    (distance_m / 1609.344) AS miles,
    (elevation_gain_m * 3.28084) AS climb_ft,
    average_heartrate,
    suffer_score,
        CASE
            WHEN ((distance_m > (0)::numeric) AND (moving_time_s > 0)) THEN ((distance_m / 1609.344) / ((moving_time_s)::numeric / 3600.0))
            ELSE NULL::numeric
        END AS mph,
        CASE
            WHEN (distance_m > (0)::numeric) THEN ((moving_time_s)::numeric / (distance_m / 1609.344))
            ELSE NULL::numeric
        END AS pace_s_per_mi,
        CASE
            WHEN ((start_lat IS NOT NULL) AND (distance_m > (0)::numeric)) THEN concat_ws('|'::text, sport_type, round(start_lat, 3), round(start_lng, 3), round((distance_m / 804.672)))
            ELSE NULL::text
        END AS route_key
   FROM public.strava_activities a;


--
-- Name: workout_plan_people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workout_plan_people (
    plan_id uuid NOT NULL,
    user_id uuid NOT NULL,
    going boolean NOT NULL,
    answered_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: workout_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workout_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    family_id uuid NOT NULL,
    created_by uuid NOT NULL,
    invitee_id uuid,
    sport text NOT NULL,
    plan_date date NOT NULL,
    start_time time without time zone NOT NULL,
    location text,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workout_plans_check CHECK (((invitee_id IS NULL) OR (invitee_id <> created_by))),
    CONSTRAINT workout_plans_location_check CHECK ((char_length(location) <= 80)),
    CONSTRAINT workout_plans_note_check CHECK ((char_length(note) <= 140)),
    CONSTRAINT workout_plans_sport_check CHECK ((sport = ANY (ARRAY['walk'::text, 'run'::text, 'ride'::text, 'hike'::text, 'swim'::text, 'lift'::text, 'yoga'::text, 'other'::text])))
);


--
-- Name: goal_sports goal_sports_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.goal_sports
    ADD CONSTRAINT goal_sports_pkey PRIMARY KEY (goal_id);


--
-- Name: goal_times goal_times_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.goal_times
    ADD CONSTRAINT goal_times_pkey PRIMARY KEY (goal_id);


--
-- Name: people people_id_key; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.people
    ADD CONSTRAINT people_id_key UNIQUE (id);


--
-- Name: people people_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.people
    ADD CONSTRAINT people_pkey PRIMARY KEY (n);


--
-- Name: routes routes_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.routes
    ADD CONSTRAINT routes_pkey PRIMARY KEY (code);


--
-- Name: routines routines_pkey; Type: CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.routines
    ADD CONSTRAINT routines_pkey PRIMARY KEY (n, slot);


--
-- Name: avatars avatars_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatars
    ADD CONSTRAINT avatars_pkey PRIMARY KEY (user_id);


--
-- Name: challenges challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenges
    ADD CONSTRAINT challenges_pkey PRIMARY KEY (id);


--
-- Name: checkins checkins_goal_id_checkin_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_goal_id_checkin_date_key UNIQUE (goal_id, checkin_date);


--
-- Name: checkins checkins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_pkey PRIMARY KEY (id);


--
-- Name: checkins checkins_strava_activity_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_strava_activity_id_key UNIQUE (strava_activity_id);


--
-- Name: cheers cheers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cheers
    ADD CONSTRAINT cheers_pkey PRIMARY KEY (checkin_id, from_user_id);


--
-- Name: daily_spins daily_spins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_spins
    ADD CONSTRAINT daily_spins_pkey PRIMARY KEY (user_id, day, n);


--
-- Name: earned_milestones earned_milestones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earned_milestones
    ADD CONSTRAINT earned_milestones_pkey PRIMARY KEY (user_id, code);


--
-- Name: equipped equipped_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipped
    ADD CONSTRAINT equipped_pkey PRIMARY KEY (user_id, slot);


--
-- Name: event_people event_people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_people
    ADD CONSTRAINT event_people_pkey PRIMARY KEY (event_id, user_id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: families families_invite_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.families
    ADD CONSTRAINT families_invite_code_key UNIQUE (invite_code);


--
-- Name: families families_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.families
    ADD CONSTRAINT families_pkey PRIMARY KEY (id);


--
-- Name: family_journeys family_journeys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.family_journeys
    ADD CONSTRAINT family_journeys_pkey PRIMARY KEY (id);


--
-- Name: game_state game_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_state
    ADD CONSTRAINT game_state_pkey PRIMARY KEY (user_id);


--
-- Name: game_upgrades game_upgrades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_upgrades
    ADD CONSTRAINT game_upgrades_pkey PRIMARY KEY (user_id, upgrade);


--
-- Name: goal_pauses goal_pauses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_pauses
    ADD CONSTRAINT goal_pauses_pkey PRIMARY KEY (id);


--
-- Name: goal_sets goal_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_sets
    ADD CONSTRAINT goal_sets_pkey PRIMARY KEY (id);


--
-- Name: goals goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_pkey PRIMARY KEY (id);


--
-- Name: inventory inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_pkey PRIMARY KEY (user_id, item_id);


--
-- Name: monthly_prize_plans monthly_prize_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_plans
    ADD CONSTRAINT monthly_prize_plans_pkey PRIMARY KEY (family_id, month);


--
-- Name: monthly_prize_winners monthly_prize_winners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_winners
    ADD CONSTRAINT monthly_prize_winners_pkey PRIMARY KEY (prize_id, user_id);


--
-- Name: monthly_prizes monthly_prizes_family_id_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prizes
    ADD CONSTRAINT monthly_prizes_family_id_month_key UNIQUE (family_id, month);


--
-- Name: monthly_prizes monthly_prizes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prizes
    ADD CONSTRAINT monthly_prizes_pkey PRIMARY KEY (id);


--
-- Name: perk_cheer_laps perk_cheer_laps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perk_cheer_laps
    ADD CONSTRAINT perk_cheer_laps_pkey PRIMARY KEY (checkin_id, from_user_id);


--
-- Name: perks_equipped perks_equipped_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perks_equipped
    ADD CONSTRAINT perks_equipped_pkey PRIMARY KEY (user_id, slot);


--
-- Name: perks_equipped perks_equipped_user_id_perk_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perks_equipped
    ADD CONSTRAINT perks_equipped_user_id_perk_key UNIQUE (user_id, perk);


--
-- Name: personal_milestones personal_milestones_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_milestones
    ADD CONSTRAINT personal_milestones_pkey PRIMARY KEY (id);


--
-- Name: profile_photos profile_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profile_photos
    ADD CONSTRAINT profile_photos_pkey PRIMARY KEY (profile_id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: secrets_found secrets_found_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.secrets_found
    ADD CONSTRAINT secrets_found_pkey PRIMARY KEY (user_id, code);


--
-- Name: store_items store_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_items
    ADD CONSTRAINT store_items_pkey PRIMARY KEY (id);


--
-- Name: strava_activities strava_activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_activities
    ADD CONSTRAINT strava_activities_pkey PRIMARY KEY (id);


--
-- Name: strava_best_efforts strava_best_efforts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_best_efforts
    ADD CONSTRAINT strava_best_efforts_pkey PRIMARY KEY (activity_id, name);


--
-- Name: strava_connections strava_connections_athlete_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_connections
    ADD CONSTRAINT strava_connections_athlete_id_key UNIQUE (athlete_id);


--
-- Name: strava_connections strava_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_connections
    ADD CONSTRAINT strava_connections_pkey PRIMARY KEY (profile_id);


--
-- Name: token_ledger token_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_ledger
    ADD CONSTRAINT token_ledger_pkey PRIMARY KEY (id);


--
-- Name: token_ledger token_ledger_user_id_source_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_ledger
    ADD CONSTRAINT token_ledger_user_id_source_ref_key UNIQUE (user_id, source, ref);


--
-- Name: workout_plan_people workout_plan_people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plan_people
    ADD CONSTRAINT workout_plan_people_pkey PRIMARY KEY (plan_id, user_id);


--
-- Name: workout_plans workout_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plans
    ADD CONSTRAINT workout_plans_pkey PRIMARY KEY (id);


--
-- Name: challenges_family; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX challenges_family ON public.challenges USING btree (family_id, ends_on);


--
-- Name: cheers_from_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cheers_from_user ON public.cheers USING btree (from_user_id);


--
-- Name: earned_milestones_recent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX earned_milestones_recent ON public.earned_milestones USING btree (earned_at);


--
-- Name: event_people_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_people_user ON public.event_people USING btree (user_id);


--
-- Name: events_family_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_family_date ON public.events USING btree (family_id, event_date);


--
-- Name: goal_pauses_one_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX goal_pauses_one_open ON public.goal_pauses USING btree (goal_id) WHERE (resumed_on IS NULL);


--
-- Name: goal_sets_goal_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX goal_sets_goal_day ON public.goal_sets USING btree (goal_id, set_date);


--
-- Name: goals_one_per_challenge; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX goals_one_per_challenge ON public.goals USING btree (challenge_id, user_id) WHERE (challenge_id IS NOT NULL);


--
-- Name: personal_milestones_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_milestones_user ON public.personal_milestones USING btree (user_id);


--
-- Name: profiles_family_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX profiles_family_id_idx ON public.profiles USING btree (family_id);


--
-- Name: strava_best_efforts_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX strava_best_efforts_name ON public.strava_best_efforts USING btree (name, elapsed_s);


--
-- Name: token_ledger_user_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX token_ledger_user_day ON public.token_ledger USING btree (user_id, day);


--
-- Name: workout_plan_people_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workout_plan_people_user ON public.workout_plan_people USING btree (user_id);


--
-- Name: workout_plans_family_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workout_plans_family_date ON public.workout_plans USING btree (family_id, plan_date);


--
-- Name: goal_sports goal_sports_goal_id_fkey; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.goal_sports
    ADD CONSTRAINT goal_sports_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE CASCADE;


--
-- Name: goal_times goal_times_goal_id_fkey; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.goal_times
    ADD CONSTRAINT goal_times_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE CASCADE;


--
-- Name: people people_id_fkey; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.people
    ADD CONSTRAINT people_id_fkey FOREIGN KEY (id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: routines routines_n_fkey; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.routines
    ADD CONSTRAINT routines_n_fkey FOREIGN KEY (n) REFERENCES demo.people(n);


--
-- Name: routines routines_route_fkey; Type: FK CONSTRAINT; Schema: demo; Owner: -
--

ALTER TABLE ONLY demo.routines
    ADD CONSTRAINT routines_route_fkey FOREIGN KEY (route) REFERENCES demo.routes(code);


--
-- Name: avatars avatars_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.avatars
    ADD CONSTRAINT avatars_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: challenges challenges_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenges
    ADD CONSTRAINT challenges_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: challenges challenges_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.challenges
    ADD CONSTRAINT challenges_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: checkins checkins_goal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE CASCADE;


--
-- Name: checkins checkins_strava_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkins
    ADD CONSTRAINT checkins_strava_activity_id_fkey FOREIGN KEY (strava_activity_id) REFERENCES public.strava_activities(id) ON DELETE SET NULL;


--
-- Name: cheers cheers_checkin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cheers
    ADD CONSTRAINT cheers_checkin_id_fkey FOREIGN KEY (checkin_id) REFERENCES public.checkins(id) ON DELETE CASCADE;


--
-- Name: cheers cheers_from_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cheers
    ADD CONSTRAINT cheers_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: daily_spins daily_spins_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_spins
    ADD CONSTRAINT daily_spins_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.store_items(id);


--
-- Name: daily_spins daily_spins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_spins
    ADD CONSTRAINT daily_spins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: earned_milestones earned_milestones_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earned_milestones
    ADD CONSTRAINT earned_milestones_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: equipped equipped_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipped
    ADD CONSTRAINT equipped_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: event_people event_people_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_people
    ADD CONSTRAINT event_people_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;


--
-- Name: event_people event_people_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_people
    ADD CONSTRAINT event_people_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: events events_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: events events_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: families families_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.families
    ADD CONSTRAINT families_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: family_journeys family_journeys_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.family_journeys
    ADD CONSTRAINT family_journeys_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: family_journeys family_journeys_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.family_journeys
    ADD CONSTRAINT family_journeys_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: game_state game_state_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_state
    ADD CONSTRAINT game_state_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: game_upgrades game_upgrades_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_upgrades
    ADD CONSTRAINT game_upgrades_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: goal_pauses goal_pauses_goal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_pauses
    ADD CONSTRAINT goal_pauses_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE CASCADE;


--
-- Name: goal_sets goal_sets_goal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goal_sets
    ADD CONSTRAINT goal_sets_goal_id_fkey FOREIGN KEY (goal_id) REFERENCES public.goals(id) ON DELETE CASCADE;


--
-- Name: goals goals_challenge_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_challenge_id_fkey FOREIGN KEY (challenge_id) REFERENCES public.challenges(id) ON DELETE SET NULL;


--
-- Name: goals goals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: inventory inventory_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.store_items(id);


--
-- Name: inventory inventory_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: monthly_prize_plans monthly_prize_plans_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_plans
    ADD CONSTRAINT monthly_prize_plans_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: monthly_prize_plans monthly_prize_plans_set_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_plans
    ADD CONSTRAINT monthly_prize_plans_set_by_fkey FOREIGN KEY (set_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: monthly_prize_winners monthly_prize_winners_prize_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_winners
    ADD CONSTRAINT monthly_prize_winners_prize_id_fkey FOREIGN KEY (prize_id) REFERENCES public.monthly_prizes(id) ON DELETE CASCADE;


--
-- Name: monthly_prize_winners monthly_prize_winners_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prize_winners
    ADD CONSTRAINT monthly_prize_winners_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: monthly_prizes monthly_prizes_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monthly_prizes
    ADD CONSTRAINT monthly_prizes_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: perk_cheer_laps perk_cheer_laps_checkin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perk_cheer_laps
    ADD CONSTRAINT perk_cheer_laps_checkin_id_fkey FOREIGN KEY (checkin_id) REFERENCES public.checkins(id) ON DELETE CASCADE;


--
-- Name: perk_cheer_laps perk_cheer_laps_from_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perk_cheer_laps
    ADD CONSTRAINT perk_cheer_laps_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: perk_cheer_laps perk_cheer_laps_to_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perk_cheer_laps
    ADD CONSTRAINT perk_cheer_laps_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: perks_equipped perks_equipped_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perks_equipped
    ADD CONSTRAINT perks_equipped_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: personal_milestones personal_milestones_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_milestones
    ADD CONSTRAINT personal_milestones_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: profile_photos profile_photos_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profile_photos
    ADD CONSTRAINT profile_photos_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: profiles profiles_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: secrets_found secrets_found_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.secrets_found
    ADD CONSTRAINT secrets_found_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: strava_activities strava_activities_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_activities
    ADD CONSTRAINT strava_activities_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: strava_best_efforts strava_best_efforts_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_best_efforts
    ADD CONSTRAINT strava_best_efforts_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.strava_activities(id) ON DELETE CASCADE;


--
-- Name: strava_connections strava_connections_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.strava_connections
    ADD CONSTRAINT strava_connections_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: token_ledger token_ledger_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_ledger
    ADD CONSTRAINT token_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: workout_plan_people workout_plan_people_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plan_people
    ADD CONSTRAINT workout_plan_people_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.workout_plans(id) ON DELETE CASCADE;


--
-- Name: workout_plan_people workout_plan_people_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plan_people
    ADD CONSTRAINT workout_plan_people_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: workout_plans workout_plans_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plans
    ADD CONSTRAINT workout_plans_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: workout_plans workout_plans_family_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plans
    ADD CONSTRAINT workout_plans_family_id_fkey FOREIGN KEY (family_id) REFERENCES public.families(id) ON DELETE CASCADE;


--
-- Name: workout_plans workout_plans_invitee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workout_plans
    ADD CONSTRAINT workout_plans_invitee_id_fkey FOREIGN KEY (invitee_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: avatars; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.avatars ENABLE ROW LEVEL SECURITY;

--
-- Name: challenges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;

--
-- Name: checkins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;

--
-- Name: cheers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cheers ENABLE ROW LEVEL SECURITY;

--
-- Name: daily_spins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.daily_spins ENABLE ROW LEVEL SECURITY;

--
-- Name: earned_milestones; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.earned_milestones ENABLE ROW LEVEL SECURITY;

--
-- Name: equipped; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.equipped ENABLE ROW LEVEL SECURITY;

--
-- Name: event_people; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_people ENABLE ROW LEVEL SECURITY;

--
-- Name: events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

--
-- Name: families; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;

--
-- Name: family_journeys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.family_journeys ENABLE ROW LEVEL SECURITY;

--
-- Name: game_state; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_state ENABLE ROW LEVEL SECURITY;

--
-- Name: game_upgrades; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_upgrades ENABLE ROW LEVEL SECURITY;

--
-- Name: goal_pauses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.goal_pauses ENABLE ROW LEVEL SECURITY;

--
-- Name: goal_sets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.goal_sets ENABLE ROW LEVEL SECURITY;

--
-- Name: goals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;

--
-- Name: monthly_prize_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.monthly_prize_plans ENABLE ROW LEVEL SECURITY;

--
-- Name: monthly_prize_winners; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.monthly_prize_winners ENABLE ROW LEVEL SECURITY;

--
-- Name: monthly_prizes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.monthly_prizes ENABLE ROW LEVEL SECURITY;

--
-- Name: perk_cheer_laps; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perk_cheer_laps ENABLE ROW LEVEL SECURITY;

--
-- Name: perks_equipped; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perks_equipped ENABLE ROW LEVEL SECURITY;

--
-- Name: personal_milestones; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.personal_milestones ENABLE ROW LEVEL SECURITY;

--
-- Name: profile_photos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profile_photos ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: secrets_found; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.secrets_found ENABLE ROW LEVEL SECURITY;

--
-- Name: store_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_items ENABLE ROW LEVEL SECURITY;

--
-- Name: strava_activities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.strava_activities ENABLE ROW LEVEL SECURITY;

--
-- Name: strava_best_efforts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.strava_best_efforts ENABLE ROW LEVEL SECURITY;

--
-- Name: strava_connections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.strava_connections ENABLE ROW LEVEL SECURITY;

--
-- Name: token_ledger; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.token_ledger ENABLE ROW LEVEL SECURITY;

--
-- Name: workout_plan_people; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workout_plan_people ENABLE ROW LEVEL SECURITY;

--
-- Name: workout_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workout_plans ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict 45MBIU7auB6bH67bKna2ZlOOKH8wrMzCEe3La6pvf8s6XublL9tUGw3Gif0JBMO

