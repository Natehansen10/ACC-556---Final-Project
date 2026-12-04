"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { spin } from "@/app/game-actions";
import { buzz } from "@/components/social";
import { buttonClass } from "@/components/ui";
import { r2 } from "./art";
import { markCoinSource } from "./coin-chip";

type Result = { slice: number; kind: string; amount: number; item_name: string | null };

const FILLS = ["#fffdf8", "#efe0c2", "#eef0e4", "#fffdf8", "#efe0c2", "#eef0e4", "#f6e8e2", "#efe0c2"];
const SPIN_MS = 4000;

function resultLine(r: Result): string {
  if (r.kind === "tokens") return `+${r.amount} tokens`;
  if (r.kind === "laps") return `+${r.amount} ${r.amount === 1 ? "lap" : "laps"}`;
  if (r.kind === "boost") return "1 hour at 2x speed";
  return r.item_name ? `${r.item_name}, free` : "A store item";
}

// The daily spin (Play). Once a day, after your first check-in. The server picks the slice and
// pays it before the wheel moves; the wheel then turns about 4 seconds to land on it, the pointer
// ticks each peg (a buzz on Android), and the result pops. Reduced motion: the result just appears.
export function SpinWheel({ labels, today, canSpin }: { labels: string[]; today: Result | null; canSpin: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(today);
  const [shown, setShown] = useState<Result | null>(today);
  const [turn, setTurn] = useState(today ? -today.slice * 45 : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pointer = useRef<SVGSVGElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);

  const go = async () => {
    if (busy || result || !canSpin) return;
    setBusy(true);
    setError(null);
    const res = await spin();
    if (!res.ok || !res.data) {
      setBusy(false);
      setError(res.message);
      return;
    }
    const r = res.data as unknown as Result;
    setResult(r);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTurn(360 * 6 - r.slice * 45 + (Math.random() - 0.5) * 24);
    if (!reduced) {
      // A tick per peg: quick at first, slower as the wheel winds down.
      let t = 0;
      for (let i = 0; i < 40; i++) {
        t += 30 + i * i * 0.9;
        if (t > SPIN_MS - 200) break;
        setTimeout(() => {
          pointer.current?.classList.remove("peg-tick");
          void pointer.current?.getBoundingClientRect();
          pointer.current?.classList.add("peg-tick");
          buzz(4);
        }, t);
      }
    }
    setTimeout(
      () => {
        setShown(r);
        setBusy(false);
        buzz([10, 40, 10]);
        markCoinSource(resultRef.current);
        router.refresh();
      },
      reduced ? 0 : SPIN_MS,
    );
  };

  return (
    <div className="text-center">
      <div className="relative mx-auto aspect-square w-full max-w-[17rem]">
        <svg ref={pointer} viewBox="0 0 22 26" className="absolute top-[-6px] left-1/2 z-10 h-[26px] w-[22px] -translate-x-1/2" aria-hidden>
          <path d="M11 25 L2 6 a9 9 0 0 1 18 0z" fill="#222428" />
        </svg>
        <svg
          viewBox="-100 -100 200 200"
          className="absolute inset-0"
          style={{
            transform: `rotate(${turn}deg)`,
            transition: busy ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.8, 0.2, 1)` : "none",
            opacity: canSpin || result ? 1 : 0.45,
          }}
          aria-hidden
        >
          {labels.map((label, i) => {
            const a0 = (i / 8) * 2 * Math.PI - Math.PI / 2 - Math.PI / 8;
            const a1 = a0 + Math.PI / 4;
            const r = 96;
            const deg = (((a0 + a1) / 2) * 180) / Math.PI;
            const isTokens = /token/.test(label);
            return (
              <g key={i}>
                <path
                  d={`M0 0 L${r2(r * Math.cos(a0))} ${r2(r * Math.sin(a0))} A${r} ${r} 0 0 1 ${r2(r * Math.cos(a1))} ${r2(r * Math.sin(a1))} Z`}
                  fill={FILLS[i]}
                  stroke="#e1dcd3"
                />
                <text
                  transform={`rotate(${deg}) translate(58 0) rotate(90)`}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={isTokens ? "#9a6417" : "#34432f"}
                >
                  {label}
                </text>
                <circle cx={r2(94 * Math.cos(a0))} cy={r2(94 * Math.sin(a0))} r="2.4" fill="#4a4741" />
              </g>
            );
          })}
          <circle r="96" fill="none" stroke="#4a4741" strokeWidth="2" />
          <circle r="16" fill="#222428" />
          <circle r="5" fill="#b8893f" />
        </svg>
      </div>
      <p ref={resultRef} className="mt-3 min-h-12 text-sm text-muted" aria-live="polite">
        {shown ? (
          <span key="r" className="check-pop inline-block">
            <span className="block font-display text-xl text-game">{resultLine(shown)}</span>
            Back tomorrow
          </span>
        ) : canSpin ? (
          "Unlocked by today's check-in"
        ) : (
          "Check in a goal to spin"
        )}
      </p>
      {!result && (
        <button type="button" onClick={go} disabled={!canSpin || busy} className={`${buttonClass} mt-2`}>
          {busy ? "Spinning…" : "Spin"}
        </button>
      )}
      {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
