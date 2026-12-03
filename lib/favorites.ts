import { cookies } from "next/headers";

// Favorites: up to 6 family members whose full tiles stay at the top of Today once the family is
// big enough for the face grid. Kept in a cookie on this device, not in the database: it's a view
// preference, so there's no SQL to run, and a second device simply starts with none.
// The cookie is "<your id>_<id>_<id>…". It's ignored if it belongs to someone else on this browser.

export const FAVORITES_COOKIE = "fht-fav";
export const MAX_FAVORITES = 6;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseFavorites(raw: string | undefined, meId: string): string[] {
  if (!raw) return [];
  const [owner, ...ids] = raw.split("_");
  if (owner !== meId) return [];
  return [...new Set(ids.filter((id) => UUID_RE.test(id) && id !== meId))].slice(0, MAX_FAVORITES);
}

export async function getFavorites(meId: string): Promise<string[]> {
  const store = await cookies();
  return parseFavorites(store.get(FAVORITES_COOKIE)?.value, meId);
}
