"use server";

import { revalidatePath } from "next/cache";
import { getCurrentMember } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { sql } from "@/lib/db";
import {
  BONUS_SPIN_STREAK,
  SLICES,
  TAPS_PER_DAY,
  TAP_LAPS,
  TRACKS,
  UPGRADES,
  canSpinToday,
  pickSlice,
  tickIn,
  unlockedTracks,
  upgradeCost,
  type TrackId,
  type UpgradeId,
} from "@/lib/game";
import { FREE_GEAR } from "@/components/game/art";
import type { Look } from "@/lib/store";
import { PERKS, SECOND_SLOT_AT, earnedPerksIn, streaksIn, type PerkId } from "@/lib/perks";
import { CLIENT_SECRETS, SECRETS } from "@/lib/secrets";
import { RATES, balanceIn, gameReady, payOnce, settleQuietly } from "@/lib/tokens";

// Every game action (sql/26). Each one checks who you are, does its work in one transaction
// with your lock held, and checks your balance INSIDE that transaction, so two taps can't spend
// the same tokens twice. Nothing here writes to a real table.

export type GameResult = { ok: boolean; message: string; data?: Record<string, unknown> };

class GameError extends Error {}
const SIGNED_OUT: GameResult = { ok: false, message: "Please sign in again." };
const READ_ONLY: GameResult = { ok: false, message: READ_ONLY_MESSAGE };
const NOT_READY: GameResult = { ok: false, message: "The game isn't switched on yet." };

function done(message: string, data?: Record<string, unknown>): GameResult {
  revalidatePath("/", "layout");
  return { ok: true, message, data };
}
function failed(err: unknown): GameResult {
  if (err instanceof GameError) return { ok: false, message: err.message };
  console.error(err);
  return { ok: false, message: "Something went wrong. Please try again." };
}

async function me() {
  const m = await getCurrentMember();
  if (!m) return null;
  if (!(await gameReady())) return "not-ready" as const;
  return m;
}

// ---------------------------------------------------------------------------------------------
// The daily spin: the server picks, pays, and saves the slice; the wheel then animates to it.
// ---------------------------------------------------------------------------------------------
export async function spin(): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  try {
    if (!(await canSpinToday(m.id, m.today))) throw new GameError("Check in a goal first, then spin.");
    const result = await sql.begin(async (tx) => {
      await tickIn(tx, m.id, m.today);
      const [done] = await tx<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM public.daily_spins WHERE user_id = ${m.id} AND day = ${m.today}`;
      const n = (done?.n ?? 0) + 1;
      // A second spin the same day is the bonus spin: it takes a 7-day streak (sql/27).
      if (n > 2) throw new GameError("That's all your spins today. Come back tomorrow.");
      if (n === 2 && (await streaksIn(tx, m.id, m.today)).active < BONUS_SPIN_STREAK) {
        throw new GameError("You already spun today. Come back tomorrow.");
      }
      const ref = n === 1 ? m.today : `${m.today}#bonus`;
      const note = n === 1 ? "Daily spin" : "Bonus spin";
      const slice = pickSlice();
      const s = SLICES[slice];
      let kind: string = s.kind;
      let amount = s.amount();
      let itemId: string | null = null;
      let itemName: string | null = null;
      if (s.kind === "laps") {
        await tx`UPDATE public.game_state SET bonus_laps = bonus_laps + ${amount} WHERE user_id = ${m.id}`;
      } else if (s.kind === "tokens" || s.kind === "jackpot") {
        await payOnce(tx, { userId: m.id, delta: amount, source: "spin", ref, day: m.today, note: s.kind === "jackpot" ? `${note}: jackpot` : note });
      } else if (s.kind === "boost") {
        await tx`
          UPDATE public.game_state
          SET booster_until = GREATEST(COALESCE(booster_until, now()), now()) + INTERVAL '1 hour'
          WHERE user_id = ${m.id}
        `;
      } else {
        // A store item you don't own yet (commons and uncommons only); 50 tokens if you own them all.
        const [item] = await tx<{ id: string; name: string }[]>`
          SELECT si.id, si.name FROM public.store_items si
          WHERE si.rarity IN ('common', 'uncommon') AND si.kind <> 'booster'
            AND NOT EXISTS (SELECT 1 FROM public.inventory i WHERE i.user_id = ${m.id} AND i.item_id = si.id)
          ORDER BY random() LIMIT 1
        `;
        if (item) {
          itemId = item.id;
          itemName = item.name;
          await tx`INSERT INTO public.inventory (user_id, item_id) VALUES (${m.id}, ${item.id}) ON CONFLICT DO NOTHING`;
        } else {
          kind = "tokens";
          amount = 50;
          await payOnce(tx, { userId: m.id, delta: 50, source: "spin", ref, day: m.today, note });
        }
      }
      await tx`
        INSERT INTO public.daily_spins (user_id, day, n, prize_kind, amount, item_id, slice)
        VALUES (${m.id}, ${m.today}, ${n}, ${kind}, ${amount}, ${itemId}, ${slice})
      `;
      return { slice, kind, amount, item_name: itemName, n };
    });
    // No revalidate here: the wheel refreshes the page when it stops, so the coins fly then.
    return { ok: true, message: "Spun.", data: result };
  } catch (err) {
    return failed(err);
  }
}

