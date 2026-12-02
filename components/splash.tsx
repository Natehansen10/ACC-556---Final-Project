"use client";

import { useEffect, useRef } from "react";

// The launch moment: once per app launch, the brand mark pops in on the oatmeal page, its
// check draws itself, the name rises word by word, and then the mark flies up into the header
// (where the same mark sits when signed out) while the page fades in underneath.
//
// It is plain CSS (app/globals.css, "Launch"), so it plays from the first paint, before any
// JavaScript loads. The small script in app/layout.tsx switches it on by putting data-launch
// on <html> the first time a tab or the installed app opens; later page loads skip it.
// This component only does two small things once the page is live:
//   1. measures where the header's mark is, so the big mark knows where to land;
//   2. takes data-launch off again once everything has finished.
export function Splash() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (!root.hasAttribute("data-launch")) return;
    const el = ref.current;
    const bg = el?.querySelector<HTMLElement>(".splash-bg");
    const mark = el?.querySelector<HTMLElement>(".splash-fly");
    let tries = 0;
    let retry: ReturnType<typeof setTimeout>;

    const aim = () => {
      if (!el || !bg || !mark) return;
      // Too late: the exit has begun, so let the mark fade where it is.
      if (getComputedStyle(bg).opacity !== "1") return;
      // The header streams in, so its mark may not be there yet. Signed in, it never is.
      const target = document.querySelector("[data-brand-mark]")?.getBoundingClientRect();
      if (!target || target.width === 0) {
        if (++tries < 12) retry = setTimeout(aim, 100);
        return;
      }
      const from = el.getBoundingClientRect(); // the mark sits at the middle of the screen
      el.style.setProperty("--tx", `${target.left + target.width / 2 - (from.left + from.width / 2)}px`);
      el.style.setProperty("--ty", `${target.top + target.height / 2 - (from.top + from.height / 2)}px`);
      el.style.setProperty("--s", `${target.width / mark.offsetWidth}`);
      el.style.setProperty("--o", "1");
    };
    aim();

    // After this, pages opened in the same visit start their entrances right away.
    const done = setTimeout(() => root.removeAttribute("data-launch"), 6000);
    return () => {
      clearTimeout(retry);
      clearTimeout(done);
    };
  }, []);

  return (
    <div ref={ref} className="splash" aria-hidden>
      <div className="splash-bg" />
      <div className="splash-fly">
        <span className="splash-ring" />
        <svg viewBox="0 0 24 24" className="splash-pop relative block h-full w-full">
          <circle cx="12" cy="12" r="10" className="fill-success-600" />
          <path
            className="splash-check"
            pathLength={1}
            d="M7.5 12.25l3 3 6-6.5"
            fill="none"
            stroke="#fff"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <p className="splash-name font-display text-xl">
        <Words text="Family Health Tracker" start={480} step={70} />
      </p>
    </div>
  );
}

// Words that rise one after another from behind an invisible edge (the "text reveal").
// `start` and `step` are milliseconds; `afterLaunch` waits for the launch moment to finish.
export function Words({
  text,
  start = 0,
  step = 60,
  afterLaunch = false,
}: {
  text: string;
  start?: number;
  step?: number;
  afterLaunch?: boolean;
}) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={i}>
          {i > 0 && " "}
          <span className="word-mask">
            <span
              className="word-rise"
              style={{
                animationDelay: afterLaunch
                  ? `calc(var(--launch) + ${start + i * step}ms)`
                  : `${start + i * step}ms`,
              }}
            >
              {word}
            </span>
          </span>
        </span>
      ))}
    </>
  );
}
