-- Family Health Tracker. 22: races and big days, milestones, and earned celebrations (run after 21).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the milestones PR).
--
-- WHAT IT ADDS
--   events               one row per big day on the calendar: a race, a hike, a trip.
--                        Anyone in the family can add one.
--   event_people         who is in (the "I'm in" button), and each person's result afterward.
--                        A linking table between events and profiles; composite primary key.
--                        result_seconds = finish time (1:52:30 = 6750). The result belongs to the
--                        person, not the event, so a family 10K holds everyone's time.
--   personal_milestones  a number you're working toward: "1,000 miles this year",
--                        "10,000 pushups". metric = 'miles' or 'reps'. Progress is never stored:
--                        it is the SUM of Strava distance (or logged sets) since start_date.
--   earned_milestones    one row per milestone a person has earned, built-in ("500 lifetime
--                        miles") or personal. The app adds rows when it sees a total cross a line.
--                        seen_at NULL = not celebrated yet: the celebration plays the next time that
--                        person opens Today, once. backfill = earned before this feature existed,
--                        so it goes in the trophy case quietly instead of setting off 20
--                        celebrations on day one.

BEGIN;

CREATE TABLE IF NOT EXISTS public.events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id   UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
    created_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
    kind        TEXT NOT NULL DEFAULT 'race' CHECK (kind IN ('race', 'hike', 'ride', 'walk', 'trip', 'other')),
    event_date  DATE NOT NULL,
    start_time  TIME,                                    -- local clock time, optional
    location    TEXT CHECK (char_length(location) <= 80),
    distance_mi NUMERIC(6,2) CHECK (distance_mi > 0 AND distance_mi < 1000),
    link        TEXT CHECK (char_length(link) <= 300),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_family_date ON public.events (family_id, event_date);

CREATE TABLE IF NOT EXISTS public.event_people (
    event_id       UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    joined_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    result_seconds INTEGER CHECK (result_seconds > 0 AND result_seconds < 864000),
    result_note    TEXT CHECK (char_length(result_note) <= 280),
    PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS event_people_user ON public.event_people (user_id);

CREATE TABLE IF NOT EXISTS public.personal_milestones (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
    metric      TEXT NOT NULL CHECK (metric IN ('miles', 'reps')),
    sport       TEXT CHECK (sport IN ('Run', 'Ride', 'Walk')),   -- miles only; NULL = run, ride, walk, and hike together
    unit        TEXT CHECK (char_length(unit) <= 20),             -- reps only: counts sets of your goals with this unit
    target      NUMERIC(10,1) NOT NULL CHECK (target > 0 AND target <= 10000000),
    start_date  DATE NOT NULL,
    target_date DATE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (target_date IS NULL OR target_date >= start_date),
    CHECK ((metric = 'reps') = (unit IS NOT NULL)),
    CHECK (metric = 'miles' OR sport IS NULL)
);
CREATE INDEX IF NOT EXISTS personal_milestones_user ON public.personal_milestones (user_id);

CREATE TABLE IF NOT EXISTS public.earned_milestones (
    user_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code      TEXT NOT NULL,                       -- 'miles:1000', 'reps:pushups:10000', 'race:<id>', 'pm:<id>'
    label     TEXT NOT NULL,                       -- what the badge says, fixed when earned
    detail    TEXT,                                -- the fun line under it
    tier      TEXT NOT NULL DEFAULT 'small' CHECK (tier IN ('small', 'big')),
    value     NUMERIC(12,1),
    earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at   TIMESTAMPTZ,
    backfill  BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (user_id, code)
);
CREATE INDEX IF NOT EXISTS earned_milestones_recent ON public.earned_milestones (earned_at);

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.events              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_people        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.earned_milestones   ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.events, public.event_people, public.personal_milestones, public.earned_milestones
FROM anon, authenticated;

COMMIT;

-- Check: the four tables exist and the API can't read them.
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT') AS api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('events', 'event_people', 'personal_milestones', 'earned_milestones')
ORDER BY c.relname;
