import "server-only";
import { randomInt } from "node:crypto";
import { sql } from "./db";

// Invite links: /join/<code>. 8 characters from 31 that can't be mixed up when read aloud or
// typed from a text (no 0/O, 1/I/L). 31^8 is about 850 billion codes, so guessing one is hopeless.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_RE = /^[A-HJKMNP-Z2-9]{8}$/;

export function newInviteCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

// What people type or paste: "abcd 2345", "ABCD-2345", or the whole link. Returns the code or null.
export function cleanInviteCode(input: string): string | null {
  const last = input.trim().split("/").filter(Boolean).pop() ?? "";
  const code = last.toUpperCase().replace(/[\s-]/g, "");
  return INVITE_RE.test(code) ? code : null;
}

// The family's code, made the first time anyone needs it (sql/19_accounts.sql leaves it NULL).
// Two people opening the page at once both try; the UPDATE only fills it if it is still empty.
export async function ensureInviteCode(familyId: string): Promise<string> {
  const [row] = await sql<{ invite_code: string }[]>`
    UPDATE public.families
    SET invite_code = COALESCE(invite_code, ${newInviteCode()})
    WHERE id = ${familyId}
    RETURNING invite_code
  `;
  return row.invite_code;
}

export type InviteFamily = { id: string; name: string; people: number; first_names: string[] };

// The family behind a code, for the /join page: name, size, and a few first names so the person
// knows they have the right link. Nothing else about the family is shown before joining.
export async function familyForCode(code: string): Promise<InviteFamily | null> {
  if (!INVITE_RE.test(code)) return null;
  const [row] = await sql<InviteFamily[]>`
    SELECT f.id,
           f.name,
           count(p.id)::int AS people,
           COALESCE((array_agg(split_part(p.full_name, ' ', 1) ORDER BY p.created_at)
                     FILTER (WHERE p.id IS NOT NULL))[1:4], '{}') AS first_names
    FROM public.families f
    LEFT JOIN public.profiles p ON p.family_id = f.id
    WHERE f.invite_code = ${code}
    GROUP BY f.id, f.name
  `;
  return row ?? null;
}

export type FamilyPerson = {
  id: string;
  full_name: string;
  role: "admin" | "member";
  created_at: string;
  avatar_url: string | null;
};

export async function getFamilyPeople(familyId: string): Promise<FamilyPerson[]> {
  return sql<FamilyPerson[]>`
    SELECT id, full_name, role, created_at::text, avatar_url
    FROM public.profiles
    WHERE family_id = ${familyId}
    ORDER BY (role = 'admin') DESC, full_name
  `;
}
