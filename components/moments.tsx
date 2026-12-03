import Link from "next/link";
import { deleteEvent, deletePersonalMilestone, joinEvent, leaveEvent, saveResult } from "@/app/moment-actions";
import { formatDate, formatDay } from "@/lib/format";
import { formatSeconds, projectedDate, type EarnedMilestone, type FamilyEvent, type PersonalMilestone } from "@/lib/moments";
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
          <Medal />
          <Link href={`/people/${m.user_id}#trophies`} className="min-w-0 flex-1 text-pretty hover:underline">
            <span className="font-semibold">{m.first_name}</span> {momentPhrase(m)}
          </Link>
          <span className="shrink-0 text-xs text-muted">{m.earned_at}</span>
        </li>
      ))}
    </ul>
  );
}

// "hit 1,000 miles", "ran 13.1 miles in one go", "finished Turkey Trot 5K", "reached 10,000 pushups".
function momentPhrase(m: EarnedMilestone): string {
  if (m.code.startsWith("race:")) return m.label.replace(/^Finished/, "finished");
  if (m.code === "run:10") return "ran 10 miles in one go for the first time";
  if (m.code === "run:13.1") return "ran a half marathon distance";
  if (m.code === "run:26.2") return "ran a marathon distance";
  if (m.code.startsWith("pm:")) return `reached a milestone: ${m.label}`;
  return `hit ${m.label}`;
}

function Medal({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden className="shrink-0">
      <path d="M38 6h18l8 30H46z" fill="#9a6417" />
      <path d="M82 6H64l-8 30h18z" fill="#b8893f" />
      <circle cx="60" cy="72" r="42" fill="#e3b04b" />
      <path d="M60 50l6.5 13.2 14.5 2.1-10.5 10.2 2.5 14.5L60 83.2l-13 6.8 2.5-14.5L39 65.3l14.5-2.1z" fill="#fffdf8" />
    </svg>
  );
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
                  <Medal size={16} /> Done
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

// Person page: every milestone they've earned. Big ones get a medal, small ones a dot.
export function TrophyCase({ trophies, name }: { trophies: EarnedMilestone[]; name: string }) {
  return (
    <section id="trophies" aria-labelledby="trophies-title" className="scroll-mt-24">
      <h2 id="trophies-title" className={`${titleClass} mb-3`}>
        Trophy case
      </h2>
      {trophies.length === 0 ? (
        <p className="text-sm text-muted text-pretty">
          No milestones yet. They come from miles, streaks, reps, races, and {name.split(" ")[0]}&apos;s own milestones.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {trophies.map((t) => (
            <li
              key={t.code}
              className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 ${t.tier === "big" ? "bg-[var(--viz-track)]" : "bg-accent-100"}`}
            >
              {t.tier === "big" ? <Medal size={28} /> : <span className="mx-1.5 h-3 w-3 shrink-0 rounded-full bg-[var(--viz-1)]" aria-hidden />}
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-pretty break-words">{t.label}</span>
                <span className="block text-xs text-muted">{t.earned_at}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
