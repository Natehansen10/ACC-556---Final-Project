import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Runs before every page. It refreshes the login cookie and sends anyone
// who isn't signed in to /login. (Next.js 16 calls this file "proxy";
// older versions called it "middleware".)
// Pages a signed-out visitor may open (/reset sends them on to /forgot with an "expired" note;
// /join/<code> is an invite link). /api/strava/webhook (called by Strava) and /api/cron
// (called by Vercel) check their own secrets, so the login check is skipped for them entirely.
const SIGNED_OUT_PAGES = ["/login", "/forgot", "/reset", "/auth/confirm", "/join/"];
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

  // Must run before anything else reads the session (Supabase's Next.js guide). getClaims()
  // refreshes the login cookie when it is about to run out, then checks the login token's
  // signature right here with Supabase's public key, instead of asking Supabase's servers on
  // every tap the way getUser() did. (If the project still signs with the old shared secret,
  // it quietly falls back to asking the server, so it is never less safe.)
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  const onLogin = path.startsWith("/login");
  const signedOutPage = SIGNED_OUT_PAGES.some((p) => path.startsWith(p));
  if (!user && !signedOutPage) {
    return NextResponse.redirect(new URL("/login", request.url));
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
