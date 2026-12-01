import Link from "next/link";
import { pct } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/queries";
import { CheckIcon } from "./ui";

// The podium: everyone in the month's ranking on a lit stage, like a medal ceremony.
// First place stands in the middle on the tallest block. Second is on their left, third on their
// right, then fourth and fifth, each a step lower. Everyone from sixth place down shares the
// same low step. The blocks rise, then people step up from the lowest place to the highest.
//
// A block's height comes from the PLACE, not the position: two people tied for first both stand
// on a first-place block. The full ranking, with bars and goals, is still listed below.

const RING = { 1: "#d9b23c", 2: "#a9adb4", 3: "#c0814a" } as const; // gold, silver, bronze
const OTHER_RING = "#cfc9bf";
// Block heights in px by place (1 to 5), then one shared height for sixth and lower.
const HEIGHTS = { wide: [168, 132, 104, 80, 60, 40], phone: [112, 88, 68, 52, 40, 28] };

const SPARKS = [
  [6, 16], [15, 38], [27, 10], [39, 24], [57, 13], [69, 33], [82, 11], [93, 28], [49, 6], [22, 52], [78, 50],
];

const level = (r: LeaderboardRow) => Math.min(r.place ?? 6, 6); // 1..5, and 6 = "sixth or lower"

// Center-out: first in the middle, then alternating left and right. For eight people the
// stage reads 8 6 4 2 1 3 5 7.
function centerOut<T>(rows: T[]): T[] {
  const out: T[] = [];
  rows.forEach((r, i) => (i % 2 === 0 ? out.push(r) : out.unshift(r)));
  return out;
}

export function Podium({
  rows, // ranked people, first place first
  prizePct,
  inProgress,
}: {
  rows: LeaderboardRow[];
  prizePct: number;
  inProgress: boolean;
}) {
  if (rows.length === 0) return null;
  // Nobody has checked in yet (a month's first day): everyone would tie for first and wear a
  // crown at 0%. Show the empty stage instead.
  const empty = rows.every((r) => r.checkins === 0);
  const steps = rows.length; // for the stagger: the lowest place steps up first
  const stand = (r: LeaderboardRow, size: "wide" | "phone") => (
    <Stand
      key={r.id}
      row={r}
      size={size}
      prizePct={prizePct}
      delay={300 + (steps - 1 - rows.indexOf(r)) * 140}
    />
  );
  // Phones: five across at most. The top five get the staggered row; the rest stand in a second row.
  const phoneTop = centerOut(rows.slice(0, 5));
  const phoneRest = rows.slice(5);

  return (
    <div
      className="relative isolate overflow-hidden rounded-xl border border-divider bg-track px-2 pt-7 sm:px-6 sm:pt-10"
      role="group"
      aria-label={inProgress ? "The podium so far this month" : "The podium"}
    >
      {/* Stage lights: soft beams from the top, and a few sparks. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {[14, 38, 62, 86].map((x, i) => (
          <span
            key={x}
            className="spotlight absolute top-0 h-full w-1/2 -translate-x-1/2"
            style={{ left: `${x}%`, animationDelay: `${i * 700}ms` }}
          />
        ))}
        {SPARKS.map(([x, y], i) => (
          <span
            key={i}
            className="twinkle absolute h-1.5 w-1.5 rounded-full"
            style={{ left: `${x}%`, top: `${y}%`, background: i % 3 === 0 ? "#d9b23c" : i % 3 === 1 ? "#b05a48" : "#fffdf8", animationDelay: `${i * 290}ms` }}
          />
        ))}
      </div>

      {empty ? (
        <p className="flex min-h-40 items-center justify-center pb-7 text-center text-sm text-muted text-pretty sm:min-h-52 sm:pb-10">
          The podium fills after the first check-in of the month.
        </p>
      ) : (
      <>
      {/* Laptops and tablets: everyone in one row. */}
      <ol className="mx-auto hidden max-w-6xl items-end justify-center gap-2 sm:flex lg:gap-3">
        {centerOut(rows).map((r) => stand(r, "wide"))}
      </ol>

      {/* Phones: the top five, then everyone else on the shared low step. */}
      <div className="sm:hidden">
        <ol className="flex items-end justify-center gap-1">{phoneTop.map((r) => stand(r, "phone"))}</ol>
        {phoneRest.length > 0 && (
          <ol className="mt-5 flex flex-wrap items-end justify-center gap-1 border-t border-divider pt-5">
            {phoneRest.map((r) => stand(r, "phone"))}
          </ol>
        )}
      </div>
      </>
      )}
    </div>
  );
}

