"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SlidingPill } from "./sliding-pill";

// The six pages. A client component only because it reads the URL to mark the current tab.
const TABS = [
  { href: "/", label: "Today", icon: TodayIcon },
  { href: "/goals", label: "Goals", icon: GoalsIcon },
  // "short" is the phone tab bar's label: five tabs leave no room for the full word.
  { href: "/leaderboard", label: "Leaderboard", short: "Leaders", icon: LeaderboardIcon },
  { href: "/trends", label: "Trends", icon: TrendsIcon },
  { href: "/volume", label: "Volume", icon: VolumeIcon },
  { href: "/journey", label: "Journey", icon: JourneyIcon },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

// Desktop: muted text links in the header. The current page is a charcoal pill; one pill
// (SlidingPill) slides between the links instead of each link drawing its own.
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden sm:block">
      <div className="group/pill relative isolate">
        <SlidingPill watch={pathname} className="rounded-full bg-accent-800" />
        <ul className="flex items-center gap-0.5 md:gap-1">
          {TABS.map((t) => {
            const active = isActive(pathname, t.href);
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  className="group press flex min-h-11 items-center rounded-full text-sm font-medium"
                >
                  <span
                    data-pill-target
                    className={`flex h-9 items-center rounded-full px-3.5 transition-colors duration-200 ${
                      active
                        ? "bg-accent-800 text-white group-data-[ready]/pill:bg-transparent"
                        : "text-muted group-hover:bg-accent-100 group-hover:text-foreground"
                    }`}
                  >
                    {/* Six links are a tight fit on a small tablet: use the short label there. */}
                    {t.short ? (
                      <>
                        <span className="md:hidden">{t.short}</span>
                        <span className="hidden md:inline">{t.label}</span>
                      </>
                    ) : (
                      t.label
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

// Phone: a tab bar fixed to the bottom of the screen, where thumbs reach.
// The current page is a charcoal pill with white icon and label. There is one pill for the
// whole bar: it is one tab wide (a sixth of the bar) and slides to the current tab with a transform.
// The tabs are equal widths, so no measuring is needed and it is in the right place on first paint.
// The pill slides the moment a tab is tapped (`tapped`), not when the new page arrives, so a
// tap always answers right away. Tapping the tab you are already on scrolls back to the top.
export function TabBar() {
  const pathname = usePathname();
  const index = TABS.findIndex((t) => isActive(pathname, t.href));
  const [tapped, setTapped] = useState<{ index: number; from: string } | null>(null);
  // Where the pill sits: the tapped tab until the page it opens has arrived.
  const shown = tapped && tapped.from === pathname ? tapped.index : index;

  // Installed to the home screen, <body> is the scroller (globals.css), and Next.js only
  // resets the window's scroll on a new page. Start each new page at the top here too.
  useEffect(() => {
    if (document.documentElement.hasAttribute("data-standalone")) document.body.scrollTop = 0;
  }, [pathname]);

  return (
    <>
      {/* Spacer at the end of the page (order-last) so the footer never hides under the bar. */}
      <div aria-hidden className="order-last h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 sm:hidden" />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 overflow-x-clip border-t border-divider bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] sm:hidden"
      >
        <div className="relative isolate">
          <span
            aria-hidden
            className={`pill-slide pointer-events-none absolute inset-y-0 left-0 -z-10 flex w-1/6 items-center px-0.5 ${
              shown < 0 ? "opacity-0" : ""
            }`}
            style={{ transform: `translateX(${Math.max(shown, 0) * 100}%)` }}
          >
            <span className="h-12 w-full rounded-full bg-accent-800" />
          </span>
          <ul className="grid h-16 grid-cols-6">
            {TABS.map((t, i) => {
              const active = isActive(pathname, t.href);
              const Icon = t.icon;
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      if (pathname === t.href) {
                        // Already here: glide back to the top (the status-bar tap of a native app).
                        // At the top already, let the link reload the page's default view.
                        if (scrollToTop()) e.preventDefault();
                        return;
                      }
                      setTapped({ index: i, from: pathname });
                    }}
                    className="press flex h-full items-center justify-center px-0.5 text-[0.6875rem]"
                  >
                    <span
                      className={`flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-full transition-colors duration-200 ${
                        i === shown ? "font-semibold text-white" : "font-medium text-muted"
                      }`}
                    >
                      <Icon />
                      {t.short ?? t.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </>
  );
}

// Scrolls the page back to the top: <body> in the installed app, the window in a browser.
// Smooth, unless the phone asks for reduced motion. Returns false when it was already there.
function scrollToTop(): boolean {
  const standalone = document.documentElement.hasAttribute("data-standalone");
  const y = standalone ? document.body.scrollTop : window.scrollY;
  if (y < 4) return false;
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  (standalone ? document.body : window).scrollTo({ top: 0, behavior });
  return true;
}

// Icons: one 24px grid, 1.75 stroke, round caps.
function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden
    >
      {children}
    </svg>
  );
}
function TodayIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12.25l2.4 2.4 4.6-5" />
    </Svg>
  );
}
function GoalsIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.75" fill="currentColor" />
    </Svg>
  );
}
function LeaderboardIcon() {
  return (
    <Svg>
      <path d="M4 20h16" />
      <path d="M6 20v-6h4v6" />
      <path d="M10 20V8h4v12" />
      <path d="M14 20v-9h4v9" />
    </Svg>
  );
}
// A globe: the family's journeys.
function JourneyIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z" />
    </Svg>
  );
}
// A route between two points.
function VolumeIcon() {
  return (
    <Svg>
      <circle cx="6" cy="18.5" r="1.75" />
      <circle cx="18" cy="5.5" r="1.75" />
      <path d="M7.75 18.5H15a3.25 3.25 0 0 0 0-6.5H9a3.25 3.25 0 0 1 0-6.5h7.25" />
    </Svg>
  );
}
function TrendsIcon() {
  return (
    <Svg>
      <path d="M4 19h16" />
      <path d="M5 15l4.5-4.5 3.5 3 6-6.5" />
      <path d="M15 7h4v4" />
    </Svg>
  );
}