// Perks (sql/27): put an earned perk in a slot, or take it out. One slot; two from 1,000 game laps.
export async function setPerk(perk: string, on: boolean): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!PERKS.some((p) => p.id === perk)) return { ok: false, message: "Unknown perk." };
  try {
    await sql.begin(async (tx) => {
      // Count laps at the old rate first, so a change only applies from now on.
      const state = await tickIn(tx, m.id, m.today);
      if (!on) {
        await tx`DELETE FROM public.perks_equipped WHERE user_id = ${m.id} AND perk = ${perk}`;
        return;
      }
      const earned = await earnedPerksIn(tx, m.id, m.today);
      if (!earned.has(perk as PerkId)) throw new GameError("Earn it first.");
      if (state.perks.includes(perk as PerkId)) return;
      const slots = state.bonus_laps >= SECOND_SLOT_AT ? 2 : 1;
      if (state.perks.length >= slots) {
        throw new GameError(slots === 1 ? "One perk at a time until 1,000 game laps. Take one off first." : "Both slots are full. Take one off first.");
      }
      const [free] = await tx<{ slot: number }[]>`
        SELECT s AS slot FROM generate_series(0, 1) s
        WHERE NOT EXISTS (SELECT 1 FROM public.perks_equipped WHERE user_id = ${m.id} AND slot = s)
        ORDER BY s LIMIT 1
      `;
      await tx`INSERT INTO public.perks_equipped (user_id, slot, perk) VALUES (${m.id}, ${free.slot}, ${perk})`;
    });
    revalidatePath("/play");
    return done(on ? "Perk on." : "Perk off.");
  } catch (err) {
    return failed(err);
  }
}

// ---------------------------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------------------------
export async function buyItem(itemId: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (typeof itemId !== "string" || itemId.length > 40) return { ok: false, message: "Item not found." };
  try {
    const out = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${"tokens:" + m.id}))`;
      const [item] = await tx<{ id: string; name: string; price: number; kind: string; slot: string | null }[]>`
        SELECT id, name, price, kind, slot FROM public.store_items WHERE id = ${itemId}
      `;
      if (!item) throw new GameError("Item not found.");
      const [own] = await tx<{ qty: number }[]>`SELECT qty FROM public.inventory WHERE user_id = ${m.id} AND item_id = ${itemId}`;
      if (own && own.qty > 0 && item.kind !== "booster") throw new GameError("You already own that.");
      const balance = await balanceIn(tx, m.id);
      if (balance < item.price) throw new GameError(`${(item.price - balance).toLocaleString("en-US")} more to go.`);
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO public.token_ledger (user_id, delta, source, ref, day, note)
        VALUES (${m.id}, ${-item.price}, 'buy', ${`${item.id}@${Date.now()}`}, ${m.today}, ${`Bought ${item.name}`})
        RETURNING id::text
      `;
      await tx`
        INSERT INTO public.inventory (user_id, item_id, qty) VALUES (${m.id}, ${item.id}, 1)
        ON CONFLICT (user_id, item_id) DO UPDATE SET qty = public.inventory.qty + 1, acquired_at = now()
      `;
      // Gear and frames go straight on, so you see what you bought.
      if (item.slot) {
        await tx`
          INSERT INTO public.equipped (user_id, slot, item_id) VALUES (${m.id}, ${item.slot}, ${item.id})
          ON CONFLICT (user_id, slot) DO UPDATE SET item_id = EXCLUDED.item_id
        `;
      }
      return { buyId: row.id, name: item.name };
    });
    return done(`${out.name} is in your locker.`, out);
  } catch (err) {
    return failed(err);
  }
}

