import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { TabBar, TopNav } from "@/components/nav";
import { Splash } from "@/components/splash";
import { getCurrentMember } from "@/lib/auth";
import { getBalance } from "@/lib/tokens";
import { CoinChip } from "@/components/game/coin-chip";
import { FamilyName } from "@/components/game/eggs";
import "./globals.css";

// One font for the whole app: Inter. It is downloaded at build time and served from this site
// (next/font), so the browser never calls Google. It is exposed as a CSS variable that
// app/globals.css maps to --font-sans (all UI) and --font-display (titles, set heavier and tighter).
// Inter is a "variable" font: one file holds every weight from 100 to 900.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Link previews (iMessage, Slack, email) read these tags. The icons and the card image are
// files in app/ (favicon.ico, icon.svg, apple-icon.png, opengraph-image.png) that Next.js links
// automatically. Their URLs end in .ico/.svg/.png, so proxy.ts lets signed-out link bots fetch them.
// The install manifest (app/manifest.ts, /manifest.webmanifest) and its icons in public/icons work the same way.
const description = "Set a goal. Check in each day. Cheer each other on. ACC 556 final project.";

export const metadata: Metadata = {
  metadataBase: new URL("https://acc556finalproject.vercel.app"),
  title: "Family Health Tracker",
  description,
  applicationName: "Family Health Tracker",
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Family Health Tracker",
    title: "Family Health Tracker",
    description,
  },
  // Add to Home Screen on iPhone: opens full screen, without the browser bars (app/manifest.ts
  // does the same for Android and desktop).
  appleWebApp: { capable: true, title: "Family Health", statusBarStyle: "default" },
  twitter: {
    card: "summary_large_image",
    title: "Family Health Tracker",
    description,
  },
};

// viewport-fit=cover lets the phone tab bar sit above the home indicator (safe-area inset).
// maximumScale/userScalable: no pinch-zoom on pages, and no zoom-in when a text box gets focus
// (globals.css also sets touch-action on <html>, which is what iOS Safari honors). Maps still zoom.
export const viewport: Viewport = {
  viewportFit: "cover",
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f7f1e8",
};

// Header: cream like the page with a hairline under it. Family name (title style), the five pages (desktop), who's signed in. On phones the
// pages move to a tab bar at the bottom. Hidden pieces on /login and /setup.
async function Header() {
  const me = await getCurrentMember().catch(() => null);
  // The game's coin count (sql/26). Hidden until that SQL runs, and never allowed to break the header.
  const balance = me ? await getBalance(me.id).catch(() => null) : null;
  return (
    <>
      <header className="border-b border-divider bg-background pt-[env(safe-area-inset-top)] text-foreground">
        <div className="mx-auto flex min-h-14 max-w-4xl items-center justify-between gap-3 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] lg:max-w-[96rem] lg:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2.5 py-3 font-display text-lg leading-tight">
            {!me && <BrandMark />}
            {me ? <FamilyName name={me.family_name} /> : <span className="truncate">Family Health Tracker</span>}
          </Link>
          {me && (
            <div className="flex shrink-0 items-center gap-2">
              <TopNav />
              {balance !== null && <CoinChip balance={balance} />}
              <form action={signOut} className="flex items-center sm:ml-2 sm:border-l sm:border-divider sm:pl-3">
                <Link
                  href={`/people/${me.id}`}
                  aria-label="Your page"
                  className="press flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-success-100 text-sm font-semibold text-success-700 hover:bg-success-500/25"
                >
                  {me.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={me.avatar_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    me.full_name[0]
                  )}
                </Link>
                <button
                  type="submit"
                  className="ml-1 flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted press hover:bg-accent-100 hover:text-foreground"
                >
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </header>
      {me && <TabBar />}
    </>
  );
}

// The app icon (app/icon.svg) without its cream tile: an olive circle with a check.
// Shown beside the product name when signed out. The launch moment (components/splash.tsx)
// finds it by data-brand-mark and lands its big mark exactly on top of it.
function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden data-brand-mark>
      <circle cx="12" cy="12" r="10" className="fill-success-600" />
      <path
        d="M7.5 12.25l3 3 6-6.5"
        fill="none"
        stroke="#fff"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Runs before the first paint. The first page load of each day (by the phone's own date) gets
// data-launch on <html>, which switches on the launch moment in globals.css. Every later load
// that day skips it, so opening the app again shows the page right away.
// Opened from the home screen, <html> also gets data-standalone, which hides the scrollbar
// (globals.css, "Installed to the home screen").
const launchScript = `try{var d=document.documentElement;if(matchMedia("(display-mode: standalone)").matches||navigator.standalone)d.setAttribute("data-standalone","");var t=new Date().toDateString();if(localStorage.getItem("fht-launched")!==t){localStorage.setItem("fht-launched",t);d.setAttribute("data-launch","")}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the script above may add data-launch and data-standalone before React starts.
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: launchScript }} />
        <Splash />
        <Suspense fallback={<header className="min-h-14 border-b border-divider bg-background" />}>
          <Header />
        </Suspense>
        {/* Phones and tablets: one 56rem column. Laptops (1024px and up): the pages use the whole
            window, less a 32px margin each side, up to 96rem. */}
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 pb-10 lg:max-w-[96rem] lg:px-8">{children}</main>
        <footer className="border-t border-divider px-4 py-4 text-center text-xs text-muted">
          <p>ACC 556 final project</p>
        </footer>
      </body>
    </html>
  );
}
