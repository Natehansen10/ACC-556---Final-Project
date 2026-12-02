"use client";

import { useEffect, useRef } from "react";

// The launch moment: once per app launch, a heartbeat line (the same one as the Family pulse)
// draws across the oatmeal page. The brand mark pops in where the line crosses the middle, as
// if it were the next beat; its check draws itself and the name rises word by word. Then the
// mark flies up into the header (where the same mark sits when signed out) while the page
// fades in underneath.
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
      <div className="splash-line ecg">
        <HeartLine beats={[505, 695]} width={1200} height={88} base={44} rise={30} dip={16} />
      </div>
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
        <Words text="Family Health Tracker" start={650} step={70} />
      </p>
    </div>
  );
}

// A heartbeat line (an electrocardiogram strip) in the heart color: flat, with one beat at
// each x in `beats`. The beat has the same shape as the Family pulse's (components/pulse.tsx):
// a small bump, a tall spike, a dip, and a second small bump. Sizes are in pixels.
export function HeartLine({
  beats,
  width,
  height,
  base, // y of the flat line
  rise, // how far the spike goes above it
  dip, // how far the dip goes below it
  stretch = false, // fill the box it is given, even if that squeezes or widens the beats a little
  className = "",
}: {
  beats: number[];
  width: number;
  height: number;
  base: number;
  rise: number;
  dip: number;
  stretch?: boolean;
  className?: string;
}) {
  const k = rise / 60; // the Family pulse's beat is about 60 tall; scale the bumps to match
  const beat = (x: number) =>
    [
      `L ${x - 13} ${base}`,
      `Q ${x - 9.5} ${base - 9 * k} ${x - 6} ${base}`,
      `L ${x - 3} ${base}`,
      `L ${x} ${base - rise}`,
      `L ${x + 3} ${base + dip}`,
      `L ${x + 5.5} ${base}`,
      `L ${x + 8} ${base}`,
      `Q ${x + 12} ${base - 12 * k} ${x + 16} ${base}`,
    ].join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={stretch ? "none" : undefined} className={className} aria-hidden>
      <path
        d={`M 0 ${base} ${beats.map(beat).join(" ")} L ${width} ${base}`}
        fill="none"
        stroke="var(--heart)"
        strokeWidth={2.25}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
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
