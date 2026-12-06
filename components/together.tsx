import type { ReactNode } from "react";
import type { FamilyToday, Journey, JourneyShare, VolumeRow } from "@/lib/queries";
import Link from "next/link";
import { formatDate, formatDay, hoursMinutes, howLong } from "@/lib/format";
import { decodePolyline, greatCircle, partOfLine, type LatLng } from "@/lib/geo";
import { JourneyMap } from "./journey-map";
import { Tip } from "./charts";
import { Card, ChevronIcon, titleClass } from "./ui";

// The family's joint numbers: everyone's Strava distance added together and who brought how
// much (Volume page), and a journey card (Journey page). Drawn on the server, no chart library.

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;
const EVEREST_FT = 29032;
// One shade per person, darkest for the biggest share (the chart ochre ramp, extended).
const SHADES = ["#6b4510", "#9a6417", "#b8893f", "#cda766", "#dcc08f", "#e8d5b0", "#efe0c2", "#f4ead6"];

const mi = (meters: number) => meters / METERS_PER_MILE;
const fmtMiles = (m: number) => m.toLocaleString("en-US", { maximumFractionDigits: m < 100 ? 1 : 0 });
const firstName = (name: string) => name.split(" ")[0];

// "Together": the chosen range, all connected people, run + ride + walk and hike.
export function TogetherCard({ rows, title }: { rows: VolumeRow[]; title: string }) {
  const road = rows.filter((r) => r.sport === "Run" || r.sport === "Ride" || r.sport === "Walk");
  const meters = road.reduce((a, r) => a + r.meters, 0);
  const seconds = rows.reduce((a, r) => a + r.seconds, 0);
  const activities = rows.reduce((a, r) => a + r.activities, 0);
  const climbFt = rows.reduce((a, r) => a + r.climb_m, 0) * FEET_PER_METER;
  const everests = climbFt / EVEREST_FT;

  const people = [...new Set(road.map((r) => r.member_id))]
    .map((id) => {
      const mine = road.filter((r) => r.member_id === id);
      return { id, name: mine[0].full_name, meters: mine.reduce((a, r) => a + r.meters, 0) };
    })
    .filter((p) => p.meters > 0)
    .sort((a, b) => b.meters - a.meters);

  if (activities === 0) return null;

  return (
    <Card className="rise">
      <h2 className={titleClass}>Together</h2>
      <p className="mt-1 text-sm text-muted">{title}, everyone added up.</p>

      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        <p>
          <span className="font-display text-[2.75rem] leading-none tabular-nums sm:text-[3.25rem]">{fmtMiles(mi(meters))}</span>
          <span className="ml-1.5 text-sm text-muted">miles on foot and bike</span>
        </p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Stat label="activities" value={activities.toLocaleString("en-US")} />
          <Stat label="moving" value={hoursMinutes(seconds)} />
          {climbFt >= 100 && (
            <Stat
              label={everests >= 0.1 ? `ft climbed, ${everests.toFixed(1)}× Everest` : "ft climbed"}
              value={Math.round(climbFt).toLocaleString("en-US")}
            />
          )}
        </dl>
      </div>

      {people.length > 0 && (
        <>
          <div className="mt-5 flex h-4 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Each person's share of the miles">
            {people.map((p, i) => (
              <span
                key={p.id}
                className="grow-x h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(100 * p.meters) / meters}%`, background: SHADES[Math.min(i, SHADES.length - 1)], animationDelay: `${i * 60}ms` }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {people.map((p, i) => (
              <li key={p.id} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full outline-1 outline-[var(--viz-track-edge)]/30"
                  style={{ background: SHADES[Math.min(i, SHADES.length - 1)] }}
                />
                <span className="font-medium">{firstName(p.name)}</span>
                <span className="text-muted tabular-nums">
                  {fmtMiles(mi(p.meters))} mi · {Math.round((100 * p.meters) / meters)}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dd className="font-semibold tabular-nums">{value}</dd>
      <dt className="text-muted">{label}</dt>
    </div>
  );
}

// "81 days (about 3 months)": the exact day count, plus the rounder version once it is long.
function daysAndMonths(days: number) {
  const d = Math.max(1, Math.round(days));
  const exact = `${d.toLocaleString("en-US")} day${d === 1 ? "" : "s"}`;
  return days < 60 ? exact : `${exact} (${howLong(days)})`;
}

// A journey's finish line (sql/23), in one sentence, with how it's going:
//   "Finish by Mar 1: 89 days left. Needs 4.2 miles a day; the family averages 5.1." (on pace)
//   "Missed the Mar 1 finish. 120 miles to go." / "We made it. Reward: pizza night."
// Days left counts today, so on the finish date itself there is 1 day left.
// short = the Today strip's version, without the date and reward (the strip shows the reward itself).
export type FinishLine = { text: string; short: string; tone: "good" | "behind" | "done" | "missed" };

export function finishLine(journey: Journey, miles: number, milesPerDay: number, today: string): FinishLine | null {
  const reward = journey.reward ? ` Reward: ${journey.reward}.` : "";
  if (miles >= journey.target_miles) {
    return journey.reward ? { text: `We made it. Reward: ${journey.reward}.`, short: "We made it.", tone: "done" } : null;
  }
  if (!journey.end_date) {
    return journey.reward ? { text: `Reward when we get there: ${journey.reward}.`, short: "", tone: "good" } : null;
  }
  const left = journey.target_miles - miles;
  const end = journey.end_date.slice(0, 4) === today.slice(0, 4) ? formatDay(journey.end_date) : formatDate(journey.end_date);
  const daysLeft = Math.round((Date.parse(journey.end_date) - Date.parse(today)) / 86_400_000) + 1;
  if (daysLeft <= 0) {
    return { text: `Missed the ${end} finish. ${fmtMiles(left)} miles to go.`, short: `Missed the ${end} finish.`, tone: "missed" };
  }
  const needed = left / daysLeft;
  const onPace = milesPerDay >= needed;
  const days = daysLeft === 1 ? "last day" : `${daysLeft} days left`;
  const pace = milesPerDay > 0 ? `; the family averages ${milesPerDay.toFixed(1)}` : "";
  return {
    text: `Finish by ${end}: ${days}. Needs ${needed.toFixed(1)} miles a day${pace}.${reward}`,
    short: `${days[0].toUpperCase() + days.slice(1)}. Needs ${needed.toFixed(1)} mi a day${milesPerDay > 0 ? ` (family pace ${milesPerDay.toFixed(1)})` : ""}.`,
    tone: onPace ? "good" : "behind",
  };
}

const TONE: Record<FinishLine["tone"], string> = {
  good: "text-success-700",
  behind: "text-heart-ink",
  done: "font-semibold text-success-700",
  missed: "text-muted",
};

// The trail: a winding line from start to finish. The solid part is how far the family has
// come; the marker sits at the front of it. Points are worked out here so the marker can be
// placed exactly at "progress" along the line's length.
const TW = 600;
const TH = 120;
const TRAIL: [number, number][] = Array.from({ length: 121 }, (_, i) => {
  const t = i / 120;
  return [24 + t * (TW - 48), TH / 2 + Math.sin(t * Math.PI * 3) * 34 * (1 - 0.25 * t)];
});
const SEG = TRAIL.slice(1).map(([x, y], i) => Math.hypot(x - TRAIL[i][0], y - TRAIL[i][1]));
const TRAIL_LEN = SEG.reduce((a, b) => a + b, 0);

// The point a fraction f (0..1) of the way along the trail, and the points up to it.
function along(f: number) {
  let left = Math.min(Math.max(f, 0), 1) * TRAIL_LEN;
  const done: [number, number][] = [TRAIL[0]];
  for (let i = 0; i < SEG.length; i++) {
    if (left >= SEG[i]) {
      left -= SEG[i];
      done.push(TRAIL[i + 1]);
    } else {
      const k = left / SEG[i];
      done.push([
        TRAIL[i][0] + (TRAIL[i + 1][0] - TRAIL[i][0]) * k,
        TRAIL[i][1] + (TRAIL[i + 1][1] - TRAIL[i][1]) * k,
      ]);
      break;
    }
  }
  return done;
}
const pts = (p: [number, number][]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

export function JourneyCard({
  journey,
  shares,
  startLabel,
  milesPerDay,
  todayMeters = 0,
  today,
  children,
}: {
  journey: Journey;
  shares: JourneyShare[];
  startLabel: string;
  milesPerDay: number; // the family's pace (each person's own daily average, added up), for "how long until we arrive"
  todayMeters?: number; // what the family added today (0 when the journey starts after today)
  today: string; // for the finish line's days left
  children?: ReactNode; // the admin's controls
}) {
  const miles = mi(shares.reduce((a, s) => a + s.meters, 0));
  const f = Math.min(miles / journey.target_miles, 1);
  const arrived = miles >= journey.target_miles;
  const done = along(f);
  const [mx, my] = done[done.length - 1];
  const top = Math.max(...shares.map((s) => s.meters), 1);
  // What is left, divided by an average family day. Also shown when you point at the car or boat.
  const left = Math.max(journey.target_miles - miles, 0);
  const eta =
    arrived || milesPerDay <= 0
      ? null
      : `${daysAndMonths(left / milesPerDay)} to go at ${milesPerDay.toFixed(1)} miles a day`;
  // Picked on the map: draw the real road. With no road saved (across an ocean, to a pole),
  // the journey is the shortest line over the globe, and the marker is a boat.
  const finish = finishLine(journey, miles, milesPerDay, today);
  let mapLine: LatLng[] | null = null;
  let bySea = false;
  if (journey.start_lat !== null && journey.start_lng !== null && journey.end_lat !== null && journey.end_lng !== null) {
    const road = journey.route_polyline ? decodePolyline(journey.route_polyline) : [];
    bySea = road.length < 2;
    mapLine = bySea ? greatCircle([journey.start_lat, journey.start_lng], [journey.end_lat, journey.end_lng]) : road;
  }
  return (
    <Card className="rise">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className={titleClass}>{journey.title}</h3>
        <p className="flex items-center gap-2 text-sm tabular-nums">
          {todayMeters > 0 && (
            <span className="rounded-full bg-heart-100 px-2 py-0.5 text-xs font-semibold text-heart-ink">
              +{fmtMiles(mi(todayMeters))} mi today
            </span>
          )}
          <span className={arrived ? "font-semibold text-success-700" : "text-muted"}>
            {arrived ? "We made it" : `${Math.round(f * 100)}% of the way`}
          </span>
        </p>
      </div>
      <p className="mt-1 text-sm text-muted tabular-nums">
        <span className="font-semibold text-foreground">{fmtMiles(miles)}</span> of{" "}
        {journey.target_miles.toLocaleString("en-US")} miles, together, since {startLabel}.
        {!arrived && ` ${fmtMiles(journey.target_miles - miles)} to go.`}
      </p>
      {eta && <p className="mt-0.5 text-sm font-medium text-heart-ink">{eta[0].toUpperCase() + eta.slice(1)}.</p>}
      {finish && <p className={`mt-0.5 text-sm text-pretty tabular-nums ${TONE[finish.tone]}`}>{finish.text}</p>}

      {mapLine ? (
        <div className="mt-3">
          <JourneyMap
            line={mapLine}
            done={partOfLine(mapLine, f)}
            arrived={arrived}
            bySea={bySea}
            eta={eta ? `${eta[0].toUpperCase() + eta.slice(1)}. ${fmtMiles(left)} miles left.` : null}
          />
        </div>
      ) : (
      <div className="relative mt-3">
        <svg viewBox={`0 0 ${TW} ${TH}`} className="w-full" role="img" aria-label={`${Math.round(f * 100)}% of the way`}>
          <polyline points={pts(TRAIL)} fill="none" stroke="var(--upcoming)" strokeWidth={3} strokeDasharray="1 9" strokeLinecap="round" />
          {/* Quarter marks along the way. */}
          {[0.25, 0.5, 0.75].map((q) => {
            const p = along(q);
            const [x, y] = p[p.length - 1];
            return <circle key={q} cx={x} cy={y} r={4} fill="var(--surface)" stroke={q <= f ? "var(--heart)" : "var(--upcoming)"} strokeWidth={2} />;
          })}
          <polyline points={pts(done)} fill="none" stroke="var(--heart)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={TRAIL[0][0]} cy={TRAIL[0][1]} r={5} fill="var(--heart)" />
          {/* The finish: a flag. */}
          <g transform={`translate(${TRAIL[120][0]}, ${TRAIL[120][1]})`}>
            <line x1={0} y1={4} x2={0} y2={-22} stroke={arrived ? "var(--color-success-600)" : "var(--foreground)"} strokeWidth={2} strokeLinecap="round" />
            <path d="M0 -22 L16 -17 L0 -11 Z" fill={arrived ? "var(--color-success-600)" : "var(--foreground)"} />
          </g>
          {!arrived && (
            <g>
              <circle cx={mx} cy={my} r={11} fill="var(--heart)" opacity={0.18} />
              <circle cx={mx} cy={my} r={6.5} fill="var(--heart)" stroke="var(--surface)" strokeWidth={2.5} />
            </g>
          )}
        </svg>
      </div>
      )}

      {shares.some((s) => s.meters > 0) && (
        <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {shares.map((s) => (
            <li key={s.member_id} className="flex items-center gap-2">
              <span className="w-20 shrink-0 truncate font-medium">{firstName(s.full_name)}</span>
              <Tip
                value={`${fmtMiles(mi(s.meters))} mi`}
                detail={`${Math.round((100 * mi(s.meters)) / Math.max(miles, 0.01))}% of the family's miles`}
                align="left"
                className="flex h-6 flex-1 items-center"
              >
                <span className="grow-x block h-2 rounded-full bg-heart" style={{ width: `${Math.max((100 * s.meters) / top, s.meters > 0 ? 2 : 0)}%` }} />
              </Tip>
              <span className="w-16 shrink-0 text-right text-muted tabular-nums">{fmtMiles(mi(s.meters))} mi</span>
            </li>
          ))}
        </ul>
      )}
      {children}
    </Card>
  );
}

// A Strava route as a small line drawing: the route's points (lib/geo.ts unpacks them) scaled
// to fit a small box. No map behind it.
export function RouteSketch({ route, className = "h-12 w-16" }: { route: string; className?: string }) {
  const points = decodePolyline(route);
  if (points.length < 2) return null;
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  // A degree of longitude is narrower than a degree of latitude away from the equator.
  const kx = Math.cos((midLat * Math.PI) / 180);
  const w = (Math.max(...lngs) - Math.min(...lngs)) * kx || 1e-6;
  const h = Math.max(...lats) - Math.min(...lats) || 1e-6;
  const scale = Math.min(56 / w, 40 / h);
  const ox = (64 - w * scale) / 2;
  const oy = (48 - h * scale) / 2;
  const line = points
    .map(([la, ln]) => `${(ox + (ln - Math.min(...lngs)) * kx * scale).toFixed(1)},${(oy + (Math.max(...lats) - la) * scale).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 64 48" className={`shrink-0 ${className}`} aria-hidden>
      <polyline points={line} fill="none" stroke="var(--strava)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The Journey page's "today" line: what the family added today, and who added it, so everyone
// can see the journeys moving. Strava syncs when each person opens the app, so the line also
// says when Strava was last checked.
export function TodayLine({ today }: { today: FamilyToday }) {
  const ago = today.synced_minutes_ago;
  const checked =
    ago === null
      ? null
      : ago < 1
        ? "just now"
        : ago < 60
          ? `${ago} min ago`
          : ago < 60 * 24
            ? `${Math.floor(ago / 60)} hr ago`
            : `${Math.floor(ago / (60 * 24))} days ago`;
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-divider bg-surface px-4 py-3 text-sm">
      <p className="tabular-nums">
        <span className="font-semibold text-heart-ink">Today: </span>
        {today.meters > 0 ? (
          <>
            <span className="font-semibold text-foreground">+{fmtMiles(mi(today.meters))} miles</span>
            <span className="text-muted">
              {" "}
              ({today.people.map((p) => `${firstName(p.full_name)} ${fmtMiles(mi(p.meters))}`).join(", ")}), added to every
              journey.
            </span>
          </>
        ) : (
          <span className="text-muted">no miles yet. They show up here once Strava syncs.</span>
        )}
      </p>
      {checked && <p className="text-xs text-muted">Strava last checked {checked}.</p>}
    </div>
  );
}

// Today: the journey with the nearest finish date, as a slim strip. One bar for the whole way,
// with your miles drawn first so you can see your part of it. Links to the Journey page.
export function JourneyStrip({
  journey,
  shares,
  meId,
  milesPerDay,
  today,
}: {
  journey: Journey;
  shares: JourneyShare[];
  meId: string;
  milesPerDay: number;
  today: string;
}) {
  const total = mi(shares.reduce((a, s) => a + s.meters, 0));
  const mine = mi(shares.find((s) => s.member_id === meId)?.meters ?? 0);
  const of = (m: number) => `${Math.min(100, (100 * m) / journey.target_miles)}%`;
  const finish = finishLine(journey, total, milesPerDay, today);
  return (
    <Link
      href="/journey"
      className="rise group flex items-center gap-3 rounded-[24px] border border-divider bg-surface px-4 py-3 [animation-delay:50ms]"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-semibold">{journey.title}</span>
          <span className="shrink-0 text-sm text-muted tabular-nums">
            {fmtMiles(total)} of {journey.target_miles.toLocaleString("en-US")} mi
          </span>
        </span>
        <span
          className="relative mt-1.5 block h-2.5 w-full overflow-hidden rounded-full bg-accent-200"
          role="img"
          aria-label={`${Math.round((100 * total) / journey.target_miles)}% of the way. Your part: ${fmtMiles(mine)} miles.`}
        >
          <span className="grow-x absolute inset-y-0 left-0 rounded-full bg-heart/40" style={{ width: of(total) }} />
          <span className="grow-x absolute inset-y-0 left-0 rounded-full bg-heart" style={{ width: of(mine) }} />
        </span>
        <span className="mt-1 block text-sm text-pretty tabular-nums">
          <span className="font-medium text-heart-ink">You: {fmtMiles(mine)} mi.</span>{" "}
          {finish?.short && <span className={finish.tone === "behind" ? "text-muted" : TONE[finish.tone]}>{finish.short}</span>}
        </span>
        {journey.reward && (
          <span className="block text-sm text-pretty">
            <span className="text-muted">Reward: </span>
            <span className="font-medium">{journey.reward}</span>
          </span>
        )}
      </span>
      <ChevronIcon className="h-4 w-4 shrink-0 text-muted group-hover:text-foreground" />
    </Link>
  );
}
