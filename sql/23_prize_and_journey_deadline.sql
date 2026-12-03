-- Family Health Tracker. 23: name the monthly prize, and give a journey a finish date and a reward
-- (run after 22). Adds to the schema; deletes nothing. Safe to re-run.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the prize card PR).
--
-- WHAT IT ADDS
--   monthly_prize_plans  what this month's prize IS ("Dinner out, winner picks"), set by a family
--                        admin before or during the month. One row per family per month.
--                        Kept apart from monthly_prizes on purpose: a monthly_prizes row still
--                        means "this month was awarded and closed", unchanged, so nothing that
--                        reads it today has to change.
--   family_journeys      two optional columns: end_date (finish by) and reward (what the family
--                        gets for making it in time). Old journeys keep NULL and look the same.

BEGIN;

CREATE TABLE IF NOT EXISTS public.monthly_prize_plans (
    family_id  UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
    month      DATE NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    title      TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
    details    TEXT CHECK (char_length(details) <= 280),
    set_by     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (family_id, month)
);

ALTER TABLE public.family_journeys
    ADD COLUMN IF NOT EXISTS end_date DATE,
    ADD COLUMN IF NOT EXISTS reward   TEXT;

DO $$
BEGIN
    ALTER TABLE public.family_journeys
        ADD CONSTRAINT family_journeys_end_after_start CHECK (end_date IS NULL OR end_date >= start_date);
EXCEPTION WHEN duplicate_object THEN NULL;   -- already added on an earlier run
END $$;

DO $$
BEGIN
    ALTER TABLE public.family_journeys
        ADD CONSTRAINT family_journeys_reward_length CHECK (reward IS NULL OR char_length(reward) BETWEEN 2 AND 80);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read this table.
ALTER TABLE public.monthly_prize_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.monthly_prize_plans FROM anon, authenticated;

COMMIT;

-- Check: the table is locked down, and the two journey columns exist.
SELECT 'monthly_prize_plans' AS what,
       c.relrowsecurity::text AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT')::text AS api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'monthly_prize_plans'
UNION ALL
SELECT 'family_journeys.' || column_name, data_type, NULL
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'family_journeys' AND column_name IN ('end_date', 'reward');
