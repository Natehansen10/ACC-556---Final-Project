import Link from "next/link";
import { pct } from "@/lib/format";
import type { GoalBreakdownRow, LeaderboardRow } from "@/lib/queries";
import { Tip } from "./charts";
import { Avatar } from "./ui";

// "The race": everyone in the month's ranking as runners on a track, under the podium.
// Each person has a lane. Their circle runs from the start to their completion rate, and the
// dashed line is the prize line: finish the month past it and you win.
// Same numbers as the podium (the leaderboard query); this just shows how close everyone is.

export function Race({
  rows, // ranked people, first place first
  breakdown,
  prizePct,
  pace, // 0..100: where an on-track rate would be today (only while the month is running)
  showTitle = true, // false when a disclosure above already names it
}: {
  rows: LeaderboardRow[];
  breakdown: GoalBreakdownRow[];
  prizePct: number;
  pace?: number;
  showTitle?: boolean;
}) {
  // The track ends at 100%, or a little past the leader when someone is over 100%.
  const top = Math.max(100, Math.ceil(Math.max(...rows.map((r) => r.pct ?? 0)) / 10) * 10);
  const x = (v: number) => (Math.min(Math.max(v, 0), top) / top) * 100;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        {showTitle ? <h3 className="font-display text-lg">The race to {prizePct}%</h3> : <span />}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
          <li className="flex items-center gap-1.5">
            <span className="h-3.5 border-l-2 border-dashed border-success-600" />
            Prize line ({prizePct}%)
          </li>
          {pace !== undefined && (
            <li className="flex items-center gap-1.5">
              <span className="h-3.5 w-0.5 rounded-full bg-foreground/60" />
              On pace today
            </li>
          )}
        </ul>
      </div>

      <ol className="flex flex-col gap-2.5">
        {rows.map((r, i) => {
          const p = r.pct ?? 0;
          const won = r.won || p > prizePct;
          const goals = breakdown.filter((b) => b.user_id === r.id);
          const first = r.full_name.split(" ")[0];
          return (
            <li key={r.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[1.75rem_7.5rem_minmax(0,1fr)_5.5rem] sm:gap-x-3">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                  won ? "bg-success-600 text-white" : "bg-accent-200"
                }`}
              >
                <span className="sr-only">Place </span>
                {r.place}
              </span>
              <Link href={`/people/${r.id}`} className="min-w-0 truncate font-semibold hover:underline">
                {first}
              </Link>
              <span className="text-right text-sm tabular-nums sm:order-last">
                <span className={`font-display text-base ${won ? "text-success-700" : ""}`}>{pct(r.pct)}</span>
                <span className="block text-xs text-muted">
                  {r.checkins} of {r.target}
                </span>
              </span>

              {/* The lane. The circle's position is the rate; it runs there when the page opens. */}
              <div className="race-lane relative col-span-3 h-11 rounded-full bg-accent-100 sm:col-span-1">
                <span
                  aria-hidden
                  className={`grow-x absolute inset-y-1.5 left-1.5 rounded-full ${won ? "bg-success-100" : "bg-accent-200"}`}
                  style={{ width: `calc(${x(p)}% - 0.75rem)`, animationDelay: `${i * 70}ms` }}
                />
                <span
                  aria-hidden
                  className="absolute inset-y-0 border-l-2 border-dashed border-success-600/80"
                  style={{ left: `${x(prizePct)}%` }}
                />
                {pace !== undefined && pace > 0 && pace < 100 && (
                  <span aria-hidden className="absolute inset-y-1 w-0.5 rounded-full bg-foreground/50" style={{ left: `${x(pace)}%` }} />
                )}
                <span
                  className="race-runner absolute top-1/2 left-0"
                  style={{ "--p": x(p), animationDelay: `${i * 70}ms` } as React.CSSProperties}
                >
                  <Tip
                    value={`${first}: ${pct(r.pct)}`}
                    detail={goals.map((g) => `${g.title}, ${g.checkins} of ${g.target}`).join("; ") || `${r.checkins} of ${r.target}`}
                    align={x(p) > 60 ? "right" : "left"}
                    className="-translate-x-1/2 -translate-y-1/2 !rounded-full"
                  >
                    <Avatar id={r.id} name={r.full_name} size={38} done={won} photo={r.avatar_url} />
                  </Tip>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex justify-between text-xs text-muted tabular-nums" aria-hidden>
        <span>Start</span>
        <span>{top}%</span>
      </p>
    </div>
  );
}