// Undo a purchase within a minute: a refund row, and the item comes back out of the locker.
export async function undoBuy(buyId: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!/^\d{1,18}$/.test(buyId)) return { ok: false, message: "Nothing to undo." };
  try {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${"tokens:" + m.id}))`;
      const [buy] = await tx<{ delta: number; ref: string }[]>`
        SELECT delta, ref FROM public.token_ledger
        WHERE id = ${buyId} AND user_id = ${m.id} AND source = 'buy' AND created_at > now() - INTERVAL '1 minute'
      `;
      if (!buy) throw new GameError("Too late to undo that one.");
      const refunded = await payOnce(tx, { userId: m.id, delta: -buy.delta, source: "refund", ref: buyId, day: m.today, note: "Undo" });
      if (!refunded) throw new GameError("Already undone.");
      const itemId = buy.ref.split("@")[0];
      const [left] = await tx<{ qty: number }[]>`
        UPDATE public.inventory SET qty = qty - 1 WHERE user_id = ${m.id} AND item_id = ${itemId} RETURNING qty
      `;
      if (left && left.qty <= 0) {
        await tx`DELETE FROM public.inventory WHERE user_id = ${m.id} AND item_id = ${itemId}`;
        await tx`DELETE FROM public.equipped WHERE user_id = ${m.id} AND item_id = ${itemId}`;
      }
    });
    return done("Undone. Your tokens are back.");
  } catch (err) {
    return failed(err);
  }
}

// Wear something you own (or a free basic), or take it off (itemId null).
export async function equip(slot: string, itemId: string | null): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!["frame", "banner", "hat", "top", "bottoms", "shoes", "extra"].includes(slot)) return { ok: false, message: "Unknown slot." };
  try {
    if (itemId === null) {
      if (slot === "top" || slot === "bottoms" || slot === "shoes") throw new GameError("Your runner needs something there.");
      await sql`DELETE FROM public.equipped WHERE user_id = ${m.id} AND slot = ${slot}`;
      return done("Taken off.");
    }
    const free = FREE_GEAR.some((g) => g.id === itemId && g.slot === slot);
    const shades = itemId === "extra-shades" && slot === "extra";
    if (!free && !shades) {
      const [own] = await sql`
        SELECT 1 FROM public.inventory i JOIN public.store_items si ON si.id = i.item_id
        WHERE i.user_id = ${m.id} AND i.item_id = ${itemId} AND si.slot = ${slot} AND i.qty > 0
      `;
      if (!own) throw new GameError("You don't own that yet.");
    }
    if (shades) {
      const [found] = await sql`SELECT 1 FROM public.secrets_found WHERE user_id = ${m.id} AND code = 'konami'`;
      if (!found) throw new GameError("Those are a secret.");
    }
    await sql`
      INSERT INTO public.equipped (user_id, slot, item_id) VALUES (${m.id}, ${slot}, ${itemId})
      ON CONFLICT (user_id, slot) DO UPDATE SET item_id = EXCLUDED.item_id
    `;
    return done("On.");
  } catch (err) {
    return failed(err);
  }
}

export type BodyLook = Pick<Look, "skin" | "hair" | "hair_color" | "eyes" | "mouth" | "brows" | "freckles" | "build" | "height">;

export async function saveLook(look: BodyLook): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  const ok = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  if (
    !ok(look.skin, 5) || !ok(look.hair, 7) || !ok(look.hair_color, 5) || !ok(look.eyes, 5) || !ok(look.mouth, 5) ||
    !ok(look.brows, 3) || !ok(look.build, 1) || !ok(look.height, 2) || typeof look.freckles !== "boolean"
  ) {
    return { ok: false, message: "That look isn't available." };
  }
  try {
    await sql`
      INSERT INTO public.avatars (user_id, skin, hair, hair_color, eyes, mouth, brows, freckles, build, height)
      VALUES (${m.id}, ${look.skin}, ${look.hair}, ${look.hair_color}, ${look.eyes}, ${look.mouth}, ${look.brows},
              ${look.freckles}, ${look.build}, ${look.height})
      ON CONFLICT (user_id) DO UPDATE
      SET skin = EXCLUDED.skin, hair = EXCLUDED.hair, hair_color = EXCLUDED.hair_color, eyes = EXCLUDED.eyes,
          mouth = EXCLUDED.mouth, brows = EXCLUDED.brows, freckles = EXCLUDED.freckles, build = EXCLUDED.build,
          height = EXCLUDED.height, updated_at = now()
    `;
    return done("Saved.");
  } catch (err) {
    return failed(err);
  }
}

// Your character's own name: up to 20 letters, numbers, spaces and simple punctuation. Empty clears it.
export async function saveCharacterName(raw: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  const name = String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if ([...name].length > 20) return { ok: false, message: "Names are 20 characters or fewer." };
  if (name && !/^[\p{L}\p{N} .'&!?-]+$/u.test(name)) return { ok: false, message: "Use letters, numbers and simple punctuation." };
  try {
    await sql`
      INSERT INTO public.avatars (user_id, name) VALUES (${m.id}, ${name || null})
      ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()
    `;
    return done(name ? "Named." : "Name cleared.");
  } catch (err) {
    return failed(err);
  }
}

// ---------------------------------------------------------------------------------------------
// The lap game
// ---------------------------------------------------------------------------------------------
export async function buyUpgrade(upgrade: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  const def = UPGRADES.find((u) => u.id === upgrade);
  if (!def) return { ok: false, message: "Unknown upgrade." };
  try {
    const out = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${"tokens:" + m.id}))`;
      // Count the laps at the old rate first, so the new rate only applies from now on.
      const state = await tickIn(tx, m.id, m.today);
      const level = (state.levels[def.id as UpgradeId] ?? 0) + 1;
      if (level > def.max) throw new GameError(`${def.name} is maxed out.`);
      const cost = upgradeCost(def.base, level);
      const balance = await balanceIn(tx, m.id);
      if (balance < cost) throw new GameError(`${(cost - balance).toLocaleString("en-US")} more to go.`);
      await payOnce(tx, { userId: m.id, delta: -cost, source: "upgrade", ref: `${def.id}:${level}`, day: m.today, note: `${def.name}, level ${level}` });
      await tx`
        INSERT INTO public.game_upgrades (user_id, upgrade, level) VALUES (${m.id}, ${def.id}, ${level})
        ON CONFLICT (user_id, upgrade) DO UPDATE SET level = EXCLUDED.level
      `;
      return { level };
    });
    return done(`${def.name}, level ${out.level}.`, out);
  } catch (err) {
    return failed(err);
  }
}

