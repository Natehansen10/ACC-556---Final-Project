-- ACC 556: Family Health Tracker. 13: a map for the family journey (run after 11).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- Author: Nate Hansen
--
-- The app works before AND after this runs. Before: journeys are a name and a number of miles,
-- drawn as a plain trail. After: a journey picked on the map also saves where it starts, where
-- it ends, and the road between them, and the Volume page draws it on a real map.
--
-- WHAT IT ADDS (all optional: a journey typed in by hand leaves them NULL)
--   start_lat, start_lng   where the journey starts (latitude and longitude, in degrees)
--   end_lat, end_lng       where it ends
--   route_polyline         the road between the two, in Google's encoded polyline format
--                          (the same format Strava uses for activity routes). NULL = straight line.
-- The CHECK makes the four coordinates all-or-nothing and keeps them on the globe.

ALTER TABLE public.family_journeys
    ADD COLUMN IF NOT EXISTS start_lat      NUMERIC(8,5),
    ADD COLUMN IF NOT EXISTS start_lng      NUMERIC(8,5),
    ADD COLUMN IF NOT EXISTS end_lat        NUMERIC(8,5),
    ADD COLUMN IF NOT EXISTS end_lng        NUMERIC(8,5),
    ADD COLUMN IF NOT EXISTS route_polyline TEXT;

DO $$
BEGIN
    ALTER TABLE public.family_journeys
        ADD CONSTRAINT family_journeys_coordinates CHECK (
            (start_lat IS NULL AND start_lng IS NULL AND end_lat IS NULL AND end_lng IS NULL)
            OR (start_lat BETWEEN -90 AND 90 AND end_lat BETWEEN -90 AND 90
                AND start_lng BETWEEN -180 AND 180 AND end_lng BETWEEN -180 AND 180)
        );
EXCEPTION WHEN duplicate_object THEN NULL;   -- already added on an earlier run
END $$;

-- Check: the five new columns exist.
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'family_journeys'
ORDER BY ordinal_position;
