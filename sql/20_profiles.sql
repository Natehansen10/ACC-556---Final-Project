-- 20_profiles.sql: profile photos and a short "about me". Run once in Supabase > SQL Editor
-- BEFORE deploying the profile version. Deletes nothing.
--
--   profile_photos   one small square photo per person (512 x 512 JPEG, made in the browser,
--                    about 40 to 80 KB). Kept in the database, not a storage bucket, so there is
--                    no extra service or key to set up, and the family-only rule is the same SQL
--                    check as everything else. 30 people is a couple of megabytes.
--   profiles.avatar_url  set to /api/photo/<id>?v=<time> when a photo is saved, NULL when removed.
--                    The ?v= part changes with each new photo, so browsers can cache it forever.
--   profiles.bio and three short prompts: what you're training for, favorite workout, a fun fact.
--   profiles.birthday_md  month and day only ('07-14'), no year. Optional.

BEGIN;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS bio              TEXT CHECK (char_length(bio) <= 160),
    ADD COLUMN IF NOT EXISTS training_for     TEXT CHECK (char_length(training_for) <= 80),
    ADD COLUMN IF NOT EXISTS favorite_workout TEXT CHECK (char_length(favorite_workout) <= 80),
    ADD COLUMN IF NOT EXISTS fun_fact         TEXT CHECK (char_length(fun_fact) <= 120),
    ADD COLUMN IF NOT EXISTS birthday_md      TEXT CHECK (birthday_md ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');

CREATE TABLE IF NOT EXISTS public.profile_photos (
    profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    image      BYTEA NOT NULL CHECK (octet_length(image) <= 400000),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Same lock-down as 03_lock_down_api.sql: only the app's server reads it.
ALTER TABLE public.profile_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_photos FROM anon, authenticated;

COMMIT;

SELECT column_name, data_type FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name = 'profile_photos'
       OR (table_name = 'profiles' AND column_name IN ('bio', 'training_for', 'favorite_workout', 'fun_fact', 'birthday_md')))
ORDER BY table_name, ordinal_position;