// Use a 2x booster from the locker: 8 hours of double speed, stacking on any time left.
export async function startBooster(): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  try {
    await sql.begin(async (tx) => {
      await tickIn(tx, m.id, m.today);
      const [left] = await tx<{ qty: number }[]>`
        UPDATE public.inventory SET qty = qty - 1
        WHERE user_id = ${m.id} AND item_id = 'boost-2x' AND qty > 0
        RETURNING qty
      `;
      if (!left) throw new GameError("No boosters left. The store has them.");
      if (left.qty === 0) await tx`DELETE FROM public.inventory WHERE user_id = ${m.id} AND item_id = 'boost-2x'`;
      await tx`
        UPDATE public.game_state
        SET booster_until = GREATEST(COALESCE(booster_until, now()), now()) + INTERVAL '8 hours'
        WHERE user_id = ${m.id}
      `;
    });
    return done("2x speed for 8 hours.");
  } catch (err) {
    return failed(err);
  }
}

// Taps arrive in batches (the browser sends every couple of seconds). The server clamps them to
// what's left of today's 200, so a script gets nothing extra.
export async function sendTaps(count: number): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!Number.isInteger(count) || count < 1) return { ok: false, message: "No taps." };
  try {
    const out = await sql.begin(async (tx) => {
      await tickIn(tx, m.id, m.today);
      const [row] = await tx<{ taps_today: number; bonus_laps: number }[]>`
        UPDATE public.game_state
        SET taps_today = LEAST(${TAPS_PER_DAY}, taps_today + ${Math.min(count, TAPS_PER_DAY)}),
            bonus_laps = bonus_laps + ${TAP_LAPS}::numeric * (LEAST(${TAPS_PER_DAY}, taps_today + ${Math.min(count, TAPS_PER_DAY)}) - taps_today)
        WHERE user_id = ${m.id}
        RETURNING taps_today, bonus_laps::float8 AS bonus_laps
      `;
      return row;
    });
    // No revalidate: the track already shows the taps, and a reload per batch would stutter.
    return { ok: true, message: "Taps counted.", data: out };
  } catch (err) {
    return failed(err);
  }
}

