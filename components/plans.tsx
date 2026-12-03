import { addPlan, answerPlan, cancelPlan } from "@/app/plan-actions";
import { formatNames, formatWeekday } from "@/lib/format";
import { SPORT_LABEL, type WorkoutPlan } from "@/lib/plans";
import { ActionButton } from "./forms";
import { PlanForm } from "./plan-form";
import { Avatar, Card, ChevronIcon, summaryClass, titleClass } from "./ui";

const first = (name: string) => name.trim().split(/\s+/)[0];

function clock12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// "Today", "Tomorrow", "Sat", or "Dec 19" past a week.
function dayWord(p: WorkoutPlan): string {
  if (p.days_away <= 0) return "Today";
  if (p.days_away === 1) return "Tomorrow";
  if (p.days_away < 7) return formatWeekday(p.plan_date);
  const [y, m, d] = p.plan_date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

// The line people read first. Family plans: "Family walk". One-on-one: "Ride with Katie", or
// "Mom invited you to a ride" until you answer.
function headline(p: WorkoutPlan, meId: string): string {
  const sport = SPORT_LABEL[p.sport];
  if (!p.invitee_id) return p.sport === "other" ? "Family workout" : `Family ${sport.toLowerCase()}`;
  if (p.invitee_id === meId && p.my_answer === null) {
    const a = /^[aeiou]/i.test(sport) ? "an" : "a";
    return `${first(p.planner_name)} invited you to ${a} ${sport.toLowerCase()}`;
  }
  const other = p.created_by === meId ? p.invitee_name : p.planner_name;
  return `${sport} with ${first(other ?? "")}`;
}

// "You're in", "Jen is in", "Jen, Katie, and you are in", "Jen, Katie, and 3 more are in".
function whoIsIn(p: WorkoutPlan, meId: string): string {
  const meIn = p.going.some((g) => g.id === meId);
  const others = p.going.filter((g) => g.id !== meId).map((g) => first(g.full_name));
  if (others.length === 0) return meIn ? "You're in" : "No one yet";
  const shown = others.length > 3 ? [...others.slice(0, 2), `${others.length - 2 + (meIn ? 1 : 0)} more`] : meIn ? [...others, "you"] : others;
  return `${formatNames(shown)} ${shown.length === 1 ? "is" : "are"} in`;
}

// Today: workouts the family has planned, and a way to plan one. In-app only for now.
export function WorkoutPlans({
  plans,
  me,
  people,
  tomorrow,
  defaultTime,
}: {
  plans: WorkoutPlan[];
  me: { id: string; role: "admin" | "member"; today: string };
  people: { id: string; name: string }[];
  tomorrow: string;
  defaultTime: string;
}) {
  const hasPeople = people.length > 0;
  return (
    <Card className="rise [animation-delay:50ms]">
      <div id="plans" className="flex scroll-mt-24 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={titleClass}>Work out together</h2>
        {plans.length > 0 && (
          <p className="text-sm text-muted tabular-nums">
            {plans.length} planned
          </p>
        )}
      </div>
      {plans.length === 0 && (
        <p className="mt-1 text-sm text-muted text-pretty">
          Plan a walk or a ride. Your family sees it here and can tap to join.
        </p>
      )}

      {plans.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {plans.map((p) => (
            <PlanRow key={p.id} plan={p} me={me} />
          ))}
        </ul>
      )}

      {hasPeople && (
        <details className="mt-2">
          <summary className={summaryClass}>
            <ChevronIcon />
            Plan a workout
          </summary>
          <PlanForm action={addPlan} today={me.today} tomorrow={tomorrow} defaultTime={defaultTime} people={people} />
        </details>
      )}
    </Card>
  );
}

function PlanRow({ plan: p, me }: { plan: WorkoutPlan; me: { id: string; role: "admin" | "member" } }) {
  const mine = p.created_by === me.id;
  const invitedMe = p.invitee_id === me.id && p.my_answer === null;
  const today = p.days_away <= 0;
  const details = [p.location, p.invitee_id ? null : mine ? "Planned by you" : `Planned by ${first(p.planner_name)}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      className={`flex flex-col gap-3 rounded-2xl p-3 ${
        invitedMe ? "bg-[var(--viz-track)]" : today ? "bg-accent-100" : "border border-divider"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex w-[5.25rem] shrink-0 flex-col items-center rounded-xl px-1 py-1.5 text-center ${
            invitedMe || today ? "bg-surface" : "bg-accent-100"
          }`}
        >
          <span className="text-[0.7rem] font-semibold tracking-wide text-muted uppercase">{dayWord(p)}</span>
          <span className="text-sm font-semibold tabular-nums">{clock12(p.start_time)}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-pretty break-words">{headline(p, me.id)}</p>
          {details && <p className="text-sm text-muted text-pretty break-words">{details}</p>}
          {p.note && <p className="mt-0.5 text-sm text-foreground/85 text-pretty break-words">&ldquo;{p.note}&rdquo;</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex shrink-0 -space-x-2">
            {p.going.slice(0, 4).map((g) => (
              <span key={g.id} className="rounded-full outline-2 outline-surface">
                <Avatar id={g.id} name={g.full_name} photo={g.avatar_url} size={28} />
              </span>
            ))}
          </span>
          <p className="min-w-0 text-sm text-pretty">
            {whoIsIn(p, me.id)}
            {p.not_going.length > 0 && <span className="text-muted">. Can&apos;t make it: {formatNames(p.not_going.map((x) => (x.id === me.id ? "you" : x.first_name)))}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-1">
          {mine ? (
            <ActionButton
              action={cancelPlan.bind(null, p.id)}
              label="Call it off"
              pendingLabel="Saving…"
              variant="quiet"
              align="start"
              confirm="Call off this workout? It comes off everyone's Today."
            />
          ) : p.my_answer === true ? (
            <ActionButton action={answerPlan.bind(null, p.id, false)} label="I'm out" pendingLabel="Saving…" variant="quiet" align="start" />
          ) : (
            <>
              {invitedMe && (
                <ActionButton action={answerPlan.bind(null, p.id, false)} label="Can't make it" pendingLabel="Saving…" variant="quiet" align="start" />
              )}
              <ActionButton action={answerPlan.bind(null, p.id, true)} label="I'm in" pendingLabel="Saving…" variant="primary" showSuccess={false} align="start" />
            </>
          )}
        </div>
      </div>
    </li>
  );
}
