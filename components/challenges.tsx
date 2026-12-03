import type { ReactNode } from "react";
import Link from "next/link";
import { clearRepDay, joinChallenge, logReps, undoLastSet } from "@/app/challenge-actions";
import { formatDay, formatNames } from "@/lib/format";
import type { Challenge, ChallengeStanding, RepGoal } from "@/lib/challenges";
import { ActionButton } from "./forms";
import { RepButton } from "./reps";
import { Avatar, ChevronIcon, FlameIcon, titleClass } from "./ui";

const n = (x: number) => x.toLocaleString("en-US");

// Today, inside "Your goals": one count goal. The big pill, then the week's dots (passed in by
// the page, which draws them for every goal), then your numbers, then "yesterday".
export function RepGoalRow({
  goal: g,
  today,
  yesterday,
  yesterdayOpen,
  dots,
}: {
  goal: RepGoal;
  today: string;
  yesterday: string;
  yesterdayOpen: boolean; // yesterday counts for this goal and its month isn't closed
  dots: ReactNode;
}) {
  const yDone = g.yesterday_total >= g.daily_target;
  return (
    <div className="flex flex-col gap-2">
      <RepButton
        // key: a new day starts the pill fresh. Within a day, the saved sets flow in as props.
        key={today}
        // A challenge's goal is named "December Pushups"; the button just says "Pushups".
        title={g.challenge_id ? g.unit.charAt(0).toUpperCase() + g.unit.slice(1) : g.title}
        unit={g.unit}
        target={g.daily_target}
        sets={g.today_sets}
        logRest={logReps.bind(null, g.goal_id, today, null)}
        logStep={{
          10: logReps.bind(null, g.goal_id, today, 10),
          25: logReps.bind(null, g.goal_id, today, 25),
          50: logReps.bind(null, g.goal_id, today, 50),
        }}
        logTyped={logReps.bind(null, g.goal_id, today, null)}
        undoLast={undoLastSet.bind(null, g.goal_id, today)}
      />
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1 px-1">
        {dots}
        <p className="flex flex-wrap items-center gap-x-2 pb-0.5 text-sm text-muted tabular-nums">
          <span>
            {n(g.month_total)} {g.unit} this month
          </span>
          {g.streak > 1 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--viz-track)] px-2 py-0.5 text-xs font-medium text-[#6b4510]">
              <FlameIcon className="h-3.5 w-3.5 text-[var(--viz-1)]" />
              {g.streak} days
            </span>
          )}
        </p>
      </div>
      {yesterdayOpen && (
        <div className="flex flex-wrap items-start gap-x-3">
          <ActionButton
            action={
              yDone
                ? clearRepDay.bind(null, g.goal_id, yesterday)
                : logReps.bind(null, g.goal_id, yesterday, null)
            }
            label={
              yDone
                ? "Undo yesterday"
                : g.yesterday_total > 0
                  ? `Finish yesterday (+${n(g.daily_target - g.yesterday_total)})`
                  : `Mark yesterday done (${n(g.daily_target)})`
            }
            pendingLabel="Saving…"
            variant="quiet"
            align="start"
            confirm={yDone ? `Clear yesterday's ${g.unit}?` : undefined}
          />
        </div>
      )}
    </div>
  );
}

