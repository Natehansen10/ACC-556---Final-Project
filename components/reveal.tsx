"use client";

import { useEffect, useRef, useState } from "react";
import { buzz } from "./social";
import { buttonClass, secondaryButtonClass } from "./ui";

// The prize reveal: a full-screen moment for the end of the month. Places count up from last
// to first, one at a time, each bar filling as its number climbs. Then the winners land.
// It only reads the leaderboard rows it is given: it changes nothing.

export type RevealRow = { name: string; pct: number; place: number; won: boolean };

const SPECKS = Array.from({ length: 28 }, (_, i) => i);

export function PrizeReveal({
  monthLabel,
  familyName,
  rows, // in leaderboard order: first place first
  prizePct,
  awarded,
  autoPlay,
}: {
  monthLabel: string;
  familyName: string;
  rows: RevealRow[];
  prizePct: number;
  awarded: boolean;
  autoPlay: boolean;
}) {
  const [open, setOpen] = useState(autoPlay);
  // step 0 = title card. step k (1..n) = k people shown, from last place up. n + 1 = winners.
  const [step, setStep] = useState(0);
  const n = rows.length;
  const winners = rows.filter((r) => (awarded ? r.won : r.pct > prizePct));

  useEffect(() => {
    if (!open || step > n) return;
    // The title card and the top three get a longer beat.
    const remaining = n - step;
    const wait = step === 0 ? 1900 : remaining < 3 ? 2100 : 1200;
    const t = setTimeout(() => {
      setStep((s) => s + 1);
      buzz(step + 1 > n ? [20, 60, 20, 60, 60] : 10);
    }, wait);
    return () => clearTimeout(t);
  }, [open, step, n]);

  // Close on Escape, and keep the page behind from scrolling.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const play = () => {
    setStep(0);
    setOpen(true);
  };

  if (!open) {
    return (
      <button type="button" onClick={play} className={buttonClass}>
        <PlayIcon />
        Play the reveal
      </button>
    );
  }

  const shown = rows.slice(n - Math.min(step, n)); // the last `step` rows = lowest places first
  const finished = step > n;

  return (
    <div role="dialog" aria-modal="true" aria-label={`${monthLabel} results`} className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{familyName}</p>
            <h2 className="font-display text-[2rem] leading-tight sm:text-[2.75rem]">{monthLabel}</h2>
          </div>
          <button type="button" onClick={() => setOpen(false)} className={secondaryButtonClass}>
            Close
          </button>
        </div>

        {step === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p key="intro" className="reveal-in font-display text-[2.5rem] leading-tight text-balance sm:text-[3.5rem]">
              The results are in.
            </p>
            <p className="reveal-in mt-3 text-muted [animation-delay:500ms]">
              Finish above {prizePct}% and you win the prize.
            </p>
          </div>
        ) : (
          <div className="mt-6 flex flex-1 flex-col">
            {finished && (
              <div className="reveal-in relative mb-5 rounded-[24px] bg-success-600 px-5 py-5 text-center text-white">
                <span aria-hidden className="confetti pointer-events-none absolute inset-x-0 top-1/2">
                  {SPECKS.map((i) => (
                    <span
                      key={i}
                      style={
                        {
                          "--a": `${(i * 360) / SPECKS.length + (i % 2) * 7}deg`,
                          "--d": `${110 + (i % 5) * 38}px`,
                          background: ["#b05a48", "#eef0e4", "#b8893f", "#fffdf8"][i % 4],
                          animationDelay: `${(i % 4) * 40}ms`,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </span>
                {winners.length > 0 ? (
                  <>
                    <p className="text-sm text-white/80">
                      {awarded ? "Prize winners" : `Above ${prizePct}%`}
                    </p>
                    <p className="mt-1 font-display text-[1.75rem] leading-tight text-balance sm:text-[2.25rem]">
                      {new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(winners.map((w) => w.name))}
                    </p>
                  </>
                ) : (
                  <p className="font-display text-xl">No one finished above {prizePct}% this month.</p>
                )}
              </div>
            )}
            <ol className="flex flex-col gap-2">
              {shown.map((r) => (
                <RevealLine key={r.name + r.place} row={r} big={r.place <= 3} highlight={finished && winners.includes(r)} />
              ))}
            </ol>
            {!finished && (
              <p className="mt-4 text-center text-sm text-muted tabular-nums" aria-live="polite">
                {n - step > 0 ? `${n - step} to go` : "And the winners are…"}
              </p>
            )}
            {finished && (
              <div className="mt-6 flex justify-center gap-3">
                <button type="button" onClick={play} className={secondaryButtonClass}>
                  Play again
                </button>
                <button type="button" onClick={() => setOpen(false)} className={buttonClass}>
                  Done
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RevealLine({ row, big, highlight }: { row: RevealRow; big: boolean; highlight: boolean }) {
  const shownPct = useCountUp(row.pct, 900);
  return (
    <li
      className={`reveal-in flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors duration-500 ${
        highlight ? "border-transparent bg-success-100" : "border-divider bg-surface"
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors duration-500 ${
          highlight ? "bg-success-600 text-white" : "bg-accent-200"
        }`}
      >
        {row.place}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className={`truncate font-semibold ${big ? "text-lg" : ""}`}>{row.name}</span>
          <span className={`font-display tabular-nums ${big ? "text-xl" : ""}`}>{shownPct.toFixed(1)}%</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-accent-200">
          <div
            className={`reveal-bar h-full rounded-full ${highlight ? "bg-success-600" : "bg-accent-700"}`}
            style={{ width: `${Math.min(row.pct, 100)}%` }}
          />
        </div>
      </div>
    </li>
  );
}

// Counts from 0 up to `to` over `ms`, easing out. Jumps straight there under reduced motion.
function useCountUp(to: number, ms: number) {
  const [value, setValue] = useState(0);
  const frame = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      frame.current = requestAnimationFrame(() => setValue(to));
      return () => cancelAnimationFrame(frame.current);
    }
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - start) / ms, 1);
      setValue(to * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [to, ms]);
  return value;
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M6.5 4.3v11.4a.8.8 0 0 0 1.2.7l9-5.7a.8.8 0 0 0 0-1.4l-9-5.7a.8.8 0 0 0-1.2.7z" />
    </svg>
  );
}