function Stand({
  row: r,
  size,
  prizePct,
  delay,
}: {
  row: LeaderboardRow;
  size: "wide" | "phone";
  prizePct: number;
  delay: number;
}) {
  const lv = level(r);
  const ring = lv <= 3 ? RING[lv as 1 | 2 | 3] : OTHER_RING;
  const above = r.pct !== null && r.pct > prizePct;
  const first = r.full_name.split(" ")[0];
  const wide = size === "wide";
  const avatar = wide
    ? lv === 1
      ? "h-20 w-20 text-3xl lg:h-24 lg:w-24 lg:text-4xl"
      : lv <= 3
        ? "h-14 w-14 text-xl lg:h-16 lg:w-16 lg:text-2xl"
        : "h-12 w-12 text-lg"
    : lv === 1
      ? "h-14 w-14 text-xl"
      : "h-11 w-11 text-base";

  return (
    <li className={`flex min-w-0 flex-col items-center ${wide ? "flex-1" : "w-[19%]"}`} style={wide ? { maxWidth: "9.5rem" } : undefined}>
      <Link
        href={`/people/${r.id}`}
        className="podium-step group flex w-full flex-col items-center rounded-xl pb-2 outline-offset-4"
        style={{ animationDelay: `${delay}ms` }}
      >
        {lv === 1 && <Crown small={!wide} />}
        <span
          className={`press flex items-center justify-center rounded-full bg-surface font-display text-foreground ${avatar}`}
          style={{ boxShadow: `0 0 0 ${lv <= 3 ? 4 : 3}px ${ring}${lv <= 3 ? `, 0 0 24px 2px ${ring}88` : ""}` }}
        >
          {first[0]}
        </span>
        <span className={`mt-2 max-w-full truncate px-0.5 font-semibold group-hover:underline ${wide ? "lg:text-lg" : "text-sm"}`}>{first}</span>
        <span className={`font-display tabular-nums ${wide ? "text-lg" : "text-sm"}`}>{pct(r.pct)}</span>
        {wide && (
          <span className="text-xs text-muted tabular-nums">
            {r.checkins} of {r.target}
          </span>
        )}
        {(r.won || above) && (
          <span
            className="mt-1 inline-flex items-center gap-1 rounded-full bg-success-600 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white"
            title={r.won ? "Prize winner" : `Above ${prizePct}%`}
          >
            <CheckIcon className="h-3 w-3" />
            <span className="sr-only">{r.won ? "Prize winner" : `Above ${prizePct}%`}</span>
            {wide && <span aria-hidden className="hidden lg:inline">{r.won ? "Winner" : `${prizePct}%+`}</span>}
          </span>
        )}
      </Link>
      <div
        className="podium-block flex w-full items-start justify-center rounded-t-lg border-x border-divider bg-surface pt-1.5 sm:rounded-t-xl sm:pt-2"
        style={{ height: HEIGHTS[size][lv - 1], borderTop: `4px solid ${ring}` }}
      >
        <span className={`font-display leading-none text-accent-800 ${wide ? (lv <= 3 ? "text-4xl lg:text-5xl" : "text-2xl") : lv <= 3 ? "text-2xl" : "text-base"}`}>
          <span className="sr-only">Place </span>
          {r.place}
        </span>
      </div>
    </li>
  );
}

function Crown({ small }: { small: boolean }) {
  return (
    <svg viewBox="0 0 40 24" className={`crown mb-1.5 ${small ? "h-4 w-7" : "h-6 w-10"}`} aria-hidden>
      <path d="M4 20 L2 6 L12 13 L20 2 L28 13 L38 6 L36 20 Z" fill="#d9b23c" stroke="#b8922a" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="2" cy="6" r="2" fill="#d9b23c" />
      <circle cx="20" cy="2" r="2" fill="#d9b23c" />
      <circle cx="38" cy="6" r="2" fill="#d9b23c" />
    </svg>
  );
}
