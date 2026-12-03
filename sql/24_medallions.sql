-- Family Health Tracker. 24: medallions, earned automatically (run after 23).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the medallions PR).
--
-- WHAT IT ADDS
--   earned_milestones.earned_on   the day it was really earned: the date of the run, ride, or
--                                 streak day that crossed the line. Medallions earned from old
--                                 history show their real date ("Oct 12"), not the day this shipped.
--                                 earned_at stays the moment the app noticed.
--   strava_best_efforts           Strava's fastest stretches inside a run ("1 mile" in 7:42,
--                                 "5k" in 24:10). One row per run per distance. Only Strava's
--                                 single-activity endpoint returns these, one request per run, so
--                                 new runs are checked as they sync and old runs a few at a time
--                                 each night, fastest runs first.
--   strava_activities.efforts_checked_at   when a run's best efforts were read. NULL = not yet.
--
-- 3NF NOTE: a best effort belongs to one activity (activity_id), and the distance name is part of
-- the key, so nothing about the activity is copied here. ON DELETE CASCADE: a run deleted on
-- Strava takes its efforts with it.

BEGIN;

ALTER TABLE public.earned_milestones
    ADD COLUMN IF NOT EXISTS earned_on DATE;

CREATE TABLE IF NOT EXISTS public.strava_best_efforts (
    activity_id BIGINT  NOT NULL REFERENCES public.strava_activities(id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),  -- '1 mile', '5k', ...
    elapsed_s   INTEGER NOT NULL CHECK (elapsed_s > 0),
    PRIMARY KEY (activity_id, name)
);
CREATE INDEX IF NOT EXISTS strava_best_efforts_name ON public.strava_best_efforts (name, elapsed_s);

ALTER TABLE public.strava_activities
    ADD COLUMN IF NOT EXISTS efforts_checked_at TIMESTAMPTZ;

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.strava_best_efforts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.strava_best_efforts FROM anon, authenticated;

COMMIT;

-- Check: the new column and table exist, and the API can't read the table.
SELECT 'earned_milestones.earned_on' AS item,
       EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'earned_milestones' AND column_name = 'earned_on') AS ok
UNION ALL
SELECT 'strava_activities.efforts_checked_at',
       EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'strava_activities' AND column_name = 'efforts_checked_at')
UNION ALL
SELECT 'strava_best_efforts locked from the API',
       NOT has_table_privilege('anon', 'public.strava_best_efforts', 'SELECT');
