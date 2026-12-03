-- Family Health Tracker. 25: plan a workout together, and tap to join (run after 23).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- (24 is saved for automatic medallions. The two can run in either order.)
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the workout plans PR).
--
-- WHAT IT ADDS
--   workout_plans        one row per planned workout: "Walk, Sat 8:00 AM, Kiwanis Park".
--                        invitee_id NULL = the whole family is invited and anyone can join.
--                        invitee_id set  = one-on-one: only the planner and that one person
--                        see it. Plans are in-app only: nothing is emailed or pushed.
--   workout_plan_people  each person's answer. A linking table between plans and profiles;
--                        composite primary key. going = true is "I'm in", false is
--                        "Can't make it". No row = hasn't answered. The planner is added as
--                        going when the plan is made.
--
-- Old plans are never deleted by the app; Today only reads plans from today on.

BEGIN;

CREATE TABLE IF NOT EXISTS public.workout_plans (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id   UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
    created_by  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    invitee_id  UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    sport       TEXT NOT NULL CHECK (sport IN ('walk', 'run', 'ride', 'hike', 'swim', 'lift', 'yoga', 'other')),
    plan_date   DATE NOT NULL,
    start_time  TIME NOT NULL,                           -- local clock time
    location    TEXT CHECK (char_length(location) <= 80),
    note        TEXT CHECK (char_length(note) <= 140),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (invitee_id IS NULL OR invitee_id <> created_by)
);
CREATE INDEX IF NOT EXISTS workout_plans_family_date ON public.workout_plans (family_id, plan_date);

CREATE TABLE IF NOT EXISTS public.workout_plan_people (
    plan_id     UUID NOT NULL REFERENCES public.workout_plans(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    going       BOOLEAN NOT NULL,
    answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (plan_id, user_id)
);
CREATE INDEX IF NOT EXISTS workout_plan_people_user ON public.workout_plan_people (user_id);

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.workout_plans       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_plan_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workout_plans, public.workout_plan_people FROM anon, authenticated;

COMMIT;

-- Check: both tables exist and the API can't read them.
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT') AS api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('workout_plans', 'workout_plan_people')
ORDER BY c.relname;
