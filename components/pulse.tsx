import { hoursMinutes, sportName, workoutDistance } from "@/lib/format";
import type { ReactNode } from "react";
import type { PulseBeat } from "@/lib/queries";
import { Tip } from "./charts";

// The Pulse: today's check-ins across the family, drawn as a heartbeat line.
// The line runs left to right from 4 AM to midnight. It is flat until someone checks in; each
// check-in is one beat at the time it happened. The solid line stops at "now"; the dotted part
// is the rest of the day. Drawn on the server as one SVG path: no chart library.
//
// Each person has their own beat height (from their id), so the same person always looks the same.

const START = 4 * 60; // 4:00 AM, in minutes after midnight
const END = 24 * 60;
const W = 1000; // the SVG's own width units
const BASE = 96; // y of the flat line
const MIN_GAP = 30; // beats closer than this are nudged apart so each one is readable

const xOf = (minute: number) => ((Math.min(Math.max(minute, START), END) - START) / (END - START)) * W;

// A stable number 0..1 from a person's id.
function seed(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h / 997;
}

// One heartbeat centered on x: a small bump, a tall spike, a dip, and a second small bump.
function beatPath(x: number, height: number) {
  const top = BASE - height;
  return [
    `L ${x - 13} ${BASE}`,
    `Q ${x - 9.5} ${BASE - 9} ${x - 6} ${BASE}`,
    `L ${x - 3} ${BASE}`,
    `L ${x} ${top}`,
    `L ${x + 3} ${BASE + 16}`,
    `L ${x + 5.5} ${BASE}`,
    `L ${x + 8} ${BASE}`,
    `Q ${x + 12} ${BASE - 12} ${x + 16} ${BASE}`,
  ].join(" ");
}

// One spike on the line. Usually one check-in; in a big family, check-ins that land too close
// together to tell apart share one spike, and its card lists them.
type Placed = { beats: PulseBeat[]; x: number; height: number };

// More beats than this and nearby ones are grouped (about one spike per 35 minutes of the day).
const MAX_BEATS = 24;

