import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { DEMO_VISITOR_EMAIL, DEMO_VISITOR_ID } from "@/lib/demo";
import { createSupabase } from "@/lib/supabase";

// /demo: the one-click way in for visitors from the portfolio. It signs this browser in as Emma
// in The Demo Family (lib/demo.ts) and opens Today. The password never leaves the server: it is
// made at random by sql/28_demo_visitor.sql and kept in a table the public API can't read.
// If sql/28 hasn't been run, the visitor lands on the normal sign-in page.
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const home = new URL("/", request.nextUrl.origin);
  const login = new URL("/login", request.nextUrl.origin);
  try {
    const [row] = await sql<{ password: string }[]>`
      SELECT password FROM demo_access.visitor WHERE user_id = ${DEMO_VISITOR_ID}
    `;
    if (!row) return NextResponse.redirect(login);
    const supabase = await createSupabase();
    // Signs out whoever was signed in on this browser (this browser only), then signs in as Emma.
    await supabase.auth.signOut({ scope: "local" });
    const { error } = await supabase.auth.signInWithPassword({
      email: DEMO_VISITOR_EMAIL,
      password: row.password,
    });
    if (error) {
      console.error("Demo sign-in failed:", error.message);
      return NextResponse.redirect(login);
    }
    return NextResponse.redirect(home);
  } catch (err) {
    console.error("Demo sign-in failed:", err);
    return NextResponse.redirect(login);
  }
}
