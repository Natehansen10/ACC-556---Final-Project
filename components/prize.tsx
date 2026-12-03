import Link from "next/link";
import { formatNames, formatShortMonth } from "@/lib/format";
import type { ShelfPrize } from "@/lib/prizes";
import { Avatar, ChevronIcon, titleClass } from "./ui";

// Today: this month's prize and where you stand. Your completion so far as a bar with a mark at
// the prize line (90%). Past the line, the bar turns gold and shines: you've locked it in.
// The rate counts check-ins against the WHOLE month's target, the same rule the award uses,
// so it climbs through the month and can't drop (check-ins only add up).
export function PrizeCard({
  monthLabel,
  title,
  details,
  checkins,
  target,
  toWin,
  prizePct,
  lockedIn,
  daysLeft,
  isAdmin,
}: {
  monthLabel: string; // "December"
  title: string | null; // null = no prize named yet
  details: string | null;
  checkins: number;
  target: number;
  toWin: number; // check-ins needed to finish above prizePct
  prizePct: number;
  lockedIn: string[]; // first names of the OTHER people already past the line
  daysLeft: number; // including today
  isAdmin: boolean;
}) {
  const pct = (100 * checkins) / target;
  const won = checkins >= toWin;
  const need = toWin - checkins;
  return (
    <Link
      href="/leaderboard"
      className={`rise group flex items-center gap-3 rounded-[24px] border px-4 py-3 [animation-delay:45ms] ${
        won ? "border-transparent bg-[var(--viz-track)]" : "border-divider bg-surface"
      }`}
    >
      <Trophy won={won} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted">{monthLabel} prize</span>
        <span className="block font-semibold text-pretty break-words">
          {title ?? `Finish above ${prizePct}%`}
          {details && <span className="font-normal text-muted"> · {details}</span>}
        </span>
        <span className="relative mt-1.5 block h-2.5 w-full max-w-sm" aria-hidden>
          <span className="absolute inset-0 overflow-hidden rounded-full bg-accent-200">
            <span
              className={`grow-x block h-full rounded-full ${won ? "prize-shine bg-[var(--viz-1)]" : "bg-accent-700"}`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </span>
          <span
            className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-[var(--viz-1)] outline-1 outline-surface"
            style={{ left: `${prizePct}%` }}
          />
        </span>
        <span className="mt-1 block text-sm text-pretty tabular-nums">
          {won ? (
            <span className="font-semibold text-[#6b4510]">Locked in at {Math.floor(pct)}%.</span>
          ) : (
            <span className="font-medium">
              {need} more check-in{need === 1 ? "" : "s"} to win.
            </span>
          )}
        </span>
        <span className="block text-sm text-muted text-pretty tabular-nums">
          {!won && `${Math.floor(pct)}% now, ${daysLeft} day${daysLeft === 1 ? "" : "s"} left. `}
          {lockedIn.length > 0 && `${formatNames(lockedIn)} ${lockedIn.length === 1 ? "is" : "are"} locked in${won ? " too" : ""}. `}
          {!title && isAdmin && <span className="text-accent-700">Name the prize on the Leaderboard.</span>}
        </span>
      </span>
      <ChevronIcon className="h-4 w-4 shrink-0 text-muted group-hover:text-foreground" />
    </Link>
  );
}

function Trophy({ won }: { won: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden>
      <circle cx="24" cy="24" r="23" fill={won ? "#fffdf8" : "var(--color-accent-100)"} />
      <path d="M16 12h16v8a8 8 0 0 1-16 0z" fill={won ? "#e3b04b" : "#cda766"} />
      <path d="M16 14h-4a4 4 0 0 0 4 6M32 14h4a4 4 0 0 1-4 6" fill="none" stroke={won ? "#b8893f" : "#b8a27a"} strokeWidth="2" />
      <path d="M22 27h4v5h-4z" fill={won ? "#b8893f" : "#b8a27a"} />
      <rect x="17" y="33" width="14" height="3" rx="1" fill={won ? "#9a6417" : "#9b8a6a"} />
    </svg>
  );
}

// Leaderboard: every prize the family has awarded, newest first. What it was, and who won it.
export function PrizeShelf({ prizes }: { prizes: ShelfPrize[] }) {
  return (
    <section aria-labelledby="shelf-title" id="shelf" className="scroll-mt-24">
      <h2 id="shelf-title" className={`${titleClass} mb-3`}>
        Prize shelf
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {prizes.map((p) => (
          <li
            key={p.month}
            className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${p.winners.length > 0 ? "bg-[var(--viz-track)]" : "bg-accent-100"}`}
          >
            <span className="w-12 shrink-0 text-center">
              <span className="block font-display text-lg leading-none">{formatShortMonth(p.month).split(" ")[0]}</span>
              <span className="block text-xs text-muted tabular-nums">{p.month.slice(0, 4)}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-pretty break-words">{p.title ?? "The monthly prize"}</span>
              <span className="block truncate text-sm text-muted">
                {p.winners.length === 0 ? "No winner" : p.winners.map((w) => w.full_name.split(" ")[0]).join(", ")}
              </span>
            </span>
            {p.winners.length > 0 && (
              <span className="flex shrink-0 items-center" aria-hidden>
                {p.winners.slice(0, 4).map((w, i) => (
                  <span key={w.id} className={`rounded-full outline-2 outline-[var(--viz-track)] ${i > 0 ? "-ml-2" : ""}`}>
                    <Avatar id={w.id} name={w.full_name} photo={w.avatar_url} size={28} />
                  </span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
