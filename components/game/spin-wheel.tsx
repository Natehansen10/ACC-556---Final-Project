"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { spin } from "@/app/game-actions";
import { buzz } from "@/components/social";
import { buttonClass } from "@/components/ui";
import { r2 } from "./art";
import { markCoinSource } from "./coin-chip";

type Kind = "laps" | "tokens" | "boost" | "item" | "jackpot";
type Result = { slice: number; kind: string; amount: number; item_name: string | null; n: number };
export type WheelSlice = { kind: Kind; label: string; small: string; span: number; center: number };

const SPIN_MS = 4000;
const FACE_R = 90;
const FILLS = ["#fffdf8", "#efe0c2", "#eef0e4"];

function resultLine(r: Result): string {
  if (r.kind === "jackpot") return `Jackpot: +${r.amount} tokens`;
  if (r.kind === "tokens") return `+${r.amount} tokens`;
  if (r.kind === "laps") return `+${r.amount} ${r.amount === 1 ? "lap" : "laps"}`;
  if (r.kind === "boost") return "1 hour at 2x speed";
  return r.item_name ? `${r.item_name}, free` : "A store item";
}

// A point on the wheel: deg clockwise from the top, radius r.
const at = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [r2(r * Math.sin(a)), r2(-r * Math.cos(a))] as const;
};

// The prize icons, drawn around (0, 0), about 16 units across.
function Icon({ kind }: { kind: Kind }) {
  switch (kind) {
    case "laps":
      return (
        <g fill="none" stroke="#4f6150" strokeWidth="1.9">
          <rect x="-8.5" y="-5.5" width="17" height="11" rx="5.5" />
          <rect x="-4.5" y="-2" width="9" height="4" rx="2" strokeWidth="1.2" />
        </g>
      );
    case "tokens":
      return (
        <g>
          <circle r="7.2" fill="#b8893f" />
          <circle r="4.6" fill="none" stroke="#efe0c2" strokeWidth="1.2" />
        </g>
      );
    case "boost":
      return <path d="M1.8-8.5-5.4 1.4H-.4L-1.8 8.5 5.4-1.4H.4Z" fill="#9a6417" />;
    case "item":
      return (
        <g>
          <rect x="-6.5" y="-2.5" width="13" height="9" rx="1.2" fill="#b05a48" />
          <rect x="-7.5" y="-5.5" width="15" height="3.6" rx="1" fill="#c26a57" />
          <path d="M0-5.5v12M-2.6-5.6C-5-8.6-1.2-9.4 0-5.6 1.2-9.4 5-8.6 2.6-5.6" stroke="#f4efe6" strokeWidth="1.2" fill="none" />
        </g>
      );
    default:
      return <path d="M0-6.2 1.8-2.1 6.2-1.9 2.8 1 4 5.4 0 3 -4 5.4-2.8 1-6.2-1.9-1.8-2.1Z" fill="#fffdf8" />;
  }
}

