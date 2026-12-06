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
--   Part 4, gear. A new "bottoms" slot (everyone starts in free charcoal shorts) and 11 store items:
--     beanie, visor, hoodie, family jersey, shorts in olive, red, slate and sand, trail shoes,
--     headphones and a cape.
--   Part 5, game depth.
--     perks_equipped   the perks each person wears (one slot; a second at 1,000 game laps). Perks
--                      are earned, never bought, and worked out from the real tables by the app.
--     perk_cheer_laps  one row per cheer that paid Cheerleader laps, so a cheer pays once.
--     game_upgrades    levels now go to 10.
--     daily_spins      a 9th slice (the jackpot) and n, so a 7-day streak can earn a bonus spin.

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

-- Part 4: the bottoms slot and new gear ------------------------------------------------------
ALTER TABLE public.store_items DROP CONSTRAINT IF EXISTS store_items_slot_check;
ALTER TABLE public.store_items ADD CONSTRAINT store_items_slot_check
    CHECK (slot IN ('frame', 'banner', 'hat', 'top', 'bottoms', 'shoes', 'extra'));
ALTER TABLE public.equipped DROP CONSTRAINT IF EXISTS equipped_slot_check;
ALTER TABLE public.equipped ADD CONSTRAINT equipped_slot_check
    CHECK (slot IN ('frame', 'banner', 'hat', 'top', 'bottoms', 'shoes', 'extra'));

INSERT INTO public.store_items (id, kind, slot, name, blurb, price, rarity, available_from, available_to, sort) VALUES
    ('shorts-olive',     'gear', 'bottoms', 'Olive shorts',     'Split shorts in olive.',                  150, 'common',   NULL, NULL, 31),
    ('shorts-heart',     'gear', 'bottoms', 'Red shorts',       'Split shorts in heart red.',              150, 'common',   NULL, NULL, 32),
    ('shorts-slate',     'gear', 'bottoms', 'Slate shorts',     'Split shorts in slate.',                  150, 'common',   NULL, NULL, 33),
    ('shorts-sand',      'gear', 'bottoms', 'Sand shorts',      'Split shorts in sand.',                   150, 'common',   NULL, NULL, 34),
    ('hat-visor',        'gear', 'hat',     'Visor',            'Sun out of your eyes, hair free.',        250, 'common',   NULL, NULL, 35),
    ('hat-beanie',       'gear', 'hat',     'Beanie',           'For cold mornings. Pom-pom included.',    300, 'common',   NULL, NULL, 36),
    ('shoes-trail',      'gear', 'shoes',   'Trail shoes',      'Lugged soles for the canyon.',            450, 'uncommon', NULL, NULL, 72),
    ('top-hoodie',       'gear', 'top',     'Hoodie',           'Warm-up layer, hood down.',               500, 'uncommon', NULL, NULL, 76),
    ('extra-headphones', 'gear', 'extra',   'Headphones',       'Your playlist, your pace.',               550, 'uncommon', NULL, NULL, 77),
    ('top-jersey',       'gear', 'top',     'Family jersey',    'Number 1, because family.',               650, 'uncommon', NULL, NULL, 78),
    ('extra-cape',       'gear', 'extra',   'Cape',             'It ripples when you run.',               1500, 'rare',     NULL, NULL, 105)
ON CONFLICT (id) DO UPDATE
SET kind = EXCLUDED.kind, slot = EXCLUDED.slot, name = EXCLUDED.name, blurb = EXCLUDED.blurb,
    price = EXCLUDED.price, rarity = EXCLUDED.rarity, available_from = EXCLUDED.available_from,
    available_to = EXCLUDED.available_to, sort = EXCLUDED.sort;

-- Part 5: perks, upgrade levels to 10, the jackpot and the bonus spin --------------------------
CREATE TABLE IF NOT EXISTS public.perks_equipped (
    user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    slot     SMALLINT NOT NULL CHECK (slot BETWEEN 0 AND 1),
    perk     TEXT NOT NULL CHECK (perk IN ('early', 'streak', 'cheer')),
    PRIMARY KEY (user_id, slot),
    UNIQUE (user_id, perk)
);

CREATE TABLE IF NOT EXISTS public.perk_cheer_laps (
    checkin_id    UUID NOT NULL REFERENCES public.checkins(id) ON DELETE CASCADE,
    from_user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    to_user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (checkin_id, from_user_id)
);

ALTER TABLE public.game_upgrades DROP CONSTRAINT IF EXISTS game_upgrades_level_check;
ALTER TABLE public.game_upgrades ADD CONSTRAINT game_upgrades_level_check CHECK (level BETWEEN 1 AND 10);

ALTER TABLE public.daily_spins DROP CONSTRAINT IF EXISTS daily_spins_slice_check;
ALTER TABLE public.daily_spins ADD CONSTRAINT daily_spins_slice_check CHECK (slice BETWEEN 0 AND 8);
ALTER TABLE public.daily_spins DROP CONSTRAINT IF EXISTS daily_spins_prize_kind_check;
ALTER TABLE public.daily_spins ADD CONSTRAINT daily_spins_prize_kind_check
    CHECK (prize_kind IN ('laps', 'tokens', 'boost', 'item', 'jackpot'));
ALTER TABLE public.daily_spins ADD COLUMN IF NOT EXISTS n SMALLINT NOT NULL DEFAULT 1 CHECK (n BETWEEN 1 AND 2);
DO $$
BEGIN
    -- The key was (user_id, day): one spin a day. Now (user_id, day, n): the bonus spin is n = 2.
    IF NOT EXISTS (
        SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
        WHERE i.indrelid = 'public.daily_spins'::regclass AND i.indisprimary AND a.attname = 'n'
    ) THEN
        ALTER TABLE public.daily_spins DROP CONSTRAINT daily_spins_pkey;
        ALTER TABLE public.daily_spins ADD PRIMARY KEY (user_id, day, n);
    END IF;
END $$;

-- Same lock-down as the other game tables: only the app's server can read these.
ALTER TABLE public.perks_equipped  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perk_cheer_laps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.perks_equipped, public.perk_cheer_laps FROM anon, authenticated;

COMMIT;

-- Check: the new columns exist.
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'avatars'
  AND column_name IN ('build', 'height', 'eyes', 'mouth', 'brows', 'freckles', 'name')
ORDER BY 1;   -- expect 7 rows

SELECT count(*) AS store_items FROM public.store_items;   -- expect 26

-- Check: the new tables are locked to the app's server (api_can_read should be false).
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled, has_table_privilege('anon', c.oid, 'SELECT') AS api_can_read
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('perks_equipped', 'perk_cheer_laps')
ORDER BY 1;
