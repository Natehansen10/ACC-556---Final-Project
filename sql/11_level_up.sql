-- ACC 556: Family Health Tracker. 11: cheers, richer Strava, and the family journey (run after 08).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE NEW VERSION: the app reads the new tables and columns.
--
-- WHAT IT ADDS
--   cheers            one row per "person A cheered check-in B". A linking table between
--                     profiles and checkins. Composite primary key (checkin_id, from_user_id),
--                     so you can cheer a check-in once. seen_at = when the owner tapped "Thanks"
--                     (NULL = they haven't seen it yet).
--   strava_activities four more columns per activity: elevation gain, the time of day it started,
--                     average heart rate, and the route line. All optional (NULL when Strava
--                     doesn't send them). They depend on the activity, so they belong here (3NF).
--   family_journeys   one row per shared distance goal ("Walk to the coast: 750 miles"). The
--                     newest row is the family's current journey. Progress is never stored:
--                     it is the SUM of everyone's Strava distance since start_date.

BEGIN;

-- ============================================================
-- 1. CHEERS
-- ============================================================
-- ON DELETE CASCADE: undoing a check-in (or deleting its goal) removes its cheers with it.
CREATE TABLE IF NOT EXISTS public.cheers (
    checkin_id   UUID NOT NULL REFERENCES public.checkins(id) ON DELETE CASCADE,
    from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at      TIMESTAMPTZ,
    PRIMARY KEY (checkin_id, from_user_id)
);

-- "Who cheered me?" looks cheers up by check-in (the primary key covers that).
-- "Who did I cheer?" looks them up by sender, so that gets its own index.
CREATE INDEX IF NOT EXISTS cheers_from_user ON public.cheers (from_user_id);

-- ============================================================
-- 2. RICHER STRAVA
-- ============================================================
ALTER TABLE public.strava_activities
    ADD COLUMN IF NOT EXISTS elevation_gain_m  NUMERIC(8,1) CHECK (elevation_gain_m >= 0),
    ADD COLUMN IF NOT EXISTS start_time        TIME,              -- local clock time it started
    ADD COLUMN IF NOT EXISTS average_heartrate NUMERIC(5,1) CHECK (average_heartrate > 0),
    ADD COLUMN IF NOT EXISTS summary_polyline  TEXT;              -- the route, in Google's encoded format

-- ============================================================
-- 3. THE FAMILY JOURNEY
-- ============================================================
CREATE TABLE IF NOT EXISTS public.family_journeys (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id    UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    target_miles INTEGER NOT NULL CHECK (target_miles BETWEEN 1 AND 100000),
    start_date   DATE NOT NULL,
    created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.cheers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_journeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cheers, public.family_journeys FROM anon, authenticated;

COMMIT;

-- Check: the new tables and columns exist.
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name IN ('cheers', 'family_journeys')
       OR column_name IN ('elevation_gain_m', 'start_time', 'average_heartrate', 'summary_polyline'))
ORDER BY table_name, ordinal_position;
