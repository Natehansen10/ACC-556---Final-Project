import { NextResponse, type NextRequest } from "next/server";
import { getCurrentMember } from "@/lib/auth";
import { sql } from "@/lib/db";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A profile photo, for people in the same family only (the same family_id rule as every page).
// The link carries ?v=<time of upload>, so a new photo is a new address and the browser may keep
// each one forever ("immutable"). "private" keeps shared caches from storing it.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentMember();
  if (!me) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  if (!UUID_RE.test(id)) return new NextResponse(null, { status: 404 });

  const [row] = await sql<{ image: Buffer }[]>`
    SELECT ph.image
    FROM public.profile_photos ph
    JOIN public.profiles p ON p.id = ph.profile_id
    WHERE ph.profile_id = ${id} AND p.family_id = ${me.family_id}
  `;
  if (!row) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(row.image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
