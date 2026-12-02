-- 19_accounts.sql: let people sign up, start a family, and join one with an invite link.
-- Run once in Supabase > SQL Editor BEFORE deploying the sign-up version. Deletes nothing.
--
--   families.invite_code   8 letters and digits (no 0, O, 1, I, L), shared as /join/<code>.
--                          Anyone with the link can join, so an admin can make a new one at any
--                          time (the old link stops working). Filled in by the app the first time
--                          an admin opens the Family page; NULL until then.
--   profiles               unchanged. A new person gets a profile when they start or join a
--                          family (app/actions.ts createFamily, joinFamily). One family per person.
--
-- Whoever starts a family is its first admin (role 'admin', and families.created_by).

BEGIN;

ALTER TABLE public.families
    ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE
    CHECK (invite_code ~ '^[A-HJKMNP-Z2-9]{8}$');

-- Family pages look people up by family; Postgres doesn't index foreign keys on its own.
CREATE INDEX IF NOT EXISTS profiles_family_id_idx ON public.profiles (family_id);

COMMIT;

-- Check: one row per family, invite_code still empty.
SELECT f.name, f.invite_code, count(p.id) AS people
FROM public.families f
LEFT JOIN public.profiles p ON p.family_id = f.id
GROUP BY f.id, f.name, f.invite_code
ORDER BY f.name;
