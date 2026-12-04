import "server-only";
import { connection } from "next/server";
import type postgres from "postgres";
import { sql } from "./db";
import { gameReady } from "./tokens";

// The lap game (sql/26). Two counters that never mix:
//   real laps = your Strava miles on foot x 4.02 (a 400 m track). Worked out every time from
//               strava_activities, never stored, so it can't drift from the real miles.
//   game laps = bonus_laps in game_state: idle laps from upgrades, taps, spins, boosters.
//               Game laps pay nothing. They unlock tracks and place you on the family track.
//
// All the math runs on the server. On open, tick() adds rate x hours since the last tick
// (capped, so coming back every day matters) and saves. The browser only animates.

export const LAPS_PER_MILE = 1609.344 / 400; // 4.02
export const TAP_LAPS = 0.02;
export const TAPS_PER_DAY = 200;
export const BASE_RATE = 1; // laps an hour with no upgrades, so the runner always moves

export type UpgradeId = "coach" | "pacer" | "shoes" | "water" | "lights";
export const UPGRADES: { id: UpgradeId; name: string; effect: (lvl: number) => string; base: number; max: number }[] = [
  { id: "coach", name: "Coach", effect: (l) => `+${2 * l} laps an hour`, base: 150, max: 5 },
  { id: "pacer", name: "Pacer", effect: (l) => `+${3 * l} laps an hour`, base: 400, max: 5 },
  { id: "shoes", name: "Racing shoes", effect: (l) => `+${10 * l}% speed`, base: 300, max: 5 },
  { id: "water", name: "Water station", effect: (l) => `+${5 * l}% speed`, base: 250, max: 5 },
  { id: "lights", name: "Track lights", effect: (l) => `Away cap ${8 + l} hours`, base: 800, max: 4 },
];
export const upgradeCost = (base: number, nextLevel: number) => Math.round((base * 1.6 ** (nextLevel - 1)) / 10) * 10;

export type TrackId = "school" | "canyon" | "beach" | "city" | "moon";
export const TRACKS: { id: TrackId; name: string; at: number }[] = [
  { id: "school", name: "School track", at: 0 },
  { id: "canyon", name: "Canyon trail", at: 100 },
  { id: "beach", name: "Beach boardwalk", at: 300 },
  { id: "city", name: "City at night", at: 700 },
  { id: "moon", name: "The Moon", at: 1500 },
];
export const unlockedTracks = (laps: number) => TRACKS.filter((t) => laps >= t.at).map((t) => t.id);

export type Levels = Partial<Record<UpgradeId, number>>;

export function ratePerHour(lv: Levels): number {
  const flat = BASE_RATE + 2 * (lv.coach ?? 0) + 3 * (lv.pacer ?? 0);
  return flat * (1 + 0.1 * (lv.shoes ?? 0) + 0.05 * (lv.water ?? 0));
}
export const awayCapHours = (lv: Levels) => 8 + (lv.lights ?? 0);

export type GameState = {
  bonus_laps: number;
  last_tick_at: string;
  booster_until: string | null;
  track: TrackId;
  taps_today: number; // already reset to 0 on a new day
  away_laps: number; // what the last open added ("While you were gone")
  shades_on: string | null;
  levels: Levels;
  rate: number; // laps an hour right now (booster included)
  boosted: boolean;
};

async function levelsIn(q: postgres.Sql | postgres.TransactionSql, userId: string): Promise<Levels> {
  const rows = await q<{ upgrade: UpgradeId; level: number }[]>`
    SELECT upgrade, level FROM public.game_upgrades WHERE user_id = ${userId}
  `;
  return Object.fromEntries(rows.map((r) => [r.upgrade, r.level]));
}

