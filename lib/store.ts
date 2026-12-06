import "server-only";
import { sql } from "./db";
import { gameReady } from "./tokens";

// The store, the locker, and each person's look (sql/26). Prices are in tokens. Nothing here can
// be bought with money, and nothing here touches a real number.

export type Slot = "frame" | "banner" | "hat" | "top" | "bottoms" | "shoes" | "extra";
export type StoreItem = {
  id: string;
  kind: "frame" | "banner" | "gear" | "booster";
  slot: Slot | null;
  name: string;
  blurb: string;
  price: number;
  rarity: "common" | "uncommon" | "rare" | "seasonal";
  owned: number; // qty
};

// Seasonal items show only inside their 'MM-DD' window (which may wrap past New Year).
function inSeason(from: string | null, to: string | null, today: string): boolean {
  if (!from || !to) return true;
  const md = today.slice(5);
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

export async function getStore(userId: string, today: string): Promise<StoreItem[]> {
  if (!(await gameReady())) return [];
  const rows = await sql<(StoreItem & { available_from: string | null; available_to: string | null })[]>`
    SELECT si.id, si.kind, si.slot, si.name, si.blurb, si.price, si.rarity, si.available_from, si.available_to,
           COALESCE(inv.qty, 0) AS owned
    FROM public.store_items si
    LEFT JOIN public.inventory inv ON inv.item_id = si.id AND inv.user_id = ${userId}
    ORDER BY si.sort, si.price
  `;
  return rows.filter((r) => inSeason(r.available_from, r.available_to, today) || r.owned > 0);
}

// "This week": 4 items, the same for everyone, changing every Monday. Seasonal items in season
// always make the cut; the rest rotate by the week number, so no scheduled job is needed.
export function featured(items: StoreItem[], today: string): StoreItem[] {
  const d = new Date(`${today}T12:00:00Z`);
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const week = Math.floor(monday.getTime() / (7 * 86400_000));
  const seasonal = items.filter((i) => i.rarity === "seasonal");
  const rest = items.filter((i) => i.rarity !== "seasonal");
  const rare = rest.filter((i) => i.rarity === "rare");
  const common = rest.filter((i) => i.rarity !== "rare");
  const pick: StoreItem[] = [...seasonal.slice(0, 1)];
  if (rare.length) pick.push(rare[week % rare.length]);
  for (let i = 0; pick.length < 4 && i < common.length; i++) {
    const it = common[(week * 3 + i * 5) % common.length];
    if (!pick.includes(it)) pick.push(it);
  }
  return pick;
}

export type Look = {
  skin: number;
  hair: number;
  hair_color: number;
  eyes: number;
  mouth: number;
  brows: number;
  freckles: boolean;
  /** 0 Build A, 1 Build B. */
  build: number;
  /** 0 kid, 1 teen, 2 adult. */
  height: number;
  /** The character's own name, or null. */
  name: string | null;
  frame: string | null;
  banner: string | null;
  hat: string | null;
  top: string;
  bottoms: string;
  shoes: string;
  extra: string | null;
};

export const DEFAULT_LOOK: Look = {
  skin: 2, hair: 0, hair_color: 1, eyes: 0, mouth: 0, brows: 0, freckles: false, build: 0, height: 2, name: null,
  frame: null, banner: null, hat: null, top: "top-tee-olive", bottoms: "bottoms-charcoal", shoes: "shoes-white", extra: null,
};

// Everyone's look in one query (for the family track and person pages).
export async function getLooks(userIds: string[]): Promise<Map<string, Look>> {
  const out = new Map<string, Look>();
  if (userIds.length === 0 || !(await gameReady())) return out;
  type Row = { user_id: string; eq: Record<string, string> | null; freckles: boolean | null; name: string | null } & {
    [K in "skin" | "hair" | "hair_color" | "eyes" | "mouth" | "brows" | "build" | "height"]: number | null;
  };
  const rows = await sql<Row[]>`
    SELECT u.id AS user_id, a.skin, a.hair, a.hair_color, a.eyes, a.mouth, a.brows, a.freckles, a.build, a.height, a.name,
           (SELECT jsonb_object_agg(e.slot, e.item_id) FROM public.equipped e WHERE e.user_id = u.id) AS eq
    FROM unnest(${userIds}::uuid[]) AS u(id)
    LEFT JOIN public.avatars a ON a.user_id = u.id
  `;
  for (const r of rows) {
    const eq = r.eq ?? {};
    out.set(r.user_id, {
      skin: r.skin ?? DEFAULT_LOOK.skin,
      hair: r.hair ?? DEFAULT_LOOK.hair,
      hair_color: r.hair_color ?? DEFAULT_LOOK.hair_color,
      eyes: r.eyes ?? DEFAULT_LOOK.eyes,
      mouth: r.mouth ?? DEFAULT_LOOK.mouth,
      brows: r.brows ?? DEFAULT_LOOK.brows,
      freckles: r.freckles ?? false,
      build: r.build ?? DEFAULT_LOOK.build,
      height: r.height ?? DEFAULT_LOOK.height,
      name: r.name ?? null,
      frame: eq.frame ?? null,
      banner: eq.banner ?? null,
      hat: eq.hat ?? null,
      top: eq.top ?? DEFAULT_LOOK.top,
      bottoms: eq.bottoms ?? DEFAULT_LOOK.bottoms,
      shoes: eq.shoes ?? DEFAULT_LOOK.shoes,
      extra: eq.extra ?? null,
    });
  }
  return out;
}

export async function getLook(userId: string): Promise<Look> {
  return (await getLooks([userId])).get(userId) ?? DEFAULT_LOOK;
}
