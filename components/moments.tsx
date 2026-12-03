import Link from "next/link";
import { deleteEvent, deletePersonalMilestone, joinEvent, leaveEvent, saveResult } from "@/app/moment-actions";
import { formatDate, formatDay } from "@/lib/format";
import { formatSeconds, projectedDate, type EarnedMilestone, type FamilyEvent, type NextUp, type PersonalMilestone } from "@/lib/moments";
import { Medallion } from "./medallion";
import { ActionButton } from "./forms";
import { Avatar, CheckIcon, ProgressBar, titleClass } from "./ui";

const n = (x: number) => Math.round(x).toLocaleString("en-US");
const KIND_LABEL: Record<string, string> = { race: "Race", hike: "Hike", ride: "Ride", walk: "Walk", trip: "Trip", other: "Big day" };

// "Sat, Mar 14, 7:00 AM · 13.1 mi · Provo"
export function eventLine(e: FamilyEvent): string {
  const parts = [formatDay(e.event_date) + (e.start_time ? `, ${clock12(e.start_time)}` : "")];
  if (e.distance_mi) parts.push(`${Number(e.distance_mi)} mi`);
  if (e.location) parts.push(e.location);
  return parts.join(" · ");
}

function clock12(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// Today: the family's new milestones from the last 3 days. "Mom hit 1,000 miles."
export function FamilyMoments({ moments }: { moments: EarnedMilestone[] }) {
  if (moments.length === 0) return null;
  return (
    <ul className="rise flex flex-col gap-1.5 rounded-[24px] border border-divider bg-surface px-4 py-3 [animation-delay:60ms]">
      {moments.map((m) => (
        <li key={`${m.user_id}:${m.code}`} className="flex items-center gap-2.5 text-sm">
          <Medallion code={m.code} value={m.value} size={28} className="shrink-0" />
          <Link href={`/people/${m.user_id}#trophies`} className="min-w-0 flex-1 text-pretty hover:underline">
            <span className="font-semibold">{m.first_name}</span> {momentPhrase(m)}
          </Link>
          <span className="shrink-0 text-xs text-muted">{m.earned_at}</span>
        </li>
      ))}
    </ul>
  );
}

// "hit 1,000 miles", "earned First 10K", "finished Turkey Trot 5K", "reached a goal: ...".
function momentPhrase(m: EarnedMilestone): string {
  if (m.code.startsWith("race:")) return m.label.replace(/^Finished/, "finished");
  if (m.code.startsWith("pm:")) return `reached a milestone: ${m.label}`;
  if (/^(miles|life|reps|streak):/.test(m.code)) return `hit ${m.label}`;
  return `earned ${m.label}`;
}

// Goals page: the family's races and big days. Upcoming first (soonest on top), then the last
// 60 days with everyone's results.
export function EventList({ events, meId, isAdmin }: { events: FamilyEvent[]; meId: string; isAdmin: boolean }) {
  if (events.length === 0) {
    return <p className="text-sm text-muted text-pretty">Nothing on the calendar yet. Add a race, a hike, or a trip, and everyone can tap &ldquo;I&apos;m in.&rdquo;</p>;
  }
  return (
    <ul className="flex flex-col divide-y divide-divider">
      {events.map((e) => {
        const past = e.days_away < 0;
        return (
          <li key={e.id} className="flex flex-col gap-2 py-3 first:pt-0">
            <div className="flex items-start gap-3">
              <span
                className={`flex w-14 shrink-0 flex-col items-center rounded-xl py-1.5 ${
                  past ? "bg-accent-100 text-muted" : e.days_away <= 7 ? "bg-[var(--viz-track)] text-[#6b4510]" : "bg-accent-100"
                }`}
              >
                <span className="font-display text-xl leading-none tabular-nums">{past ? <CheckIcon className="mx-auto h-5 w-5" /> : e.days_away}</span>
                <span className="text-[0.65rem] font-medium">{past ? "done" : e.days_away === 1 ? "day" : "days"}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-pretty break-words">
                  {e.link ? (
                    <a href={e.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {e.title}
                    </a>
                  ) : (
                    e.title
                  )}
                </p>
                <p className="text-sm text-muted text-pretty">
                  {KIND_LABEL[e.kind] ?? "Big day"} · {eventLine(e)}
                </p>
              </div>
            </div>
            {e.people.length > 0 && (
              <ul className="flex flex-wrap gap-x-3 gap-y-1.5 pl-[4.25rem]">
                {e.people.map((p) => (
                  <li key={p.id} className="flex items-center gap-1.5 text-sm">
                    <Avatar id={p.id} name={p.full_name} photo={p.avatar_url} size={24} />
                    <span>{p.full_name.split(" ")[0]}</span>
                    {p.result_seconds && <span className="font-semibold tabular-nums">{formatSeconds(p.result_seconds)}</span>}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-start gap-2 pl-[4.25rem]">
              {!past &&
                (e.in ? (
                  <ActionButton action={leaveEvent.bind(null, e.id)} label="I'm out" pendingLabel="Saving…" variant="quiet" align="start" />
                ) : (
                  <ActionButton action={joinEvent.bind(null, e.id)} label="I'm in" pendingLabel="Saving…" align="start" />
                ))}
              {past && e.in && !e.my_result && (
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm font-medium text-accent-700">
                    Add my time
                  </summary>
                  <ResultInline id={e.id} />
                </details>
              )}
              {(e.created_by === meId || isAdmin) && (
                <ActionButton
                  action={deleteEvent.bind(null, e.id)}
                  label="Delete"
                  pendingLabel="Deleting…"
                  variant="quiet"
                  align="start"
                  confirm={`Delete "${e.title}"? Everyone's results on it go too.`}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// A plain form (no client JS needed): the time and a note.
function ResultInline({ id }: { id: string }) {
  return (
    <form
      action={async (fd: FormData) => {
        "use server";
        await saveResult(id, null, fd);
      }}
      className="mt-1 flex flex-wrap gap-2"
    >
      <input name="result" required placeholder="1:52:30" pattern="[0-9:]+" className="min-h-11 w-28 rounded-xl border border-divider bg-surface px-3 text-sm" />
      <input name="note" maxLength={280} placeholder="Note (optional)" className="min-h-11 min-w-0 flex-1 rounded-xl border border-divider bg-surface px-3 text-sm" />
      <button type="submit" className="min-h-11 rounded-full bg-accent-700 px-4 text-sm font-semibold text-white">
        Save
      </button>
    </form>
  );
}

// Goals page (yours, editable) and person pages: personal milestones with a bar and a pace line.
// "812 of 1,000 miles. At your pace, about Feb 14."
export function MilestoneList({
  milestones,
  today,
  editable = false,
}: {
  milestones: PersonalMilestone[];
  today: string;
  editable?: boolean;
}) {
  return (
    <ul className="flex flex-col gap-4">
      {milestones.map((m) => {
        const pct = Math.min(100, (100 * m.progress) / m.target);
        const unit = m.metric === "miles" ? (m.sport ? `${m.sport.toLowerCase()} miles` : "miles") : (m.unit ?? "reps");
        const eta = projectedDate(m, today);
        const late = eta && m.target_date && eta > m.target_date;
        // Where you'd be today if you were exactly on pace for the finish-by date.
        let pace: number | undefined;
        if (m.target_date && !m.done) {
          const total = (Date.parse(m.target_date) - Date.parse(m.start_date)) / 86_400_000 + 1;
          pace = Math.min(100, (100 * m.days_in) / total);
        }
        return (
          <li key={m.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-medium text-pretty break-words">{m.title}</p>
              {m.done && (
                <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-success-700">
                  <CheckIcon /> Done
                </span>
              )}
            </div>
            <ProgressBar value={pct} pace={pace} label={m.title} />
            <p className="text-sm text-muted tabular-nums text-pretty">
              {n(m.progress)} of {n(m.target)} {unit}.
              {!m.done && eta && ` At this pace, about ${eta.slice(0, 4) === today.slice(0, 4) ? formatDay(eta) : formatDate(eta)}${late ? ", after the finish-by date" : ""}.`}
              {!m.done && m.target_date && !eta && ` Finish by ${formatDay(m.target_date)}.`}
            </p>
            {editable && (
              <ActionButton
                action={deletePersonalMilestone.bind(null, m.id)}
                label="Remove"
                pendingLabel="Removing…"
                variant="quiet"
                align="start"
                confirm={`Remove "${m.title}"?`}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Person page: every medallion they've earned, newest first, then the next few on the ladders
// they've started. Long lists show the first 12 and fold the rest behind "Show all".
const FIRST_SHOWN = 12;

function MedalTile({ code, value, label, sub, locked = false }: { code: string; value: number | null; label: string; sub: string; locked?: boolean }) {
  return (
    <li className="flex flex-col items-center text-center">
      <Medallion code={code} value={value} size={84} locked={locked} />
      <span className={`mt-1.5 text-[13px] leading-4 font-semibold text-pretty ${locked ? "text-muted" : ""}`}>{label}</span>
      <span className="mt-0.5 text-xs text-muted text-pretty tabular-nums">{sub}</span>
    </li>
  );
}

const gridClass = "grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4 lg:grid-cols-6";

export function TrophyCase({ trophies, name, nextUp = [] }: { trophies: EarnedMilestone[]; name: string; nextUp?: NextUp[] }) {
  const first = trophies.slice(0, FIRST_SHOWN);
  const rest = trophies.slice(FIRST_SHOWN);
  return (
    <section id="trophies" aria-labelledby="trophies-title" className="scroll-mt-24">
      <h2 id="trophies-title" className={`${titleClass} mb-1`}>
        Medallions
      </h2>
      <p className="mb-4 text-sm text-muted text-pretty">
        {trophies.length === 0
          ? `None yet. ${name.split(" ")[0]} earns them automatically from runs, rides, walks, hikes, swims, reps, and streaks.`
          : `${trophies.length} earned automatically from Strava, logged reps, streaks, and races.`}
      </p>
      {first.length > 0 && (
        <ul className={gridClass}>
          {first.map((t) => (
            <MedalTile key={t.code} code={t.code} value={t.value} label={t.label} sub={t.earned_at} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <details className="group mt-5">
          <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-foreground">
            <span className="group-open:hidden">Show all {trophies.length}</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ul className={`${gridClass} mt-4`}>
            {rest.map((t) => (
              <MedalTile key={t.code} code={t.code} value={t.value} label={t.label} sub={t.earned_at} />
            ))}
          </ul>
        </details>
      )}
      {nextUp.length > 0 && (
        <div className="mt-6 border-t border-divider pt-4">
          <h3 className="mb-3 text-sm font-semibold">Next up</h3>
          <ul className={gridClass}>
            {nextUp.map((u) => (
              <MedalTile key={u.code} code={u.code} value={null} label={u.label} sub={u.hint} locked />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