// Today, above "Your goals": a family challenge that is running (or starts this week).
// Not in yet: the name, the rule, who's in (faces), and a Join button.
// In: a slim strip with the family's total so far and a link to the standings.
export function ChallengeCard({ challenge: c, today }: { challenge: Challenge; today: string }) {
  const notStarted = c.starts_on > today;
  const rule = `${n(c.daily_target)} ${c.unit} a day`;
  const people = c.people.length;
  const when = notStarted ? `Starts ${formatDay(c.starts_on)}` : `Through ${formatDay(c.ends_on)}`;

  if (c.joined_by_me) {
    return (
      <Link
        href="/leaderboard#challenges"
        className="rise group flex items-center gap-3 rounded-[24px] border border-divider bg-surface px-4 py-3 [animation-delay:40ms]"
      >
        <Faces people={c.people} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{c.title}</span>
          <span className="block text-sm text-muted tabular-nums text-pretty">
            Family: {n(c.family_total)} {c.unit} so far · {people} in · {when}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-accent-700 group-hover:text-accent-900">
          <span className="hidden sm:inline">Standings</span>
          <ChevronIcon className="h-4 w-4" />
        </span>
      </Link>
    );
  }

  return (
    <section
      aria-label={c.title}
      className="rise flex flex-col gap-3 rounded-[24px] border-[1.5px] border-accent-700/30 bg-surface p-4 [animation-delay:40ms] sm:flex-row sm:items-center"
    >
      <div className="min-w-0 flex-1">
        <h2 className={titleClass}>{c.title}</h2>
        <p className="mt-0.5 text-sm text-muted text-pretty">
          {rule}. {people === 0 ? "Be the first one in." : `${people} ${people === 1 ? "person" : "people"} in.`} {when}.
          {c.created_by_name && ` Started by ${c.created_by_name.split(" ")[0]}.`}
        </p>
        {people > 0 && (
          <div className="mt-2 flex items-center gap-2">
            <Faces people={c.people} />
            <span className="truncate text-sm text-muted">{formatNames(c.people.slice(0, 3).map((p) => p.full_name.split(" ")[0]))}{people > 3 ? ` and ${people - 3} more` : ""}</span>
          </div>
        )}
      </div>
      <ActionButton
        action={joinChallenge.bind(null, c.id)}
        label="Join"
        pendingLabel="Joining…"
        variant="primary"
        align="start"
      />
    </section>
  );
}

// Up to five overlapping faces, then "+7".
function Faces({ people }: { people: { id: string; full_name: string; avatar_url: string | null }[] }) {
  if (people.length === 0) return null;
  const shown = people.slice(0, 5);
  return (
    <span className="flex shrink-0 items-center" aria-hidden>
      {shown.map((p, i) => (
        <span key={p.id} className={`rounded-full outline-2 outline-surface ${i > 0 ? "-ml-2" : ""}`}>
          <Avatar id={p.id} name={p.full_name} photo={p.avatar_url} size={28} />
        </span>
      ))}
      {people.length > 5 && (
        <span className="-ml-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-accent-200 px-1.5 text-xs font-semibold tabular-nums outline-2 outline-surface">
          +{people.length - 5}
        </span>
      )}
    </span>
  );
}

// Leaderboard: one challenge's standings. Ranked by days completed, so a 10-year-old doing the
// full number every day ties with anyone else doing it every day. Reps are shown, not ranked.
export function ChallengeStandings({
  challenge: c,
  rows,
  daysSoFar,
  daysTotal,
  meId,
}: {
  challenge: Challenge;
  rows: ChallengeStanding[];
  daysSoFar: number;
  daysTotal: number;
  meId: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className={titleClass}>{c.title}</h3>
        <p className="mt-0.5 text-sm text-muted text-pretty tabular-nums">
          {n(c.daily_target)} {c.unit} a day, {formatDay(c.starts_on)} to {formatDay(c.ends_on)}.{" "}
          {daysSoFar === 0 ? "Not started yet." : `Day ${Math.min(daysSoFar, daysTotal)} of ${daysTotal}.`} Family total:{" "}
          {n(c.family_total)} {c.unit}.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No one has joined yet. Join from Today.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-divider">
          {rows.map((r) => {
            const share = daysSoFar > 0 ? Math.min(100, (100 * r.days_done) / daysSoFar) : 0;
            return (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <span className="w-6 shrink-0 text-center font-display text-lg tabular-nums text-muted">{r.place}</span>
                <Avatar id={r.id} name={r.full_name} photo={r.avatar_url} size={32} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${r.id === meId ? "font-semibold" : "font-medium"}`}>{r.full_name}</span>
                  <span className="mt-1 block h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-accent-200" aria-hidden>
                    <span
                      className={`grow-x block h-full rounded-full ${share >= 100 ? "bg-success-600" : "bg-accent-700"}`}
                      style={{ width: `${share}%` }}
                    />
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm tabular-nums">
                  <span className="block font-semibold">
                    {r.days_done} {r.days_done === 1 ? "day" : "days"}
                  </span>
                  <span className="block text-muted">
                    {n(r.reps)} {c.unit}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
