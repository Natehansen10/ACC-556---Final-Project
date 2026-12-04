-- Family Health Tracker. 26: the game layer (run after 25).
-- Adds to the schema; deletes nothing. Safe to re-run: IF NOT EXISTS / ON CONFLICT skip what is there.
-- Author: Nate Hansen
--
-- RUN THIS BEFORE DEPLOYING THE VERSION THAT READS IT (the game layer PR). Until it runs, the app
-- hides the coin and the Play page shows one line, so nothing breaks.
--
-- THE ONE RULE: real numbers and game numbers never mix. Nothing here is read by the leaderboard,
-- the prize, Journeys, or medallions. The game only READS the real tables (check-ins, Strava,
-- cheers, medallions) to decide what to pay; it never writes to them.
--
-- WHAT IT ADDS
--   token_ledger    every token earned or spent, one row each. Never updated or deleted: a mistake
--                   or an undone check-in is fixed with a 'reversal' row. Balance = SUM(delta).
--                   UNIQUE (user_id, source, ref) means the same thing can never pay twice.
--   store_items     what the store sells. Seeded below. The art lives in the app's code under id.
--   inventory       what each person owns. qty counts boosters; everything else is 1.
--   equipped        what each person is wearing, one item per slot.
--   avatars         each person's character: skin, hair, hair color, face.
--   game_state      each person's runner: bonus (game) laps, when it was last counted, the
--                   chosen track, the booster, and today's taps.
--   game_upgrades   each person's lap upgrades and their level. The laps-per-hour rate is
--                   worked out from these levels, never stored.
--   daily_spins     one row per person per day: what the wheel landed on (picked by the server
--                   before the wheel moves).
--   secrets_found   easter eggs each person found. Kept apart from earned_milestones on purpose,
--                   so secrets never show up as real medallions.

BEGIN;

CREATE TABLE IF NOT EXISTS public.token_ledger (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    delta       INTEGER NOT NULL CHECK (delta <> 0),
    source      TEXT NOT NULL CHECK (source IN (
                    'welcome', 'checkin', 'day_done', 'miles', 'workout', 'reps', 'streak',
                    'medal', 'cheer', 'plan', 'prize', 'spin', 'secret',
                    'buy', 'refund', 'upgrade', 'reversal')),
    ref         TEXT NOT NULL,                      -- what caused it: a check-in id, a date, an item...
    day         DATE NOT NULL,                      -- the person's local day it counts for (caps)
    note        TEXT,                               -- the line shown in "How you earned it"
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, source, ref)
);
CREATE INDEX IF NOT EXISTS token_ledger_user_day ON public.token_ledger (user_id, day);

