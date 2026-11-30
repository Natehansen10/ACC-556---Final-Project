import Link from "next/link";
import { pct } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/queries";
import { CheckIcon } from "./ui";

// The podium: the top three places of the month on a lit stage, like a medal ceremony.
// Second place stands on the left, first in the middle, third on the right. The blocks rise,
// then each person steps up (third, second, then first). The full ranking is still listed below.
//
// A block's height comes from the PLACE, not the position: two people tied for first both
// stand on a first-place block.

const MEDAL = {
  1: { name: "Gold", ring: "#d9b23c", block: "h-32 sm:h-40", delay: 900 },
  2: { name: "Silver", ring: "#b9bcc2", block: "h-24 sm:h-28", delay: 600 },
  3: { name: "Bronze", ring: "#c0814a", block: "h-16 sm:h-20", delay: 300 },
} as const;

const SPARKS = [
  [8, 14], [17, 34], [29, 9], [41, 22], [58, 12], [70, 30], [83, 10], [92, 26], [50, 5], [24, 48], [77, 46],
];

export function Podium({
  rows, // ranked people, first place first
  prizePct,
  inProgress,
}: {
  rows: LeaderboardRow[];
  prizePct: number;
  inProgress: boolean;
}) {
  const top = rows.slice(0, 3);
  if (top.length === 0) return null;
  // Stage order: second, first, third. With fewer than three people, just stand them in order.
  const stage = top.length === 3 ? [top[1], top[0], top[2]] : top;

  return (
    <div
      className="relative isolate overflow-hidden rounded-xl bg-accent-900 px-3 pt-8 text-white sm:px-8 sm:pt-10"
      role="group"
      aria-label={inProgress ? "The podium so far this month" : "The podium"}
    >
      {/* Stage lights: three soft beams from the top, and a few sparks in the dark. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {[18, 50, 82].map((x, i) => (
          <span
            key={x}
            className="spotlight absolute top-0 h-full w-1/2 -translate-x-1/2"
            style={{ left: `${x}%`, animationDelay: `${i * 700}ms` }}
          />
        ))}
        {SPARKS.map(([x, y], i) => (
          <span
            key={i}
            className="twinkle absolute h-1 w-1 rounded-full bg-white"
            style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 290}ms` }}
          />
        ))}
      </div>

      <ol className="mx-auto flex max-w-2xl items-end justify-center gap-2 sm:gap-4">
        {stage.map((r) => {
          const place = Math.min(r.place ?? 3, 3) as 1 | 2 | 3;
          const m = MEDAL[place];
          const above = r.pct !== null && r.pct > prizePct;
          const first = r.full_name.split(" ")[0];
          return (
            <li key={r.id} className="flex min-w-0 flex-1 flex-col items-center">
              <Link
                href={`/people/${r.id}`}
                className="podium-step group flex w-full flex-col items-center rounded-xl pb-2 outline-offset-4"
                style={{ animationDelay: `${m.delay}ms` }}
              >
                {place === 1 && <Crown />}
                <span
                  className={`flex items-center justify-center rounded-full bg-surface font-display text-foreground press ${
                    place === 1 ? "h-20 w-20 text-3xl sm:h-24 sm:w-24 sm:text-4xl" : "h-14 w-14 text-xl sm:h-16 sm:w-16 sm:text-2xl"
                  }`}
                  style={{ boxShadow: `0 0 0 4px ${m.ring}, 0 0 28px 2px ${m.ring}66` }}
                >
                  {first[0]}
                </span>
                <span className="mt-2.5 max-w-full truncate px-1 font-semibold group-hover:underline sm:text-lg">{first}</span>
                <span className="font-display text-lg tabular-nums sm:text-xl" style={{ color: m.ring }}>
                  {pct(r.pct)}
                </span>
                <span className="text-xs text-white/70 tabular-nums">
                  {r.checkins} of {r.target}
                </span>
                {(r.won || above) && (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-success-600 px-2 py-0.5 text-xs font-semibold whitespace-nowrap">
                    <CheckIcon className="h-3 w-3" />
                    {r.won ? (
                      <>
                        {/* Three chips side by side are tight on a phone: use the short word there. */}
                        <span className="sm:hidden">Winner</span>
                        <span className="hidden sm:inline">Prize winner</span>
                      </>
                    ) : (
                      `Above ${prizePct}%`
                    )}
                  </span>
                )}
              </Link>
              <div
                className={`podium-block flex w-full items-start justify-center rounded-t-xl pt-2 sm:pt-3 ${m.block}`}
                style={{ background: `linear-gradient(180deg, #fffdf8 0%, #e6dfd3 100%)`, borderTop: `4px solid ${m.ring}` }}
              >
                <span className="font-display text-4xl leading-none text-accent-800 sm:text-5xl">
                  <span className="sr-only">
                    {m.name}, place{" "}
                  </span>
                  {r.place}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Crown() {
  return (
    <svg viewBox="0 0 40 24" className="crown mb-1.5 h-6 w-10" aria-hidden>
      <path d="M4 20 L2 6 L12 13 L20 2 L28 13 L38 6 L36 20 Z" fill="#d9b23c" stroke="#b8922a" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="2" cy="6" r="2" fill="#d9b23c" />
      <circle cx="20" cy="2" r="2" fill="#d9b23c" />
      <circle cx="38" cy="6" r="2" fill="#d9b23c" />
    </svg>
  );
}