// Count the idle laps since the last tick, save them, and return the new state.
// Inside a transaction with the person's lock, so two tabs can't double-count.
export async function tickIn(tx: postgres.TransactionSql, userId: string, today: string): Promise<GameState> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${"game:" + userId}))`;
  await tx`INSERT INTO public.game_state (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`;
  const [s] = await tx<{ bonus_laps: number; last_tick_at: Date; booster_until: Date | null; track: TrackId; taps_day: string | null; taps_today: number; shades_on: string | null }[]>`
    SELECT bonus_laps::float8 AS bonus_laps, last_tick_at, booster_until, track, taps_day::text, taps_today, shades_on::text
    FROM public.game_state WHERE user_id = ${userId}
  `;
  const levels = await levelsIn(tx, userId);
  const now = Date.now();
  const capMs = awayCapHours(levels) * 3600_000;
  const from = Math.max(s.last_tick_at.getTime(), now - capMs);
  const elapsedH = Math.max(0, now - from) / 3600_000;
  // The booster doubles the part of that time it covered.
  const boostEnd = s.booster_until?.getTime() ?? 0;
  const boostedH = Math.max(0, Math.min(now, boostEnd) - from) / 3600_000;
  const base = ratePerHour(levels);
  const gained = Math.round(base * (elapsedH + boostedH) * 100) / 100;
  // Only a real gap is "while you were gone"; a quick reload keeps the last number.
  const away = now - s.last_tick_at.getTime() > 30 * 60_000 ? gained : null;

  const [saved] = await tx<{ bonus_laps: number; away_laps: number }[]>`
    UPDATE public.game_state
    SET bonus_laps = bonus_laps + ${gained},
        last_tick_at = now(),
        away_laps = COALESCE(${away}, away_laps),
        taps_day = ${today}, taps_today = CASE WHEN taps_day = ${today}::date THEN taps_today ELSE 0 END
    WHERE user_id = ${userId}
    RETURNING bonus_laps::float8 AS bonus_laps, away_laps::float8 AS away_laps
  `;
  const boosted = boostEnd > now;
  return {
    bonus_laps: saved.bonus_laps,
    last_tick_at: new Date(now).toISOString(),
    booster_until: s.booster_until ? s.booster_until.toISOString() : null,
    track: s.track,
    taps_today: s.taps_day === today ? s.taps_today : 0,
    away_laps: saved.away_laps,
    shades_on: s.shades_on,
    levels,
    rate: base * (boosted ? 2 : 1),
    boosted,
  };
}

export async function tick(userId: string, today: string): Promise<GameState | null> {
  if (!(await gameReady())) return null;
  return sql.begin((tx) => tickIn(tx, userId, today));
}

// Real laps: every foot mile on Strava, all time.
export async function getRealLaps(userId: string): Promise<number> {
  await connection();
  const [row] = await sql<{ m: number }[]>`
    SELECT COALESCE(SUM(distance_m), 0)::float8 AS m
    FROM public.strava_activities
    WHERE profile_id = ${userId} AND sport_type IN ('Run', 'TrailRun', 'VirtualRun', 'Walk', 'Hike')
  `;
  return Math.floor((row?.m ?? 0) / 400);
}

// The family track: everyone's runner, game laps, and look.
export type Runner = { id: string; first_name: string; bonus_laps: number; rate: number; is_me: boolean };

export async function getFamilyRunners(familyId: string, meId: string): Promise<Runner[]> {
  if (!(await gameReady())) return [];
  const rows = await sql<{ id: string; first_name: string; bonus_laps: number; levels: Levels | null; booster_until: Date | null }[]>`
    SELECT p.id, split_part(p.full_name, ' ', 1) AS first_name,
           COALESCE(gs.bonus_laps, 0)::float8 AS bonus_laps, gs.booster_until,
           (SELECT jsonb_object_agg(u.upgrade, u.level) FROM public.game_upgrades u WHERE u.user_id = p.id) AS levels
    FROM public.profiles p
    LEFT JOIN public.game_state gs ON gs.user_id = p.id
    WHERE p.family_id = ${familyId}
    ORDER BY COALESCE(gs.bonus_laps, 0) DESC, p.full_name
  `;
  return rows.map((r) => ({
    id: r.id,
    first_name: r.first_name,
    bonus_laps: r.bonus_laps,
    rate: ratePerHour(r.levels ?? {}) * (r.booster_until && r.booster_until.getTime() > Date.now() ? 2 : 1),
    is_me: r.id === meId,
  }));
}

// ---------------------------------------------------------------------------------------------
// The daily spin. 8 slices; the server picks and saves the result BEFORE the wheel moves.
// ---------------------------------------------------------------------------------------------
export type SpinSlice = { kind: "laps" | "tokens" | "boost" | "item"; label: string; weight: number; amount: () => number };
export const SLICES: SpinSlice[] = [
  { kind: "laps", label: "2 laps", weight: 20, amount: () => 1 + Math.floor(Math.random() * 3) },
  { kind: "tokens", label: "15 tokens", weight: 15, amount: () => 10 + Math.floor(Math.random() * 11) },
  { kind: "boost", label: "2x hour", weight: 15, amount: () => 1 },
  { kind: "laps", label: "1 lap", weight: 20, amount: () => 1 + Math.floor(Math.random() * 3) },
  { kind: "tokens", label: "25 tokens", weight: 15, amount: () => 15 + Math.floor(Math.random() * 11) },
  { kind: "laps", label: "10 laps", weight: 10, amount: () => 10 },
  { kind: "tokens", label: "50 tokens", weight: 4, amount: () => 50 },
  { kind: "item", label: "Store item", weight: 1, amount: () => 0 },
];

export function pickSlice(): number {
  const total = SLICES.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < SLICES.length; i++) {
    r -= SLICES[i].weight;
    if (r < 0) return i;
  }
  return 0;
}

export type SpinResult = { slice: number; kind: SpinSlice["kind"]; amount: number; item_name: string | null };

export async function getTodaySpin(userId: string, today: string): Promise<SpinResult | null> {
  if (!(await gameReady())) return null;
  const [row] = await sql<SpinResult[]>`
    SELECT ds.slice, ds.prize_kind AS kind, ds.amount::float8 AS amount, si.name AS item_name
    FROM public.daily_spins ds LEFT JOIN public.store_items si ON si.id = ds.item_id
    WHERE ds.user_id = ${userId} AND ds.day = ${today}
  `;
  return row ?? null;
}

// You can spin once you've checked in at least one goal today.
export async function canSpinToday(userId: string, today: string): Promise<boolean> {
  const [row] = await sql<{ ok: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
                   WHERE g.user_id = ${userId} AND c.checkin_date = ${today}) AS ok
  `;
  return row?.ok ?? false;
}