CREATE TABLE IF NOT EXISTS public.store_items (
    id             TEXT PRIMARY KEY,                -- 'frame-olive'; also the art's key in the code
    kind           TEXT NOT NULL CHECK (kind IN ('frame', 'banner', 'gear', 'booster')),
    slot           TEXT CHECK (slot IN ('frame', 'banner', 'hat', 'top', 'shoes', 'extra')),
    name           TEXT NOT NULL,
    blurb          TEXT NOT NULL,
    price          INTEGER NOT NULL CHECK (price > 0),
    rarity         TEXT NOT NULL CHECK (rarity IN ('common', 'uncommon', 'rare', 'seasonal')),
    available_from TEXT CHECK (available_from ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),  -- 'MM-DD', yearly
    available_to   TEXT CHECK (available_to   ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
    sort           INTEGER NOT NULL DEFAULT 100,
    CHECK ((kind = 'booster') = (slot IS NULL))
);

CREATE TABLE IF NOT EXISTS public.inventory (
    user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    item_id      TEXT NOT NULL REFERENCES public.store_items(id),
    qty          INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 0),
    acquired_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS public.equipped (
    user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    slot     TEXT NOT NULL CHECK (slot IN ('frame', 'banner', 'hat', 'top', 'shoes', 'extra')),
    item_id  TEXT NOT NULL,                         -- a store item id, or a free basic ('top-tee-olive')
    PRIMARY KEY (user_id, slot)
);

CREATE TABLE IF NOT EXISTS public.avatars (
    user_id     UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    skin        SMALLINT NOT NULL DEFAULT 2 CHECK (skin BETWEEN 0 AND 5),
    hair        SMALLINT NOT NULL DEFAULT 0 CHECK (hair BETWEEN 0 AND 7),
    hair_color  SMALLINT NOT NULL DEFAULT 1 CHECK (hair_color BETWEEN 0 AND 5),
    face        SMALLINT NOT NULL DEFAULT 0 CHECK (face BETWEEN 0 AND 4),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.game_state (
    user_id        UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    bonus_laps     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (bonus_laps >= 0),
    last_tick_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    booster_until  TIMESTAMPTZ,
    track          TEXT NOT NULL DEFAULT 'school' CHECK (track IN ('school', 'canyon', 'beach', 'city', 'moon')),
    taps_day       DATE,
    taps_today     INTEGER NOT NULL DEFAULT 0 CHECK (taps_today BETWEEN 0 AND 200),
    away_laps      NUMERIC(10,2) NOT NULL DEFAULT 0,  -- laps counted at the last open, for "while you were gone"
    shades_on      DATE                              -- the day the Konami code was entered
);

CREATE TABLE IF NOT EXISTS public.game_upgrades (
    user_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    upgrade  TEXT NOT NULL CHECK (upgrade IN ('coach', 'pacer', 'shoes', 'water', 'lights')),
    level    SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 5),
    PRIMARY KEY (user_id, upgrade)
);

CREATE TABLE IF NOT EXISTS public.daily_spins (
    user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    day          DATE NOT NULL,
    prize_kind   TEXT NOT NULL CHECK (prize_kind IN ('laps', 'tokens', 'boost', 'item')),
    amount       NUMERIC(8,2) NOT NULL DEFAULT 0,
    item_id      TEXT REFERENCES public.store_items(id),
    slice        SMALLINT NOT NULL CHECK (slice BETWEEN 0 AND 7),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS public.secrets_found (
    user_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code      TEXT NOT NULL,                        -- 'early-bird', 'konami', 'perfect-week'...
    found_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at   TIMESTAMPTZ,
    PRIMARY KEY (user_id, code)
);

-- The launch catalog. Prices in tokens. Seasonal items show only between available_from and
-- available_to each year. Re-running updates names and prices without touching what people own.
INSERT INTO public.store_items (id, kind, slot, name, blurb, price, rarity, available_from, available_to, sort) VALUES
    ('frame-olive',     'frame',   'frame',  'Olive ring',         'A ring around your face.',                 150, 'common',   NULL,    NULL,    10),
    ('hat-headband',    'gear',    'hat',    'Headband',           'For your character and your runner.',      200, 'common',   NULL,    NULL,    20),
    ('hat-cap',         'gear',    'hat',    'Cap',                'For your character and your runner.',      250, 'common',   NULL,    NULL,    30),
    ('banner-contours', 'banner',  'banner', 'Contour lines',      'A banner for the top of your page.',       300, 'common',   NULL,    NULL,    40),
    ('banner-shippo',   'banner',  'banner', 'Shippo rings',       'A banner. The rings stand for harmony.',   300, 'common',   NULL,    NULL,    50),
    ('frame-heart',     'frame',   'frame',  'Heart frame',        'A heart-red ring around your face.',       400, 'uncommon', NULL,    NULL,    60),
    ('shoes-flats',     'gear',    'shoes',  'Racing flats',       'Light, fast, and a little loud.',          400, 'uncommon', NULL,    NULL,    70),
    ('top-singlet',     'gear',    'top',    'Race singlet',       'A bib number for every day.',              450, 'uncommon', NULL,    NULL,    75),
    ('banner-dunes',    'banner',  'banner', 'Dunes at dusk',      'A banner for the top of your page.',       500, 'uncommon', NULL,    NULL,    80),
    ('frame-laurel',    'frame',   'frame',  'Ochre laurel',       'A laurel around your face.',               600, 'uncommon', NULL,    NULL,    90),
    ('top-sweater',     'gear',    'top',    'Christmas sweater',  'December only.',                           800, 'seasonal', '12-01', '12-31', 95),
    ('hat-pumpkin',     'gear',    'hat',    'Pumpkin hat',        'October only.',                            600, 'seasonal', '10-01', '10-31', 96),
    ('banner-sunburst', 'banner',  'banner', 'Sunburst',           'A rare banner for the top of your page.', 1200, 'rare',     NULL,    NULL,   100),
    ('frame-gilded',    'frame',   'frame',  'Gilded rim',         'The rarest frame in the store.',          3000, 'rare',     NULL,    NULL,   110),
    ('boost-2x',        'booster', NULL,     '2x speed, 8 hours',  'Your runner laps twice as fast.',          120, 'common',   NULL,    NULL,   120)
ON CONFLICT (id) DO UPDATE
SET kind = EXCLUDED.kind, slot = EXCLUDED.slot, name = EXCLUDED.name, blurb = EXCLUDED.blurb,
    price = EXCLUDED.price, rarity = EXCLUDED.rarity, available_from = EXCLUDED.available_from,
    available_to = EXCLUDED.available_to, sort = EXCLUDED.sort;

-- Same lock-down as 03_lock_down_api.sql: only the app's server can read these tables.
ALTER TABLE public.token_ledger  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipped      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avatars       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_state    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_upgrades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_spins   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.secrets_found ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.token_ledger, public.store_items, public.inventory, public.equipped,
              public.avatars, public.game_state, public.game_upgrades, public.daily_spins,
              public.secrets_found
FROM anon, authenticated;

COMMIT;

-- Check: every table exists, the API can't read them, and the store has its 15 items.
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       has_table_privilege('anon', c.oid, 'SELECT') AS api_can_read
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('token_ledger', 'store_items', 'inventory', 'equipped', 'avatars',
                    'game_state', 'game_upgrades', 'daily_spins', 'secrets_found')
ORDER BY 1;

SELECT count(*) AS store_items FROM public.store_items;   -- expect 15