// What the workout was, for a beat's hover card. A Strava check-in: the activity's name, then
// its sport, distance, moving time, and average heart rate. A hand check-in: the note, if any.
function beatWorkout(b: PulseBeat): { title: string | null; line: string } {
  if (b.activity_name === null) return { title: null, line: b.note ? `\u201c${b.note}\u201d` : "Checked in by hand" };
  const type = b.sport_type ?? "";
  const line = [
    sportName(type),
    workoutDistance(type, b.distance_m),
    b.moving_time_s ? hoursMinutes(b.moving_time_s) : "",
    b.heartrate !== null ? `${b.heartrate} bpm` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { title: b.activity_name, line };
}

function placeBeats(beats: PulseBeat[]): Placed[] {
  // Group first (only when crowded): a beat joins the group before it when it's within MIN_GAP
  // of where that group started.
  const groups: { beats: PulseBeat[]; x0: number }[] = [];
  for (const b of beats) {
    const last = groups[groups.length - 1];
    if (beats.length > MAX_BEATS && last && xOf(b.minute) - last.x0 < MIN_GAP) last.beats.push(b);
    else groups.push({ beats: [b], x0: xOf(b.minute) });
  }
  const out: Placed[] = [];
  for (const g of groups) {
    const before = out.length ? out[out.length - 1].x : -Infinity;
    const x = Math.min(Math.max(g.x0, before + MIN_GAP, 16), W - 20);
    // A group stands a little taller than any one person's beat.
    const height = g.beats.length > 1 ? 80 : 52 + Math.round(seed(g.beats[0].member_id) * 26);
    out.push({ beats: g.beats, x, height });
  }
  return out;
}

export function Pulse({
  beats,
  nowMinute,
  meId,
  peopleWithGoals,
  peopleCheckedIn,
  everyoneDone,
  refresh,
}: {
  beats: PulseBeat[];
  nowMinute: number;
  meId: string;
  peopleWithGoals: number;
  peopleCheckedIn: number;
  everyoneDone: boolean;
  refresh?: ReactNode; // the Strava refresh button, at the end of the header
}) {
  // Place the beats, nudging any that would overlap the one before.
  const placed = placeBeats(beats);
  const nowX = Math.max(xOf(nowMinute), placed.length ? placed[placed.length - 1].x + 22 : 0, 6);
  const line = `M 0 ${BASE} ${placed.map((b) => beatPath(b.x, b.height)).join(" ")} L ${Math.min(nowX, W)} ${BASE}`;
  const latest = beats[beats.length - 1];
  const pct = (x: number) => `${(x / W) * 100}%`;

  const summary =
    beats.length === 0
      ? "Quiet so far today. The first check-in starts the pulse."
      : `${beats.length} check-in${beats.length === 1 ? "" : "s"} today from ${peopleCheckedIn} of ${peopleWithGoals} people. Latest: ${latest.first_name}, ${latest.at}.`;

  return (
    <section aria-labelledby="pulse-heading" className="rise rounded-[28px] border border-divider bg-surface p-4 sm:rounded-[32px] sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="pulse-heading" className="mr-auto font-display text-xl leading-6 sm:text-[1.375rem] sm:leading-7">
          Family pulse
        </h2>
        {everyoneDone ? (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-heart-100 px-2.5 py-1 text-sm font-semibold text-heart-ink">
            Whole family day
          </p>
        ) : (
          peopleWithGoals > 0 && (
            <p className="text-sm text-muted tabular-nums">
              {peopleCheckedIn} of {peopleWithGoals} checked in
            </p>
          )
        )}
        {refresh}
      </div>

      {/* While the mouse is over the line, a beat that kept focus from an earlier click hides
          its card, so two cards never overlap. */}
      <div className="relative mt-2 h-28 select-none sm:h-32 [&:hover>div:focus:not(:hover)>[role=tooltip]]:hidden">
        <div className="pulse-draw absolute inset-0">
          <svg viewBox={`0 0 ${W} 130`} preserveAspectRatio="none" className="h-full w-full overflow-visible" role="img" aria-label={summary}>
            {/* The rest of the day: a dotted flat line. */}
            <line
              x1={Math.min(nowX, W)}
              x2={W}
              y1={BASE}
              y2={BASE}
              stroke="var(--upcoming)"
              strokeWidth={2}
              strokeDasharray="2 6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={line}
              fill="none"
              stroke="var(--heart)"
              strokeWidth={2.25}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>

        {/* "Now": a dot at the end of the solid line, with a soft ring that breathes. */}
        <span
          aria-hidden
          className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-heart"
          style={{ left: pct(Math.min(nowX, W)), top: `${(BASE / 130) * 100}%` }}
        >
          <span className="pulse-ping absolute inset-0 rounded-full bg-heart" />
        </span>

        {/* One focusable target per beat: hover, tap, or tab to see who it was. */}
        {placed.map((p, i) => {
          const mine = p.beats.some((b) => b.member_id === meId);
          const dot = (
            <span
              aria-hidden
              className={`beat-in absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${p.beats.length > 1 ? "h-2.5 w-2.5" : "h-2 w-2"} ${
                mine ? "bg-heart-ink" : "bg-heart"
              }`}
              style={{ top: `${((BASE - p.height) / 130) * 100}%`, animationDelay: `${Math.min(i * 60, 600) + 500}ms` }}
            />
          );
          // The card is 15rem wide, so it opens inward from the outer 40% of the line.
          const align = p.x < 400 ? "left" : p.x > 600 ? "right" : "center";
          if (p.beats.length > 1) {
            const first = p.beats[0];
            const last = p.beats[p.beats.length - 1];
            const span = first.at === last.at ? first.at : `${first.at} to ${last.at}`;
            const spoken = `${p.beats.length} check-ins, ${span}: ${p.beats.map((b) => `${b.first_name}, ${b.title}`).join("; ")}`;
            return (
              <Tip
                key={`group-${first.member_id}-${first.minute}-${i}`}
                value={`${p.beats.length} check-ins`}
                detail={span}
                label={spoken}
                card={
                  <>
                    <span className="block">
                      <span className="font-semibold">{p.beats.length} check-ins</span>
                      <span className="text-white/80"> · {span}</span>
                    </span>
                    <span className="mt-1.5 block border-t border-white/20 pt-1.5">
                      {p.beats.slice(0, 5).map((b, j) => (
                        <span key={j} className="block truncate">
                          <span className="font-semibold">{b.member_id === meId ? "You" : b.first_name}</span>
                          <span className="text-white/80"> · {b.title}, {b.at}</span>
                        </span>
                      ))}
                      {p.beats.length > 5 && <span className="block text-white/80">and {p.beats.length - 5} more</span>}
                    </span>
                  </>
                }
                align={align}
                className="!absolute inset-y-0 w-9 -translate-x-1/2"
                style={{ left: pct(p.x) }}
              >
                <span className="sr-only">{spoken}</span>
                {dot}
              </Tip>
            );
          }
          const b = p.beats[0];
          const who = b.member_id === meId ? "You" : b.first_name;
          const workout = beatWorkout(b);
          const spoken = `${b.first_name}: ${b.title}, ${b.at}. ${workout.title ? `${workout.title}, ` : ""}${workout.line}`;
          return (
          <Tip
            key={`${b.member_id}-${b.title}-${i}`}
            value={who}
            detail={`${b.title}, ${b.at}`}
            label={spoken}
            card={
              <>
                <span className="block">
                  <span className="font-semibold">{who}</span>
                  <span className="text-white/80"> · {b.title}, {b.at}</span>
                </span>
                <span className="mt-1.5 block border-t border-white/20 pt-1.5">
                  {workout.title && <span className="block font-semibold break-words">{workout.title}</span>}
                  <span className="block text-white/80 tabular-nums break-words">{workout.line}</span>
                </span>
              </>
            }
            align={align}
            className="!absolute inset-y-0 w-9 -translate-x-1/2"
            style={{ left: pct(p.x) }}
          >
            <span className="sr-only">{spoken}</span>
            {dot}
          </Tip>
          );
        })}
        <ol aria-hidden className="absolute inset-x-0 bottom-0 h-4 text-xs text-muted">
          {[
            [6 * 60, "6 AM"],
            [12 * 60, "Noon"],
            [18 * 60, "6 PM"],
          ].map(([m, label]) => (
            <li key={label} className="absolute -translate-x-1/2" style={{ left: pct(xOf(m as number)) }}>
              {label}
            </li>
          ))}
        </ol>
      </div>

      <p className="mt-2 text-sm text-muted text-pretty">{summary}</p>
    </section>
  );
}
