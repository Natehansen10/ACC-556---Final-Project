"use client";

import { useEffect, useMemo, useState } from "react";
import { markCelebrated } from "@/app/moment-actions";
import { buzz } from "./social";

type Moment = { code: string; label: string; detail: string | null; tier: "small" | "big" };

const COLORS = ["var(--viz-1)", "var(--heart)", "#5c6f5d", "#b8893f", "#4a4741", "#e3b04b"];

// Earned celebrations. Earned, never random: this only renders milestones you crossed since
// you last opened Today, and each one plays once.
//   big   (500 miles, a race finished, a personal milestone): the full-screen moment. A dark scrim,
//         the badge drops in and flips, confetti bursts from behind it, the phone buzzes.
//         One tap anywhere closes it.
//   small (100 miles, a 7-day streak): a toast at the bottom for four seconds.
// Reduced motion: no confetti and no flip; the badge fades in (globals.css).
export function Celebration({ moments }: { moments: Moment[] }) {
  const big = moments.filter((m) => m.tier === "big");
  const small = moments.filter((m) => m.tier === "small");
  const [open, setOpen] = useState(big.length > 0);
  const [toast, setToast] = useState(big.length === 0 && small.length > 0);

  // Everything shown here is marked seen right away, so a reload never replays it.
  useEffect(() => {
    if (moments.length === 0) return;
    void markCelebrated(moments.map((m) => m.code));
    if (big.length > 0) buzz([20, 60, 20, 60, 20, 120, 60]);
    else buzz([12, 40, 12]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(false), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  // Confetti pieces, made once per mount so they don't jump on re-render.
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        x: Math.round(Math.cos((i / 36) * Math.PI * 2) * (90 + (i % 5) * 30)),
        up: -120 - (i % 7) * 22,
        r: (i % 2 ? 1 : -1) * (240 + (i % 4) * 120),
        color: COLORS[i % COLORS.length],
        w: 6 + (i % 3) * 3,
        delay: (i % 6) * 35,
      })),
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (open) {
    const [main, ...more] = big;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Milestone: ${main.label}`}
        onClick={() => {
          setOpen(false);
          if (small.length > 0) setToast(true);
        }}
        className="moment-scrim fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center bg-[#19191c]/85 px-6 text-center text-white"
      >
        <div className="relative flex flex-col items-center">
          <span aria-hidden className="confetti pointer-events-none absolute top-16 left-1/2">
            {pieces.map((p, i) => (
              <span
                key={i}
                className="absolute block rounded-[2px]"
                style={
                  {
                    width: p.w,
                    height: p.w * 1.6,
                    background: p.color,
                    "--x": `${p.x}px`,
                    "--up": `${p.up}px`,
                    "--r": `${p.r}deg`,
                    animationDelay: `${450 + p.delay}ms`,
                  } as React.CSSProperties
                }
              />
            ))}
          </span>
          <Badge />
          <p className="badge-drop mt-6 text-sm font-medium tracking-wide text-white/70 uppercase [animation-delay:350ms]">
            Milestone earned
          </p>
          <h2 className="badge-drop mt-1 max-w-sm font-display text-4xl leading-tight text-balance [animation-delay:450ms]">
            {main.label}
          </h2>
          {main.detail && (
            <p className="badge-drop mt-2 max-w-sm text-lg text-white/85 text-pretty [animation-delay:550ms]">{main.detail}</p>
          )}
          {more.length > 0 && (
            <ul className="badge-drop mt-4 text-sm text-white/75 [animation-delay:650ms]">
              {more.map((m) => (
                <li key={m.code}>Also: {m.label}</li>
              ))}
            </ul>
          )}
          <p className="mt-8 text-sm text-white/60">Tap anywhere to close</p>
        </div>
      </div>
    );
  }

  if (toast && small.length > 0) {
    return (
      <div
        role="status"
        className="moment-toast fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-[#19191c] px-4 py-3 text-white shadow-lg sm:bottom-8"
      >
        <Badge small />
        <div className="min-w-0">
          <p className="font-semibold">{small.map((m) => m.label).join(" · ")}</p>
          {small[0].detail && <p className="text-sm text-white/75">{small[0].detail}</p>}
        </div>
      </div>
    );
  }
  return null;
}

// The badge: a gold medal with a star. Drawn, so it stays sharp at any size.
function Badge({ small = false }: { small?: boolean }) {
  const s = small ? 40 : 132;
  return (
    <svg viewBox="0 0 120 120" width={s} height={s} aria-hidden className={small ? "shrink-0" : "badge-drop drop-shadow-xl"}>
      <path d="M38 6h18l8 30H46z" fill="#9a6417" />
      <path d="M82 6H64l-8 30h18z" fill="#b8893f" />
      <circle cx="60" cy="72" r="42" fill="#e3b04b" />
      <circle cx="60" cy="72" r="34" fill="none" stroke="#9a6417" strokeWidth="3" />
      <path
        d="M60 50l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5L60 83.2l-13 6.8 2.5-14.5L39 65.3l14.5-2.1z"
        fill="#fffdf8"
      />
    </svg>
  );
}
