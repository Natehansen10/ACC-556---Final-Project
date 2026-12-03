import Link from "next/link";
import { createGoal, deleteGoal, endGoal, pauseGoal, renameGoal, resumeGoal, setGoalStrava } from "@/app/actions";
import { createCountGoal, startChallenge } from "@/app/challenge-actions";
import { addEvent, addPersonalMilestone } from "@/app/moment-actions";
import { ChallengeForm, CountGoalForm } from "@/components/challenge-forms";
import { EventForm, MilestoneForm } from "@/components/moment-forms";
import { EventList, MilestoneList } from "@/components/moments";
import { ActionButton, GoalForm, RenameGoalForm, StravaTypeForm } from "@/components/forms";
import { Tip } from "@/components/charts";
import {
  Avatar,
  Card,
  CheckIcon,
  ChevronIcon,
  EmptyState,
  FlameIcon,
  PageHeader,
  buttonClass,
  summaryClass,
  titleClass,
} from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { formatDay, formatMonth, lastDays } from "@/lib/format";
import { getFamilyGoals, getFamilyMembers, getGoalDays, getStravaStatus, type FamilyGoal } from "@/lib/queries";
import { getFamilyEvents, getPersonalMilestones } from "@/lib/moments";
import { findReport, runReport } from "@/lib/reports";
import { stravaConfigured } from "@/lib/strava";

