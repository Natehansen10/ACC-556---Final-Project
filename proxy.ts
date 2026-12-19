import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_CLOSED_PAGES, isDemoVisitor } from "@/lib/demo";

// Runs before every page. It refreshes the login cookie and sends anyone
// who isn't signed in to /login. (Next.js 16 calls this file "proxy";
// older versions called it "middleware".)
// Pages a signed-out visitor may open (/reset sends them on to /forgot with an "expired" note;
// /join/<code> is an invite link). /api/strava/webhook (called by Strava) and /api/cron
// (called by Vercel) check their own secrets, so the login check is skipped for them entirely.
// /demo signs a visitor in to the read-only demo family (lib/demo.ts).
const SIGNED_OUT_PAGES = ["/login", "/forgot", "/reset", "/auth/confirm", "/join/", "/demo"];
const MACHINE_ROUTES = ["/api/strava/webhook", "/api/cron/"];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (MACHINE_ROUTES.some((p) => path.startsWith(p))) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Must run before anything else reads the session (Supabase's Next.js guide). getClaims checks
  // the login token's signature on this server (Supabase's public keys, cached), instead of a
  // round trip to Supabase Auth on every page like getUser. It still refreshes an expired login.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  const onLogin = path.startsWith("/login");
  const signedOutPage = SIGNED_OUT_PAGES.some((p) => path.startsWith(p));
  if (!user && !signedOutPage) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  // The read-only demo visitor can't connect Strava, redo setup, join a family or reset the password.
  if (user && isDemoVisitor(user.sub) && DEMO_CLOSED_PAGES.some((p) => path.startsWith(p))) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (user && onLogin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