// The daily spin (Play). Once a day after your first check-in, plus a bonus spin on a 7-day
// streak. The server picks the slice and pays it before the wheel moves; the wheel then turns
// about 4 seconds to land on it, the pointer ticks each peg (a buzz on Android), the rim lights
// chase faster while it turns, and the result pops. Reduced motion: the result just appears.
export function SpinWheel({ slices, spins, canSpin, bonus }: { slices: WheelSlice[]; spins: Result[]; canSpin: boolean; bonus: boolean }) {
  const router = useRouter();
  const last = spins.at(-1) ?? null;
  const [done, setDone] = useState(spins.length);
  const [shown, setShown] = useState<Result | null>(last);
  const [turn, setTurn] = useState(last ? -slices[last.slice].center : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pointer = useRef<SVGSVGElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);

  const allowed = canSpin ? 1 + (bonus ? 1 : 0) : 0;
  const canGo = !busy && done < allowed;

  const go = async () => {
    if (!canGo) return;
    setBusy(true);
    setError(null);
    const res = await spin();
    if (!res.ok || !res.data) {
      setBusy(false);
      setError(res.message);
      return;
    }
    const r = res.data as unknown as Result;
    setDone((d) => d + 1);
    const s = slices[r.slice];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTurn((t) => Math.ceil(t / 360) * 360 + 360 * 6 - s.center + (Math.random() - 0.5) * s.span * 0.55);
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
        buzz(r.kind === "jackpot" ? [10, 40, 10, 40, 30] : [10, 40, 10]);
        markCoinSource(resultRef.current);
        router.refresh();
      },
      reduced ? 0 : SPIN_MS,
    );
  };

  let even = 0;
  return (
    <div className="text-center">
      <div className={`relative mx-auto aspect-square w-full max-w-[17rem] ${busy ? "wheel-spinning" : ""}`}>
        <svg ref={pointer} viewBox="0 0 26 34" className="absolute top-[-10px] left-1/2 z-10 h-[34px] w-[26px] -translate-x-1/2" aria-hidden>
          <path d="M13 33 3.2 12.5a10.6 10.6 0 1 1 19.6 0z" fill="#222428" />
          <circle cx="13" cy="10.5" r="3.6" fill="#b8893f" />
        </svg>
        <svg
          viewBox="-104 -104 208 208"
          className="absolute inset-0"
          style={{
            transform: `rotate(${turn}deg)`,
            transition: busy ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.8, 0.2, 1)` : "none",
            opacity: canSpin || shown ? 1 : 0.45,
          }}
          aria-hidden
        >
          {/* The rim, with 24 lights that take turns. */}
          <circle r="102" fill="#2a2a2e" />
          <g>
            {Array.from({ length: 24 }, (_, i) => {
              const [x, y] = at(i * 15 + 7.5, 96.5);
              return <circle key={i} className="wheel-bulb" cx={x} cy={y} r="2.5" />;
            })}
          </g>
          {slices.map((s, i) => {
            const a0 = s.center - s.span / 2;
            const a1 = s.center + s.span / 2;
            const [x0, y0] = at(a0, FACE_R);
            const [x1, y1] = at(a1, FACE_R);
            const gold = s.kind === "jackpot";
            const fill = gold ? "#b8893f" : FILLS[even++ % 3];
            const [ix, iy] = at(s.center, gold ? 76 : 64);
            const [tx, ty] = at(s.center, gold ? 60 : 45);
            return (
              <g key={i}>
                <path d={`M0 0L${x0} ${y0}A${FACE_R} ${FACE_R} 0 0 1 ${x1} ${y1}Z`} fill={fill} stroke="#e1dcd3" strokeWidth="0.8" />
                <g transform={`translate(${ix} ${iy}) rotate(${r2(s.center)}) scale(${gold ? 0.8 : 1})`}>
                  <Icon kind={s.kind} />
                </g>
                <text
                  transform={`translate(${tx} ${ty}) rotate(${r2(s.center)})`}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={gold ? 7 : 8.5}
                  fontWeight="700"
                  fill={gold ? "#fffdf8" : s.kind === "tokens" ? "#9a6417" : "#34432f"}
                >
                  {s.small}
                </text>
              </g>
            );
          })}
          {/* Pegs at every slice edge catch the pointer. */}
          {slices.map((s, i) => {
            const [x, y] = at(s.center - s.span / 2, FACE_R - 3);
            return <circle key={i} cx={x} cy={y} r="2.4" fill="#fffdf8" stroke="#4a4741" strokeWidth="1" />;
          })}
          <circle r={FACE_R} fill="none" stroke="#4a4741" strokeWidth="1.5" />
          <circle r="15" fill="#222428" />
          <circle r="5.5" fill="#b8893f" />
        </svg>
      </div>
      <p ref={resultRef} className="mt-3 min-h-12 text-sm text-muted" aria-live="polite">
        {shown && !busy ? (
          <span key={`r${done}`} className="check-pop inline-block">
            <span className="block font-display text-xl text-game">{resultLine(shown)}</span>
            {done < allowed ? "Your 7-day streak earned a bonus spin" : "Back tomorrow"}
          </span>
        ) : busy ? (
          ""
        ) : canSpin ? (
          bonus ? "Unlocked by today's check-in. Your streak adds a bonus spin." : "Unlocked by today's check-in"
        ) : (
          "Check in a goal to spin"
        )}
      </p>
      {done < allowed && (
        <button type="button" onClick={go} disabled={!canGo} className={`${buttonClass} mt-2`}>
          {busy ? "Spinning…" : done === 1 ? "Bonus spin" : "Spin"}
        </button>
      )}
      <p className="sr-only">Slices: {slices.map((s) => s.label).join(", ")}.</p>
      {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
