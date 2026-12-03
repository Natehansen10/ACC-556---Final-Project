-- Family Health Tracker. 21: goal kinds, rep counts, and family challenges (run after 14).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS skips what is already there.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the pushup challenge PR).
--
-- WHAT IT ADDS
--   goals.kind          'habit'    = the goals you have today: one tap = done for the day.
--                       'count'    = a number of reps a day ("100 pushups"). Logged in sets.
--                       'distance' = a total by a date ("1,000 miles by Dec 31"). Used by a later PR.
--                       Every existing goal becomes 'habit', so nothing about them changes.
--   goals.daily_target  for a count goal: reps a day (100). NULL for the other kinds.
--   goals.challenge_id  set when the goal was made by joining a family challenge.
--   goal_sets           one row per set you log ("+25 pushups"). The sets of one day add up to
--                       the day's total. A count goal's check-in is created the moment the day's
--                       total reaches daily_target, and removed if an undo takes it back under.
--                       So "a check-in row = the day is done" stays true for every kind of goal,
--                       and the leaderboard, streaks, prize, cheers, and Pulse need no changes.
--   checkins.amount     the day's total on a count goal's check-in (100, 125...). NULL for habits.
--   challenges          one row per family challenge ("December Pushups: 100 a day").
--                       Joining one creates a count goal for you with challenge_id set.

BEGIN;

-- ============================================================
-- 1. CHALLENGES (before goals.challenge_id, which points at it)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.challenges (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id    UUID NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
    title        TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 60),
    unit         TEXT NOT NULL DEFAULT 'reps' CHECK (char_length(unit) BETWEEN 1 AND 20),
    daily_target INTEGER NOT NULL CHECK (daily_target BETWEEN 1 AND 10000),
    starts_on    DATE NOT NULL,
    ends_on      DATE NOT NULL,
    created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS challenges_family ON public.challenges (family_id, ends_on);

-- ============================================================
-- 2. GOAL KINDS
-- ============================================================
ALTER TABLE public.goals
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'habit',
    ADD COLUMN IF NOT EXISTS daily_target INTEGER,
    ADD COLUMN IF NOT EXISTS challenge_id UUID REFERENCES public.challenges(id) ON DELETE SET NULL;

-- Named constraints, added only if missing, so a re-run doesn't fail.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goals_kind_check') THEN
        ALTER TABLE public.goals
            ADD CONSTRAINT goals_kind_check CHECK (kind IN ('habit', 'count', 'distance'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goals_daily_target_check') THEN
        -- A count goal needs reps a day; the other kinds have none.
        ALTER TABLE public.goals
            ADD CONSTRAINT goals_daily_target_check
            CHECK ((kind = 'count') = (daily_target IS NOT NULL)
                   AND (daily_target IS NULL OR daily_target BETWEEN 1 AND 10000));
    END IF;
END $$;

-- You can join a challenge once. (A partial unique index: only goals made by a challenge.)
CREATE UNIQUE INDEX IF NOT EXISTS goals_one_per_challenge
    ON public.goals (challenge_id, user_id) WHERE challenge_id IS NOT NULL;

-- ============================================================
-- 3. SETS AND AMOUNTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.goal_sets (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id    UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
    set_date   DATE NOT NULL,
    amount     INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 10000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS goal_sets_goal_day ON public.goal_sets (goal_id, set_date);

ALTER TABLE public.checkins
    ADD COLUMN IF NOT EXISTS amount INTEGER CHECK (amount > 0);

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_sets  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.challenges, public.goal_sets FROM anon, authenticated;

COMMIT;

-- Check: every existing goal is a habit, and the new tables are closed to the API.
SELECT kind, COUNT(*) AS goals FROM public.goals GROUP BY kind;

SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT') AS api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('challenges', 'goal_sets')
ORDER BY c.relname;