// Goals: yours first (add, pause, end, delete), then each family member's.
// Progress is this month: check-ins so far / the month's target from the view.
export default async function GoalsPage() {
  const me = await requireMember();
  const [members, goals, strava, goalDays, streakReport, events, milestones] = await Promise.all([
    getFamilyMembers(me.family_id),
    getFamilyGoals(me.family_id, me.month),
    stravaConfigured() ? getStravaStatus(me.id) : Promise.resolve({ connected: false, last_synced: null }),
    getGoalDays(me.family_id, me.month),
    runReport(findReport("streaks"), me.family_id, null, me.today),
    getFamilyEvents(me.family_id, me.id, me.today),
    getPersonalMilestones(me.family_id, me.id),
  ]);
  // Units of your counted goals ("pushups"), offered when you add a reps milestone.
  const myUnits = [...new Set(goals.filter((g) => g.user_id === me.id && g.unit).map((g) => g.unit!.toLowerCase()))];
  // What each goal card draws: the days checked in this month, and the current streak.
  const monthDays = lastDays(
    `${me.month.slice(0, 8)}${new Date(Date.UTC(Number(me.month.slice(0, 4)), Number(me.month.slice(5, 7)), 0)).getUTCDate()}`,
    new Date(Date.UTC(Number(me.month.slice(0, 4)), Number(me.month.slice(5, 7)), 0)).getUTCDate(),
  );
  const nameOf = new Map(members.map((m) => [m.id, m.full_name]));
  const view: GoalView = {
    today: me.today,
    monthDays,
    doneDays: (goalId) => new Set(goalDays.filter((d) => d.goal_id === goalId).map((d) => d.day)),
    streak: (g) =>
      Number(
        streakReport.rows.find((r) => r.goal === g.title && r.member === nameOf.get(g.user_id))?.current_streak ?? 0,
      ),
  };
  const myGoals = goals.filter((g) => g.user_id === me.id);
  const others = members.filter((m) => m.id !== me.id);

  // Where an on-track goal would be: complete days so far (through yesterday) ÷ days in month.
  const [y, mo, d] = me.today.split("-").map(Number);
  const pace = (100 * (d - 1)) / new Date(Date.UTC(y, mo, 0)).getUTCDate();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Goals">Your progress for {formatMonth(me.month)}.</PageHeader>

      {/* On a laptop: your goals on the left, the family on the right. Stacked on phones. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <Card>
        <h2 className={`${titleClass} mb-3`}>Your goals</h2>
        {myGoals.length === 0 ? (
          <EmptyState
            title="No goals yet"
            description="Add your first goal below. You'll check in on it from Today, and your family will see your progress."
          />
        ) : (
          <GoalList goals={myGoals} pace={pace} view={view} editable stravaConnected={strava.connected} />
        )}

        <details className="group/add mt-5 border-t border-divider pt-4" open={myGoals.length === 0}>
          <summary className={`${buttonClass} w-full sm:w-auto group-open/add:hidden`}>Add a goal</summary>
          <div className="flex flex-col gap-3">
            <div>
              <h3 className={titleClass}>Add a goal</h3>
              <p className="mt-1 text-sm text-muted text-pretty">
                It counts from the 1st of this month. You can rename it later. Times per week can&apos;t be changed: to
                change it, end the goal and add a new one.
              </p>
            </div>
            <GoalForm action={createGoal} showStrava={strava.connected} />
            <details className="mt-2 border-t border-divider pt-3">
              <summary className={summaryClass}>
                <ChevronIcon />
                Count it instead (like 100 pushups a day)
              </summary>
              <div className="mt-2 flex flex-col gap-3">
                <p className="text-sm text-muted text-pretty">
                  On Today it becomes one big button: one tap logs the full number, and the + logs a partial set.
                  The day counts as done once your sets add up.
                </p>
                <CountGoalForm action={createCountGoal} />
              </div>
            </details>
          </div>
        </details>

        <details className="mt-5 border-t border-divider pt-4">
          <summary className={summaryClass}>
            <ChevronIcon />
            Start a family challenge
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            <p className="text-sm text-muted text-pretty">
              Everyone sees it on Today and can join with one tap. Joining adds it to their goals. The standings rank
              days completed, not total reps, so a kid doing the full number every day ties with anyone.
            </p>
            <ChallengeForm
              action={startChallenge}
              defaultTitle={`${formatMonth(me.month).split(" ")[0]} Pushups`}
              today={me.today}
              monthEnd={monthDays[monthDays.length - 1]}
            />
          </div>
        </details>
      </Card>

      {others.length > 0 && (
        <section aria-labelledby="family-goals" className="flex flex-col gap-3">
          <h2 id="family-goals" className={titleClass}>
            Family
          </h2>
          {/* One card per person, with their circle and each goal as a ring and a month of squares. */}
          <ul className="rise grid gap-3 sm:grid-cols-2 [animation-delay:120ms]">
            {others.map((m) => {
              const theirs = goals.filter((g) => g.user_id === m.id);
              return (
                <li key={m.id} className="rounded-[24px] border border-divider bg-surface p-3.5">
                  <Link href={`/people/${m.id}`} className="group -m-1 mb-2 flex items-center gap-3 rounded-2xl p-1">
                    <Avatar id={m.id} name={m.full_name} size={40} photo={m.avatar_url} />
                    <span className="min-w-0 flex-1 truncate font-semibold group-hover:underline">{m.full_name}</span>
                    <ChevronIcon className="h-4 w-4 shrink-0 text-muted" />
                  </Link>
                  {theirs.length === 0 ? (
                    <p className="text-sm text-muted">No goals yet.</p>
                  ) : (
                    <GoalList goals={theirs} pace={pace} view={view} />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      </div>

      {/* Races and big days (the family's), and your own milestones (sql/22). */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <Card>
          <div id="events" className="scroll-mt-24">
            <h2 className={`${titleClass} mb-1`}>Races and big days</h2>
            <p className="mb-4 text-sm text-muted text-pretty">
              Your next one counts down on Today. Afterward, add your time and it goes in your trophy case.
            </p>
            <EventList events={events} meId={me.id} isAdmin={me.role === "admin"} />
            <details className="mt-4 border-t border-divider pt-4">
              <summary className={summaryClass}>
                <ChevronIcon />
                Add a race or big day
              </summary>
              <div className="mt-3">
                <EventForm action={addEvent} today={me.today} />
              </div>
            </details>
          </div>
        </Card>
        <Card>
          <div id="milestones" className="scroll-mt-24">
            <h2 className={`${titleClass} mb-1`}>Your milestones</h2>
            <p className="mb-4 text-sm text-muted text-pretty">
              A big number to work toward, like 1,000 miles this year. Cross it and the app celebrates. Built-in ones
              (lifetime miles, streaks, reps) are earned automatically.
            </p>
            {milestones.length > 0 && <MilestoneList milestones={milestones} today={me.today} editable />}
            <details className="mt-4 border-t border-divider pt-4" open={milestones.length === 0}>
              <summary className={summaryClass}>
                <ChevronIcon />
                Add a milestone
              </summary>
              <div className="mt-3">
                <MilestoneForm action={addPersonalMilestone} monthStart={me.month} units={myUnits} />
              </div>
            </details>
          </div>
        </Card>
      </div>

      <p className="text-sm text-muted text-pretty">
        The ring is this month&apos;s check-ins out of the month&apos;s target (times per week × days in the month ÷ 7,
        rounded; paused days are left out). &ldquo;On pace&rdquo; means on track after yesterday; &ldquo;2 to catch
        up&rdquo; means two check-ins short of that.
      </p>
    </div>
  );
}

// What a goal card needs besides the goal itself.
type GoalView = {
  today: string;
  monthDays: string[]; // every day of this month
  doneDays: (goalId: string) => Set<string>;
  streak: (g: FamilyGoal) => number; // days in a row right now
};

// The ring: this month's check-ins as a share of the month's target.
function Ring({ value, size }: { value: number | null; size: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = Math.min(Math.max(value ?? 0, 0), 100);
  const done = (value ?? 0) >= 100;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-accent-200" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          className={`ring-draw ${done ? "stroke-success-600" : "stroke-accent-700"}`}
          style={{ "--c": c } as React.CSSProperties}
        />
      </svg>
      {/* "100%" is one character wider than the rest, so it steps down a size to stay inside the ring. */}
      <span
        className={`font-display tabular-nums ${
          size >= 80 ? (v >= 99.5 ? "text-lg" : "text-xl") : v >= 99.5 ? "text-xs" : "text-sm"
        } ${done ? "text-success-700" : ""}`}
      >
        {value === null ? "–" : `${Math.round(value)}%`}
      </span>
    </span>
  );
}

function GoalList({
  goals,
  pace,
  view,
  editable = false,
  stravaConnected = false,
}: {
  goals: FamilyGoal[];
  pace: number;
  view: GoalView;
  editable?: boolean;
  stravaConnected?: boolean;
}) {
  return (
    <ul className="flex flex-col gap-4">
      {goals.map((g) => {
        const p =
          g.month_target && g.month_target > 0 ? (100 * g.month_checkins) / g.month_target : null;
        const ended = g.end_date !== null;
        const paused = !ended && g.paused_on !== null;
        const n = g.total_checkins;
        const done = view.doneDays(g.id);
        const streak = view.streak(g);
        // How many check-ins short of where an on-track goal would be after yesterday.
        const behind = g.month_target ? Math.max(1, Math.ceil((pace / 100) * g.month_target) - g.month_checkins) : 0;
        return (
          <li key={g.id} className={`flex flex-col gap-2 ${editable ? "rounded-[20px] border border-divider bg-background/60 p-3.5" : ""}`}>
            <div className="flex items-center gap-3.5">
              <Ring value={g.month_target === null ? null : p} size={editable ? 84 : 56} />
              <div className="min-w-0 flex-1">
                <p className={`font-semibold text-pretty break-words ${editable ? "text-lg leading-6" : ""}`}>{g.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-medium">
                  {streak > 1 && !ended && !paused && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--viz-track)] px-2 py-0.5 text-[#6b4510] tabular-nums">
                      <FlameIcon className="h-3.5 w-3.5 text-[var(--viz-1)]" />
                      {streak} days
                    </span>
                  )}
                  {ended && <span className="rounded-full bg-accent-200 px-2 py-0.5 text-muted">Ended {formatDay(g.end_date!)}</span>}
                  {paused && <span className="rounded-full bg-accent-200 px-2 py-0.5 text-muted">Paused {formatDay(g.paused_on!)}</span>}
                  {!ended && !paused && g.month_target !== null && (
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        p !== null && p >= 100
                          ? "inline-flex items-center gap-1 bg-success-100 text-success-700"
                          : p !== null && p >= pace
                            ? "bg-success-100 text-success-700"
                            : "bg-accent-100 text-muted"
                      }`}
                    >
                      {p !== null && p >= 100 ? (
                        <>
                          <CheckIcon className="h-3 w-3" />
                          Target reached
                        </>
                      ) : p !== null && p >= pace ? "On pace" : `${behind} to catch up`}
                    </span>
                  )}
                </p>
              </div>
            </div>
            {g.month_target === null ? (
              <p className="text-sm text-muted">
                {paused ? "Paused, so it isn't tracked this month." : "Not tracked this month."}
              </p>
            ) : (
              <div>
                {/* This month, one square per day. Filled = checked in. */}
                <div
                  className="grid gap-[2px]"
                  style={{ gridTemplateColumns: `repeat(${view.monthDays.length}, minmax(0, 1fr))` }}
                  role="img"
                  aria-label={`${g.month_checkins} of ${g.month_target} check-ins this month`}
                >
                  {view.monthDays.map((day, k) => {
                    const hit = done.has(day);
                    const future = day > view.today;
                    return (
                      <Tip
                        key={day}
                        value={future ? "Still to come" : hit ? "Checked in" : "No check-in"}
                        detail={formatDay(day)}
                        align={k < 8 ? "left" : k > view.monthDays.length - 9 ? "right" : "center"}
                        className={`${editable ? "h-5" : "h-3.5"} !rounded-[3px] ${
                          future
                            ? "border border-dashed border-upcoming"
                            : hit
                              ? "bg-success-600"
                              : "bg-accent-200/70"
                        } ${day === view.today ? "ring-2 ring-accent-700 ring-offset-1 ring-offset-surface" : ""}`}
                      >
                        <span className="sr-only">{formatDay(day)}</span>
                      </Tip>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted tabular-nums">
                  {g.month_checkins} of {g.month_target} this month
                </p>
              </div>
            )}
            {editable && (
              <details>
                <summary className={summaryClass}>
                  <ChevronIcon />
                  Change this goal
                </summary>
                <div className="mt-1 flex flex-col gap-4 rounded-xl bg-background p-3">
                  <RenameGoalForm action={renameGoal.bind(null, g.id)} title={g.title} goalId={g.id} />
                  {stravaConnected && !ended && !paused && (
                    <StravaTypeForm action={setGoalStrava.bind(null, g.id)} value={g.strava_sport_type} goalId={g.id} />
                  )}
                  {paused && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm text-muted text-pretty">
                        Paused. Your check-ins are kept. Resume to track it again from today.
                      </p>
                      <ActionButton
                        action={resumeGoal.bind(null, g.id)}
                        label="Resume goal"
                        pendingLabel="Resuming…"
                        align="start"
                      />
                    </div>
                  )}
                  {!ended && !paused && (
                    <>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted text-pretty">
                          Pausing keeps your check-ins. Paused days don&apos;t count against you, and you can
                          resume any time.
                        </p>
                        <ActionButton
                          action={pauseGoal.bind(null, g.id)}
                          label="Pause goal"
                          pendingLabel="Pausing…"
                          align="start"
                          confirm="Pause this goal? Your check-ins are kept. It leaves Today until you resume it."
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted text-pretty">
                          Ending stops it for good and keeps its history. It still counts for this month.
                        </p>
                        <ActionButton
                          action={endGoal.bind(null, g.id)}
                          label="End goal"
                          pendingLabel="Ending…"
                          align="start"
                          confirm="End this goal? It can't be restarted. It still counts for this month and earlier."
                        />
                      </div>
                    </>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted text-pretty">
                      {n === 0
                        ? "Deleting removes the goal."
                        : `Deleting removes the goal and its ${n} check-in${n === 1 ? "" : "s"}, including from past months.`}
                    </p>
                    <ActionButton
                      action={deleteGoal.bind(null, g.id)}
                      label="Delete goal"
                      pendingLabel="Deleting…"
                      align="start"
                      confirm={
                        n === 0
                          ? "Delete this goal? It has no check-ins yet."
                          : `Delete this goal and its ${n} check-in${n === 1 ? "" : "s"}? This can't be undone. To keep your progress, pause it instead.`
                      }
                    />
                  </div>
                </div>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
