"use client";

import { useEffect, useRef, useState } from "react";
import { buzz } from "./social";
import { CheckIcon } from "./ui";

// The day ring on "Your goals": fills as you check in. When the last goal is done it closes,
// turns olive, and (only right after that tap, never on page load) throws a small burst.
const R = 16;
const C = 2 * Math.PI * R;
const SPECKS = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

export function DayRing({ done, total }: { done: number; total: number }) {
  const all = total > 0 && done === total;
  const before = useRef(all);
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    if (all && !before.current) {
      setCelebrate(true);
      buzz([14, 60, 14, 60, 30]);
      const t = setTimeout(() => setCelebrate(false), 1000);
      before.current = all;
      return () => clearTimeout(t);
    }
    before.current = all;
  }, [all]);

  return (
    <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
      {celebrate && (
        <>
          <span className="ring-glow absolute inset-1 rounded-full bg-success-500" />
          <span className="burst absolute inset-0">
            {SPECKS.map((a, i) => (
              <span
                key={a}
                className={`absolute top-1/2 left-1/2 -mt-1 -ml-1 h-2 w-2 rounded-full ${
                  i % 3 === 0 ? "bg-heart" : i % 3 === 1 ? "bg-success-600" : "bg-[var(--viz-1)]"
                }`}
                style={{ "--a": `${a}deg`, "--d": `${30 + (i % 3) * 8}px` } as React.CSSProperties}
              />
            ))}
          </span>
        </>
      )}
      <svg viewBox="0 0 40 40" className="h-11 w-11 -rotate-90">
        <circle cx="20" cy="20" r={R} fill="none" strokeWidth="4" className="stroke-accent-200" />
        <circle
          cx="20"
          cy="20"
          r={R}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={total > 0 ? C * (1 - done / total) : C}
          className={`transition-[stroke-dashoffset,stroke] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            all ? "stroke-success-600" : "stroke-accent-700"
          }`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">
        {all ? <CheckIcon className={`h-4 w-4 text-success-700 ${celebrate ? "check-pop" : ""}`} /> : `${done}/${total}`}
      </span>
    </span>
  );
}
