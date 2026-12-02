"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getCurrentMember } from "@/lib/auth";
import { sql } from "@/lib/db";
import { FAVORITES_COOKIE, MAX_FAVORITES, getFavorites } from "@/lib/favorites";

export type FavoriteState = { ok: boolean; message: string } | null;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Star or unstar a family member on Today. The id comes from the browser, so it's only accepted
// after SQL confirms that person is in your family.
export async function toggleFavorite(memberId: string, _prev: FavoriteState): Promise<FavoriteState> {
  const me = await getCurrentMember();
  if (!me) return { ok: false, message: "Please sign in again." };
  if (!UUID_RE.test(memberId) || memberId === me.id) return { ok: false, message: "That person isn't in your family." };
  const [found] = await sql`SELECT 1 FROM public.profiles WHERE id = ${memberId} AND family_id = ${me.family_id}`;
  if (!found) return { ok: false, message: "That person isn't in your family." };

  const current = await getFavorites(me.id);
  const removing = current.includes(memberId);
  if (!removing && current.length >= MAX_FAVORITES) {
    return { ok: false, message: `You can pin up to ${MAX_FAVORITES} people. Unpin someone first.` };
  }
  const next = removing ? current.filter((id) => id !== memberId) : [...current, memberId];
  const store = await cookies();
  store.set(FAVORITES_COOKIE, [me.id, ...next].join("_"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
  revalidatePath("/");
  return { ok: true, message: removing ? "Unpinned" : "Pinned to the top" };
}
