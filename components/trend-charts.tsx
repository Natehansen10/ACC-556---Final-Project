import type { ReactNode } from "react";
import { Tip } from "./charts";
import { Avatar, FlameIcon, personTint } from "./ui";

// The Trends pictures. Each is drawn on the server from the same rows the report's SQL returned
// (the table under the chart shows those rows). No chart library.
//   Monthly  -> a line per person across the months, with the prize line at 90%
//   Weekly   -> a grid of bubbles: one per person per week, bigger = closer to their weekly goal
//   Streaks  -> a chain of links per goal: filled = the streak now, outlined = the longest ever
//   Weekdays -> seven columns, the family's best day picked out
// Each also gets a one-sentence headline (the "insight" functions at the bottom of this file),
// so you know what you are looking at before you read a single number.

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const first = (name: string) => name.split(" ")[0];

// Report rows carry names, not ids. `ids` maps a full name back to the person's id, so their
// circle has the same color here as everywhere else.
export type Ids = Record<string, string>;
const idOf = (ids: Ids, name: string) => ids[name] ?? name;

// ------------------------------------------------------------
// Monthly: one line per person
// ------------------------------------------------------------
export function MonthLines({
  rows,
  ids,
  currentMonth,
  elapsed,
  prizePct,
}: {
  rows: Row[];
  ids: Ids;
  currentMonth: string;
  elapsed: number; // share of the current month counted so far, 0..1 (0 = too early to project)
  prizePct: number;
}) {
  // Rows arrive newest month first. Keep the last six months, oldest on the left. In a month's
  // first week a projection swings too much to mean anything, so that month is left out.
  const months = [...new Set(rows.map((r) => str(r.month_label)))]
    .filter((m) => m !== currentMonth || elapsed > 0)
    .slice(0, 6)
    .reverse();
  const people = [...new Set(rows.map((r) => str(r.member)))];
  const rowOf = (person: string, month: string) => rows.find((r) => str(r.member) === person && str(r.month_label) === month);
  // The month in progress is drawn where each person is on track to finish (their rate so far
  // divided by the share of the month that is over), so it never shows as a drop to 0%.
  const value = (person: string, month: string) => {
    const v = num(rowOf(person, month)?.completion_pct);
    if (v === null) return null;
    return month === currentMonth ? v / elapsed : v;
  };
  const all = people.flatMap((p) => months.map((m) => value(p, m))).filter((v): v is number => v !== null);
  // The scale hugs the data (rounded out to tens), so close races are easy to see.
  const lo = Math.max(0, Math.floor((Math.min(...all, prizePct) - 5) / 10) * 10);
  const hi = Math.max(100, Math.ceil((Math.max(...all) + 3) / 10) * 10);
  const xOf = (i: number) => (months.length === 1 ? 50 : (i / (months.length - 1)) * 100);
  const yOf = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  const ticks = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + i * 10).filter((t) => (hi - lo > 60 ? t % 20 === 0 : true));
  const last = months[months.length - 1];
  const live = last === currentMonth;

  // Seven lines in seven colors blur together, so the top three at the right edge are drawn
  // full strength and the rest step back. Pointing at anyone brings their line forward.
  const labels = people
    .map((p, i) => ({ p, i, v: value(p, last) }))
    .filter((l): l is { p: string; i: number; v: number } => l.v !== null)
    .sort((a, b) => b.v - a.v)
    .map((l) => ({ ...l, y: yOf(l.v) }));
  const lead = new Set(labels.slice(0, 3).map((l) => l.i));
  const dim = (i: number) => (lead.has(i) ? 1 : 0.35);
  // The name labels at the right edge, nudged apart so they never sit on top of each other.
  const GAP = 7.5; // percent of the plot height: about one line of text
  for (let k = 1; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, labels[k - 1].y + GAP);
  const overflow = labels.length ? labels[labels.length - 1].y - 100 : 0;
  if (overflow > 0) labels.forEach((l) => (l.y -= overflow));

  return (
    <div className="slope">
      {/* Point at a name and the other lines step back. */}
      <style>
        {people
          .map(
            (_, i) =>
              `.slope:has([data-i="${i}"]:hover) [data-line]:not([data-i="${i}"]),.slope:has([data-i="${i}"]:focus-visible) [data-line]:not([data-i="${i}"]){opacity:.12}` +
              `.slope:has([data-i="${i}"]:hover) [data-line][data-i="${i}"],.slope:has([data-i="${i}"]:focus-visible) [data-line][data-i="${i}"]{opacity:1}`,
          )
          .join("")}
      </style>
      <div className="relative mt-2 mr-3 mb-8 ml-10 h-72 sm:mr-40 sm:h-96">
        {/* Gridlines and the prize line. */}
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-[var(--viz-grid)]" style={{ top: `${yOf(t)}%` }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 text-xs text-muted tabular-nums">{t}%</span>
          </div>
        ))}
        {prizePct >= lo && prizePct <= hi && (
          <div className="absolute inset-x-0 border-t-2 border-dashed border-success-600/70" style={{ top: `${yOf(prizePct)}%` }}>
            <span className="absolute left-5 -translate-y-full text-xs font-medium text-success-700">Prize line</span>
          </div>
        )}
        {months.map((m, i) => (
          <div key={m} className="absolute top-full mt-2 -translate-x-1/2 text-center text-xs whitespace-nowrap text-muted" style={{ left: `${xOf(i)}%` }}>
            <span className={m === last ? "font-semibold text-foreground" : ""}>{m.split(" ")[0]}</span>
            {m === currentMonth && <span className="block">on track</span>}
          </div>
        ))}

        {/* pulse-draw reveals the lines left to right, once, like the Pulse on Today.
            Finished months are a solid line; the step into the month in progress is dashed. */}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pulse-draw absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          {people.map((p, i) => {
            const pts = months.map((m, k) => ({ x: xOf(k), v: value(p, m), m })).filter((q): q is { x: number; v: number; m: string } => q.v !== null);
            const done = pts.filter((q) => q.m !== currentMonth);
            const now = pts.find((q) => q.m === currentMonth);
            const path = (qs: { x: number; v: number }[]) => qs.map((q, k) => `${k === 0 ? "M" : "L"} ${q.x} ${yOf(q.v)}`).join(" ");
            const color = personTint(idOf(ids, p))[1];
            return (
              <g key={p} data-line data-i={i} className="transition-opacity duration-200" style={{ opacity: dim(i) }}>
                {done.length >= 2 && (
                  <path d={path(done)} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                )}
                {now && done.length > 0 && (
                  <path
                    d={path([done[done.length - 1], now])}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* A dot per person per month, each with its numbers on hover, tap, or keyboard focus.
            The month in progress gets an open dot: it is a projection, not a result. */}
        {people.map((p, i) =>
          months.map((m, k) => {
            const v = value(p, m);
            if (v === null) return null;
            const r = rowOf(p, m)!;
            const open = m === currentMonth;
            const color = personTint(idOf(ids, p))[1];
            return (
              <Tip
                key={p + m}
                value={open ? `${first(p)}: on track for ${v.toFixed(0)}%` : `${first(p)}: ${v.toFixed(1)}%`}
                detail={`${m}${open ? " so far" : ""}, ${str(r.checkins)} of ${str(r.target)}${open ? "" : `, place ${str(r.place)}`}`}
                align={k === 0 ? "left" : k === months.length - 1 ? "right" : "center"}
                className="!absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                style={{ left: `${xOf(k)}%`, top: `${yOf(v)}%` }}
              >
                <span
                  data-line
                  data-i={i}
                  className="beat-in block h-3 w-3 rounded-full outline-2 outline-surface transition-opacity duration-200"
                  style={{
                    background: open ? "var(--surface)" : color,
                    border: open ? `2px solid ${color}` : undefined,
                    opacity: dim(i),
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    animationDelay: `${600 + i * 90}ms`,
                  }}
                />
              </Tip>
            );
          }),
        )}

        {/* Laptops and tablets: each name sits at the end of its line. */}
        {labels.map((l) => (
          <span
            key={l.p}
            tabIndex={0}
            data-line
            data-i={l.i}
            className="absolute left-full ml-3 hidden -translate-y-1/2 cursor-default items-center gap-1.5 rounded-full py-0.5 pr-2 text-sm whitespace-nowrap transition-opacity duration-200 outline-offset-2 sm:flex"
            style={{ top: `${l.y}%` }}
          >
            <Avatar id={idOf(ids, l.p)} name={l.p} size={22} />
            <span className="font-medium">{first(l.p)}</span>
            <span className="text-muted tabular-nums">{l.v.toFixed(0)}%</span>
          </span>
        ))}
      </div>

      {/* Phones: the names go under the chart, so the lines get the full width. */}
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 sm:hidden" aria-label={live ? `On track for, ${last}` : last}>
        {labels.map((l) => (
          <li
            key={l.p}
            tabIndex={0}
            data-line
            data-i={l.i}
            className="flex items-center gap-1.5 text-sm transition-opacity duration-200 outline-offset-2"
          >
            <Avatar id={idOf(ids, l.p)} name={l.p} size={22} />
            <span className="font-medium">{first(l.p)}</span>
            <span className="text-muted tabular-nums">{l.v.toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------
// Weekly: a bubble per person per week
// ------------------------------------------------------------
export function WeekBubbles({ rows, ids }: { rows: Row[]; ids: Ids }) {
  const weeks = [...new Set(rows.map((r) => str(r.week_of)))].reverse(); // oldest on the left
  const people = [...new Set(rows.map((r) => str(r.member)))].sort();
  const find = (p: string, w: string) => rows.find((r) => str(r.member) === p && str(r.week_of) === w);
  // A phone fits four weeks beside the names, so the older ones are left off there.
  const phoneHide = (i: number) => (i < weeks.length - 4 ? "hidden sm:table-cell" : "");

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-y-1">
        <thead>
          <tr className="text-xs text-muted">
            <th className="w-24 text-left font-normal sm:w-36">
              <span className="sr-only">Person</span>
            </th>
            {weeks.map((w, i) => (
              <th key={w} scope="col" className={`pb-1 text-center font-normal whitespace-nowrap ${phoneHide(i)} ${i === weeks.length - 1 ? "font-semibold text-foreground" : ""}`}>
                {i === weeks.length - 1 ? "This week" : w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((p, pi) => (
            <tr key={p}>
              <th scope="row" className="pr-2 text-left font-medium">
                <span className="flex items-center gap-2">
                  <Avatar id={idOf(ids, p)} name={p} size={28} />
                  <span className="truncate">{first(p)}</span>
                </span>
              </th>
              {weeks.map((w, wi) => {
                const r = find(p, w);
                const goal = num(r?.weekly_goal) ?? 0;
                const done = num(r?.checkins) ?? 0;
                if (!r || (goal === 0 && done === 0)) {
                  return (
                    <td key={w} className={`h-14 text-center text-muted ${phoneHide(wi)}`}>
                      <span aria-hidden>·</span>
                      <span className="sr-only">No goal that week</span>
                    </td>
                  );
                }
                const share = goal > 0 ? Math.min(done / goal, 1) : 1;
                const met = goal > 0 && done >= goal;
                const size = 18 + 30 * share; // px: 18 (nothing yet) up to 48 (goal met)
                return (
                  <td key={w} className={`h-14 text-center ${phoneHide(wi)}`}>
                    <Tip
                      value={`${done} of ${goal}`}
                      detail={`${first(p)}, week of ${w}${met ? ", goal met" : ""}`}
                      align={wi < 2 ? "left" : wi > weeks.length - 3 ? "right" : "center"}
                      className="mx-auto flex h-12 w-12 items-center justify-center !rounded-full"
                    >
                      <span
                        className={`bubble-in flex items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                          met ? "bg-success-600 text-white" : done === 0 ? "border border-dashed border-upcoming text-muted" : "bg-[var(--viz-track)] text-[#6b4510] outline-1 outline-[var(--viz-track-edge)]/40"
                        }`}
                        style={{ width: size, height: size, animationDelay: `${(pi + wi) * 45}ms` }}
                      >
                        {done}
                      </span>
                    </Tip>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full bg-success-600" /> Weekly goal met
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[var(--viz-track)] outline-1 outline-[var(--viz-track-edge)]/40" /> Part way (bigger = closer)
        </li>
        <li>The number is check-ins that week.</li>
      </ul>
    </div>
  );
}

// ------------------------------------------------------------
// Streaks: a chain of links per goal
// ------------------------------------------------------------
const MAX_LINKS = 21;

export function StreakChains({ rows, ids }: { rows: Row[]; ids: Ids }) {
  const best = Math.max(...rows.map((r) => num(r.current_streak) ?? 0), 0);
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((r, i) => {
        const current = num(r.current_streak) ?? 0;
        const longest = Math.max(num(r.longest_streak) ?? 0, current);
        const links = Math.min(longest, MAX_LINKS);
        const hot = current > 0 && current === best;
        const name = str(r.member);
        return (
          <li
            key={name + str(r.goal)}
            className={`rise grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-2xl px-3 py-2.5 ${hot ? "bg-[var(--viz-track)]/60" : "bg-background/60"}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <Avatar id={idOf(ids, name)} name={name} size={36} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{first(name)}</p>
              <p className="truncate text-xs text-muted">{str(r.goal)}</p>
            </div>
            <p className="flex items-center gap-1 text-right">
              <FlameIcon className={`${current >= 5 ? "h-7 w-7" : current >= 2 ? "h-5 w-5" : "h-4 w-4"} ${current > 0 ? "flicker text-[var(--viz-1)]" : "text-accent-500"}`} />
              <span className="font-display text-2xl leading-none tabular-nums">{current}</span>
              <span className="text-xs text-muted">day{current === 1 ? "" : "s"}</span>
            </p>
            {/* The chain: filled links are the streak now; outlined ones are the rest of the longest ever. */}
            <Tip
              value={`${current} day${current === 1 ? "" : "s"} in a row now`}
              detail={`longest ever ${longest}, ${str(r.total_checkins)} check-ins in all`}
              align="left"
              className="col-span-3 flex min-h-6 flex-wrap items-center gap-y-1 sm:col-span-3"
            >
              {links === 0 ? (
                <span className="text-xs text-muted">No streak yet. The next check-in starts one.</span>
              ) : (
                <>
                  {Array.from({ length: links }, (_, k) => (
                    <span
                      key={k}
                      className={`bubble-in -ml-1 h-4 w-6 rounded-full border-[3px] first:ml-0 ${
                        k < current ? "border-[var(--viz-1)] bg-[var(--viz-track)]" : "border-dashed border-upcoming bg-transparent"
                      }`}
                      style={{ animationDelay: `${i * 50 + k * 35}ms` }}
                    />
                  ))}
                  {longest > MAX_LINKS && <span className="ml-1.5 text-xs text-muted tabular-nums">+{longest - MAX_LINKS}</span>}
                  <span className="ml-2 text-xs text-muted tabular-nums">best {longest}</span>
                </>
              )}
            </Tip>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------
// Weekdays: seven columns
// ------------------------------------------------------------
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function WeekdayTowers({ rows }: { rows: Row[] }) {
  const byDay = new Map(rows.map((r) => [str(r.weekday), r]));
  const max = Math.max(...rows.map((r) => num(r.checkins) ?? 0), 1);
  const bestDay = str(rows.reduce((a, b) => ((num(b.checkins) ?? 0) > (num(a.checkins) ?? 0) ? b : a), rows[0]).weekday);
  return (
    <ol className="grid h-72 grid-cols-7 items-end gap-2 sm:h-80 sm:gap-4">
      {DAYS.map((d, i) => {
        const r = byDay.get(d);
        const n = num(r?.checkins) ?? 0;
        const share = num(r?.share_pct) ?? 0;
        const best = d === bestDay && n > 0;
        return (
          <li key={d} className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5">
            {best && <span className="rounded-full bg-success-600 px-2 py-0.5 text-[0.6875rem] font-semibold whitespace-nowrap text-white">Best day</span>}
            <span className="font-display text-base tabular-nums sm:text-lg">{n}</span>
            <Tip
              value={`${n} check-in${n === 1 ? "" : "s"}`}
              detail={`${d}s, ${share.toFixed(1)}% of the week, ${str(r?.people ?? 0)} people`}
              align={i < 2 ? "left" : i > 4 ? "right" : "center"}
              className="w-full !rounded-t-2xl"
              style={{ height: `${Math.max((n / max) * 68, n > 0 ? 3 : 1)}%` }}
            >
              <span
                className={`tower block h-full w-full rounded-t-2xl ${best ? "bg-[var(--viz-month-3)]" : "bg-[var(--viz-month-1)]/75"}`}
                style={{ animationDelay: `${i * 70}ms` }}
              />
            </Tip>
            <span className={`text-xs sm:text-sm ${best ? "font-semibold" : "text-muted"}`}>
              <span className="sm:hidden">{d.slice(0, 3)}</span>
              <span className="hidden sm:inline">{d}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------
// Headlines: one sentence that says what the picture shows
// ------------------------------------------------------------
export function insight(kind: string, rows: Row[], currentMonth: string, elapsed = 1): ReactNode {
  if (rows.length === 0) return null;
  if (kind === "monthBars") {
    const newest = str(rows[0].month_label);
    const now = rows.filter((r) => str(r.month_label) === newest && num(r.completion_pct) !== null);
    if (now.length === 0) return null;
    const lead = now.reduce((a, b) => ((num(b.completion_pct) ?? 0) > (num(a.completion_pct) ?? 0) ? b : a));
    // The month in progress: name the leader by where they're on track to finish, not by a
    // rate that starts near 0% every month. On its first day there is nothing to say yet.
    if (newest === currentMonth) {
      if (elapsed <= 0) return null;
      return (
        <>
          <b>{first(str(lead.member))}</b> is on track to lead {newest.split(" ")[0]} at {Math.round((num(lead.completion_pct) ?? 0) / elapsed)}%.
        </>
      );
    }
    const up = now.filter((r) => (num(r.change_vs_last_month) ?? 0) > 0).sort((a, b) => (num(b.change_vs_last_month) ?? 0) - (num(a.change_vs_last_month) ?? 0))[0];
    return (
      <>
        <b>{first(str(lead.member))}</b> {newest === currentMonth ? "leads" : "led"} {newest.split(" ")[0]} at {(num(lead.completion_pct) ?? 0).toFixed(0)}%.
        {up &&
          (str(up.member) === str(lead.member) ? (
            <> That is also the biggest jump: up {(num(up.change_vs_last_month) ?? 0).toFixed(0)} points on last month.</>
          ) : (
            <>
              {" "}
              <b>{first(str(up.member))}</b> improved the most: up {(num(up.change_vs_last_month) ?? 0).toFixed(0)} points on last month.
            </>
          ))}
      </>
    );
  }
  if (kind === "weeklyMultiples") {
    const week = str(rows[0].week_of);
    const now = rows.filter((r) => str(r.week_of) === week);
    const done = now.reduce((a, r) => a + (num(r.checkins) ?? 0), 0);
    const goal = now.reduce((a, r) => a + (num(r.weekly_goal) ?? 0), 0);
    const met = now.filter((r) => (num(r.weekly_goal) ?? 0) > 0 && (num(r.checkins) ?? 0) >= (num(r.weekly_goal) ?? 0)).length;
    return (
      <>
        This week: <b>{done} of {goal}</b> check-ins so far{met > 0 ? <>, and <b>{met}</b> {met === 1 ? "person has" : "people have"} already met their weekly goal</> : ""}.
      </>
    );
  }
  if (kind === "streakMeters") {
    const top = rows[0];
    const current = num(top.current_streak) ?? 0;
    if (current === 0) return <>No streaks running right now. The next check-in starts one.</>;
    return (
      <>
        <b>{first(str(top.member))}</b> has the longest streak going: <b>{current} days</b> in a row on {str(top.goal)}.
      </>
    );
  }
  const best = rows.reduce((a, b) => ((num(b.checkins) ?? 0) > (num(a.checkins) ?? 0) ? b : a), rows[0]);
  const worst = rows.reduce((a, b) => ((num(b.checkins) ?? 0) < (num(a.checkins) ?? 0) ? b : a), rows[0]);
  return (
    <>
      <b>{str(best.weekday)}s</b> are the strongest day: {(num(best.share_pct) ?? 0).toFixed(0)}% of all check-ins. {str(worst.weekday)}s are the quietest.
    </>
  );
}