export async function chooseTrack(track: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!TRACKS.some((t) => t.id === track)) return { ok: false, message: "Unknown track." };
  try {
    const [s] = await sql<{ bonus_laps: number }[]>`
      SELECT COALESCE((SELECT bonus_laps::float8 FROM public.game_state WHERE user_id = ${m.id}), 0) AS bonus_laps
    `;
    if (!unlockedTracks(s.bonus_laps).includes(track as TrackId)) throw new GameError("That track is still locked.");
    await sql`
      INSERT INTO public.game_state (user_id, track) VALUES (${m.id}, ${track})
      ON CONFLICT (user_id) DO UPDATE SET track = EXCLUDED.track
    `;
    return done("Track changed.");
  } catch (err) {
    return failed(err);
  }
}

// ---------------------------------------------------------------------------------------------
// Secrets the browser finds (the family-name cannon, the Konami code). Everything else is found
// by the server from real data in lib/secrets.ts.
// ---------------------------------------------------------------------------------------------
export async function findSecret(code: string): Promise<GameResult> {
  const m = await me();
  if (!m) return SIGNED_OUT;
  if (m === "not-ready") return NOT_READY;
  if (isDemoVisitor(m.id)) return READ_ONLY;
  if (!CLIENT_SECRETS.includes(code)) return { ok: false, message: "Nothing here." };
  try {
    const fresh = await sql.begin(async (tx) => {
      const rows = await tx`
        INSERT INTO public.secrets_found (user_id, code) VALUES (${m.id}, ${code})
        ON CONFLICT DO NOTHING RETURNING code
      `;
      if (rows.length > 0) {
        await payOnce(tx, { userId: m.id, delta: RATES.secret, source: "secret", ref: code, day: m.today, note: `Secret: ${SECRETS[code]?.name ?? code}` });
      }
      if (code === "konami") {
        await tx`INSERT INTO public.game_state (user_id) VALUES (${m.id}) ON CONFLICT DO NOTHING`;
        await tx`UPDATE public.game_state SET shades_on = ${m.today} WHERE user_id = ${m.id}`;
      }
      return rows.length > 0;
    });
    return done(fresh ? "You found a secret." : "Found it again.", { fresh });
  } catch (err) {
    return failed(err);
  }
}

// After a check-in or a cheer: pay right away so the coins fly while you're still looking.
export async function settleMine(): Promise<void> {
  const m = await getCurrentMember();
  if (!m || isDemoVisitor(m.id)) return;
  await settleQuietly(m.id, m.timezone, m.today);
}
