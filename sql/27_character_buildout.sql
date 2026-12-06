-- Family Health Tracker. 27: the character buildout (run after 26).
-- Adds to the schema; deletes nothing. Safe to re-run.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE MERGING THE CHARACTER BUILDOUT PR. The new app reads these columns.
--
-- WHAT IT ADDS
--   Part 2, character details. avatars gains:
--     build      0 = Build A, 1 = Build B
--     height     0 = kid, 1 = teen, 2 = adult (the head stays the same size; the body scales)
--     eyes       0-5, mouth 0-5, brows 0-3, freckles on/off (these replace the old single "face")
--     name       the character's own name, up to 20 characters (optional)
--   Existing faces are copied into eyes and mouth so nobody's character changes.

BEGIN;

-- Part 2: character details -------------------------------------------------------------------
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS build    SMALLINT NOT NULL DEFAULT 0 CHECK (build BETWEEN 0 AND 1);
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS height   SMALLINT NOT NULL DEFAULT 2 CHECK (height BETWEEN 0 AND 2);
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS eyes     SMALLINT CHECK (eyes BETWEEN 0 AND 5);
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS mouth    SMALLINT CHECK (mouth BETWEEN 0 AND 5);
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS brows    SMALLINT NOT NULL DEFAULT 0 CHECK (brows BETWEEN 0 AND 3);
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS freckles BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.avatars ADD COLUMN IF NOT EXISTS name     TEXT CHECK (char_length(name) BETWEEN 1 AND 20);

-- Old faces: 0 Smile, 1 Grin, 2 Calm, 3 Wow, 4 Wink. Only fills rows not yet split.
UPDATE public.avatars
SET eyes  = CASE face WHEN 3 THEN 2 WHEN 4 THEN 4 ELSE 0 END,
    mouth = CASE face WHEN 1 THEN 1 WHEN 2 THEN 2 WHEN 3 THEN 3 ELSE 0 END
WHERE eyes IS NULL OR mouth IS NULL;

UPDATE public.avatars SET eyes = 0 WHERE eyes IS NULL;
UPDATE public.avatars SET mouth = 0 WHERE mouth IS NULL;
ALTER TABLE public.avatars ALTER COLUMN eyes  SET DEFAULT 0;
ALTER TABLE public.avatars ALTER COLUMN mouth SET DEFAULT 0;
ALTER TABLE public.avatars ALTER COLUMN eyes  SET NOT NULL;
ALTER TABLE public.avatars ALTER COLUMN mouth SET NOT NULL;

COMMIT;

-- Check: the new columns exist.
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'avatars'
  AND column_name IN ('build', 'height', 'eyes', 'mouth', 'brows', 'freckles', 'name')
ORDER BY 1;   -- expect 7 rows
