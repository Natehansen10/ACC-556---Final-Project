import Link from "next/link";
import { RouteMap } from "@/components/route-map";
import { RouteSketch } from "@/components/together";
import { Card, HeartIcon, titleClass } from "@/components/ui";
import { decodePolyline, trimEnds } from "@/lib/geo";
import { feet, formatDay, hoursMinutes, paceOrSpeed, sportName, workoutDistance } from "@/lib/format";
import { hardestWithHeartRate, type Workout } from "@/lib/workouts";

// What a workout was, in three sizes:
//   workoutSummary   one line of text (tooltips and screen readers)
//   WorkoutTipLines  the inside of a small hover card (Pulse beats, the 26-week grid, the tile arrow)
//   TodayWorkout     the "Today's workout" card on a person's page, with the heartbeat line
// Everything here is drawn on the server except the route map, which runs in the browser
// (components/route-map.tsx). The family shares workout details with each other (README,
// Strava rules), so the same card is shown on your own page and on anyone else's.

// How far around a route's start and finish stays off the map: 0.125 miles is about 200 metres.
const HIDDEN_ENDS_MILES = 0.125;

// "Run · 5.0 mi · 40m · 152 bpm" for a Strava workout; "Checked in by hand" for the rest.
export function workoutSummary(w: Workout): string {
  if (!w.from_strava) return "Checked in by hand";
  const type = w.sport_type ?? "";
  return [
    sportName(type),
    workoutDistance(type, w.distance_m),
    w.moving_time_s ? hoursMinutes(w.moving_time_s) : "",
    w.heartrate !== null ? `${w.heartrate} bpm` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

// The workout's own title: the activity's name from Strava, or the goal for a hand check-in.
export function workoutTitle(w: Workout): string {
  return (w.from_strava ? w.name : w.goal) ?? "Workout";
}

// One sentence per workout, for aria-labels.
export function workoutSentence(w: Workout): string {
  return [
    workoutTitle(w),
    workoutSummary(w),
    w.from_strava && w.goal ? `goal ${w.goal}` : "",
    w.note ? `note: ${w.note}` : "",
    w.at ?? "",
  ]
    .filter(Boolean)
    .join(", ");
}

// The inside of a hover card: each workout that day, newest first. Spans only, because the
// tooltip itself is a span. Shows the first `limit` and counts the rest.
export function WorkoutTipLines({ workouts, limit = 3 }: { workouts: Workout[]; limit?: number }) {
  const shown = workouts.slice(0, limit);
  const more = workouts.length - shown.length;
  return (
    <>
      {shown.map((w, i) => (
        <span key={i} className={`block ${i > 0 ? "mt-1.5 border-t border-white/20 pt-1.5" : ""}`}>
          <span className="block font-semibold break-words">{workoutTitle(w)}</span>
          <span className="block text-white/80 tabular-nums">
            {workoutSummary(w)}
            {w.at && ` · ${w.at}`}
          </span>
          {w.from_strava && w.goal && <span className="block text-white/80 break-words">Goal: {w.goal}</span>}
          {w.note && <span className="block text-white/80 break-words">&ldquo;{w.note}&rdquo;</span>}
        </span>
      ))}
      {more > 0 && <span className="mt-1.5 block text-white/80">and {more} more</span>}
    </>
  );
}

// ------------------------------------------------------------
// The heartbeat line (an electrocardiogram strip)
// ------------------------------------------------------------
// One beat is drawn once and repeated side by side. The strip slides left by exactly one beat
// per heartbeat, so the beats pass at the workout's real average heart rate: 150 bpm is one
// beat every 400 ms, 110 bpm one every 545 ms. It runs for about six seconds, then rests.
const BEAT_W = 150; // px between beats
const BEATS_DRAWN = 18; // wide enough for any screen
const DEFAULT_PERIOD_MS = 1000; // the steady rhythm when no heart rate was recorded

function beat(x: number) {
  return `L ${x + 34} 40 Q ${x + 41} 31 ${x + 48} 40 L ${x + 58} 40 L ${x + 63} 46 L ${x + 70} 9 L ${x + 77} 54 L ${x + 82} 40 L ${x + 94} 40 Q ${x + 104} 27 ${x + 114} 40 L ${x + BEAT_W} 40`;
}
const BEATING_PATH = `M 0 40 ${Array.from({ length: BEATS_DRAWN }, (_, i) => beat(i * BEAT_W)).join(" ")}`;

// Resting: three small, soft beats, each lower than the last, then a level line.
const RESTING_PATH = [
  "M 0 40 L 70 40",
  "Q 78 36 86 40 L 96 40 L 101 43 L 108 18 L 115 47 L 120 40 L 134 40 Q 146 33 158 40 L 230 40",
  "Q 238 37 246 40 L 256 40 L 261 42 L 268 25 L 275 45 L 280 40 L 294 40 Q 306 35 318 40 L 390 40",
  "Q 398 38 406 40 L 416 40 L 421 41 L 428 32 L 435 43 L 440 40 L 454 40 Q 466 37 478 40",
  "L 1000 40",
].join(" ");

function periodMs(bpm: number | null) {
  return bpm === null ? DEFAULT_PERIOD_MS : Math.round(60000 / Math.min(Math.max(bpm, 40), 220));
}

function BeatingLine({ bpm }: { bpm: number | null }) {
  const period = periodMs(bpm);
  const beats = Math.max(4, Math.round(6000 / period));
  return (
    <div className="ecg pulse-draw relative h-16 w-full min-w-0 shrink-0 overflow-hidden sm:w-auto sm:flex-1" aria-hidden>
      <svg
        width={BEAT_W * BEATS_DRAWN}
        height={64}
        viewBox={`0 0 ${BEAT_W * BEATS_DRAWN} 64`}
        className="ecg-run absolute top-0 left-0 max-w-none"
        style={{ animationDuration: `${period}ms`, animationIterationCount: beats }}
      >
        <path d={BEATING_PATH} fill="none" stroke="var(--heart)" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function RestingLine() {
  return (
    <div className="pulse-draw h-16" style={{ animationDuration: "2600ms" }} aria-hidden>
      <svg viewBox="0 0 1000 64" preserveAspectRatio="none" className="h-full w-full">
        <path
          d={RESTING_PATH}
          fill="none"
          stroke="var(--color-accent-500)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

// ------------------------------------------------------------
// "Today's workout": one person, one day. It opens on today. Picking a day in the 26-week grid
// below it shows that day here instead (the page passes `day`), with a link back to today.
// Nothing is stored: it is drawn from that day's rows, so tomorrow it starts empty on its own.
// ------------------------------------------------------------
export function TodayWorkout({
  workouts,
  day,
  today,
  backHref,
  first,
  isMe,
}: {
  workouts: Workout[]; // this person's workouts on `day`, newest first
  day: string; // the day being shown
  today: string;
  backHref: string; // this page showing today again
  first: string;
  isMe: boolean;
}) {
  const past = day !== today;
  const heading = (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 className={titleClass}>{past ? "Past workout" : <>Today&rsquo;s workout</>}</h2>
      <p className="text-sm text-muted">
        {formatDay(day)}
        {past && (
          <>
            {" · "}
            <Link href={backHref} className="inline-flex min-h-11 items-center font-semibold text-accent-700 underline decoration-divider underline-offset-4 hover:text-accent-900">
              Back to today
            </Link>
          </>
        )}
      </p>
    </div>
  );

  if (workouts.length === 0) {
    return (
      <div id="today" className="scroll-mt-6">
        <Card className="rise">
          {heading}
          <RestingLine />
          <p className="workout-in mt-1 text-sm text-muted" style={{ animationDelay: "2400ms" }}>
            {isMe ? "Resting so far today. No workout logged yet." : `${first} is resting so far today. No workout logged yet.`}
          </p>
        </Card>
      </div>
    );
  }

  const hardest = hardestWithHeartRate(workouts);
  const bpm = hardest?.heartrate ?? null;
  const period = periodMs(bpm);
  const beats = Math.max(4, Math.round(6000 / period));
  const several = workouts.length > 1;

  return (
    <div id="today" className="scroll-mt-6">
      <Card className="rise">
        {heading}
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
          <BeatingLine bpm={bpm} />
          <p className="workout-in flex shrink-0 items-center gap-2" style={{ animationDelay: "700ms" }}>
            {/* The heart beats in time with the line. */}
            <span className="heart-beat flex" style={{ animationDuration: `${period}ms`, animationIterationCount: beats }}>
              <HeartIcon filled className={`h-6 w-6 ${bpm === null ? "text-accent-500" : "text-heart"}`} />
            </span>
            {bpm !== null ? (
              <span className="leading-none">
                <span className="font-display text-[2rem] text-heart-ink tabular-nums">{bpm}</span>
                <span className="ml-1 text-sm text-muted">bpm avg</span>
              </span>
            ) : (
              <span className="text-sm text-muted sm:max-w-[9rem]">No heart rate recorded</span>
            )}
          </p>
        </div>
        <p className="workout-in mt-1 text-sm text-muted text-pretty" style={{ animationDelay: "700ms" }}>
          {bpm === null
            ? "No heart rate was recorded, so the line keeps a steady default rhythm."
            : several
              ? `The line beats at the hardest one's average heart rate: ${workoutTitle(hardest!)}.`
              : "The line beats at this workout's average heart rate."}
        </p>

        <ul className="workout-in mt-4 flex flex-col divide-y divide-divider" style={{ animationDelay: "1500ms" }}>
          {workouts.map((w, i) => (
            <li key={i} className="py-4 first:pt-0 last:pb-0">
              <WorkoutDetails w={w} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// One workout in full. A Strava workout gets its numbers; a hand check-in gets its goal and note.
function WorkoutDetails({ w }: { w: Workout }) {
  if (!w.from_strava) {
    return (
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold break-words">{workoutTitle(w)}</h3>
        <p className="text-sm text-muted">
          Checked in by hand{w.at && ` at ${w.at}`}. No heart rate was recorded.
        </p>
        {w.note && <p className="text-sm text-foreground/85 text-pretty break-words">&ldquo;{w.note}&rdquo;</p>}
      </div>
    );
  }

  const type = w.sport_type ?? "";
  const speed = paceOrSpeed(type, w.distance_m, w.moving_time_s);
  const stats = [
    { label: "Distance", value: workoutDistance(type, w.distance_m) },
    { label: "Moving time", value: w.moving_time_s ? hoursMinutes(w.moving_time_s) : "" },
    { label: speed?.label ?? "Pace", value: speed?.value ?? "" },
    { label: "Climbed", value: w.climb_m !== null && w.climb_m * 3.28084 >= 1 ? feet(w.climb_m) : "" },
    { label: "Avg heart rate", value: w.heartrate !== null ? `${w.heartrate} bpm` : "Not recorded" },
    { label: "Relative Effort", value: w.suffer_score !== null ? String(w.suffer_score) : "" },
  ].filter((s) => s.value);
  // The route for the map: unpacked here on the server, with everything near its start and
  // finish cut off. A route too
  // short for that falls back to the small sketch, which shows a shape and no place.
  const onMap = w.route ? trimEnds(decodePolyline(w.route), HIDDEN_ENDS_MILES) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{workoutTitle(w)}</h3>
          <p className="text-sm text-muted text-pretty">
            {sportName(type)}
            {w.at && ` · started ${w.at}`}
            {w.goal ? ` · counted for ${w.goal}` : " · not linked to a goal"}
          </p>
        </div>
        {w.route && !onMap && (
          <span className="shrink-0">
            <RouteSketch route={w.route} className="h-16 w-24 sm:h-20 sm:w-28" />
            <span className="sr-only">Route sketch</span>
          </span>
        )}
      </div>
      {onMap && <RouteMap points={onMap} label={`Map of the route: ${workoutTitle(w)}`} />}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[16px] bg-track/60 px-3 py-2.5">
            <dd className="font-display text-lg tabular-nums">{s.value}</dd>
            <dt className="text-sm text-muted">{s.label}</dt>
          </div>
        ))}
      </dl>
    </div>
  );
}
