import Link from "next/link";
import { Card, EmptyState, SegmentedNav, buttonClass, titleClass } from "@/components/ui";
import type { DeepDive, DeepDiveRecord, SportSummary } from "@/lib/deep-dive";
import { formatDate, hoursMinutes } from "@/lib/format";

// The Strava deep dive on a person's page: speed by sport, records, and favorite routes.
// Server-rendered; the range filter is plain links (?range=), so every view is a shareable URL.

export const DEEP_DIVE_RANGES = [
  { key: "all", label: "All time" },
  { key: "year", label: "This year" },
  { key: "90d", label: "90 days" },
] as const;
export type DeepDiveRange = (typeof DEEP_DIVE_RANGES)[number]["key"];

// The first day a range covers, in the viewer's timezone (NULL = all time).
export function rangeStart(range: DeepDiveRange, today: string): string | null {
  if (range === "year") return `${today.slice(0, 4)}-01-01`;
  if (range === "90d") return new Date(Date.parse(`${today}T00:00:00Z`) - 89 * 86_400_000).toISOString().slice(0, 10);
  return null;
}

const DISTANCE_SPORTS = new Set(["Run", "Ride", "Walk", "Swim"]);
const PACE_SPORTS = new Set(["Run", "Walk"]); // runners and walkers think in minutes per mile

// "WeightTraining" -> "Weight training", "Walk" -> "Walk and hike".
export function sportLabel(sport: string): string {
  if (sport === "Walk") return "Walk and hike";
  const spaced = sport.replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.charAt(0) + spaced.slice(1).toLowerCase();
}

function noun(sport: string): string {
  const n: Record<string, string> = { Run: "run", Ride: "ride", Walk: "walk", Swim: "swim" };
  return n[sport] ?? `${sportLabel(sport).toLowerCase()} session`;
}

const mi = (m: number) => `${m.toLocaleString("en-US", { maximumFractionDigits: m < 100 ? 1 : 0 })} mi`;
const mph = (v: number) => `${v.toFixed(1)} mph`;
const ft = (v: number) => `${Math.round(v).toLocaleString("en-US")} ft`;
// 493.7 seconds per mile -> "8:14 /mi"
function pace(s: number): string {
  const total = Math.round(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} /mi`;
}

export function StravaDeepDive({
  personId,
  first,
  isMe,
  connected,
  range,
  data,
}: {
  personId: string;
  first: string;
  isMe: boolean;
  connected: boolean;
  range: DeepDiveRange;
  data: DeepDive;
}) {
  const header = (
    <div className="mb-4 flex flex-col gap-3">
      <div>
        <h2 className={titleClass}>Strava deep dive</h2>
        {connected && (
          <p className="mt-1 text-sm text-muted text-pretty">
            Speed, records, and favorite routes from {isMe ? "your" : `${first}'s`} Strava.
            {!isMe && " Activity names stay private to them."}
          </p>
        )}
      </div>
      {connected && data && (
        <SegmentedNav
          label="Deep dive time range"
          columns={DEEP_DIVE_RANGES.length}
          items={DEEP_DIVE_RANGES.map((r) => ({
            href: `/people/${personId}?range=${r.key}#strava`,
            label: r.label,
            active: r.key === range,
          }))}
        />
      )}
    </div>
  );

  let body;
  if (!connected) {
    body = (
      <EmptyState
        title={isMe ? "Connect Strava to see your deep dive" : `${first} hasn't connected Strava`}
        description={
          isMe
            ? "Your speed by sport, fastest and longest efforts, hardest workout, and favorite routes show up here."
            : "Once they connect, their speed by sport, records, and favorite routes show up here."
        }
        action={
          isMe ? (
            <Link href="/strava/connect" prefetch={false} className={buttonClass}>
              Connect Strava
            </Link>
          ) : undefined
        }
      />
    );
  } else if (!data) {
    body = <EmptyState title="The deep dive isn't set up yet" description="Run sql/16_strava_deep_dive.sql in Supabase." />;
  } else if (data.sports.length === 0) {
    body = (
      <EmptyState
        title="No Strava activities in this range"
        description={range === "all" ? "Activities show up after the next sync." : "Try All time."}
      />
    );
  } else {
    body = <DeepDiveBody data={data} />;
  }

  return (
    <div id="strava" className="scroll-mt-6">
      <Card className="rise [animation-delay:280ms]">
        {header}
        {body}
      </Card>
    </div>
  );
}

function DeepDiveBody({ data }: { data: NonNullable<DeepDive> }) {
  const { sports, records, routes } = data;
  const total = {
    activities: sports.reduce((a, s) => a + s.activities, 0),
    seconds: sports.reduce((a, s) => a + s.seconds, 0),
    miles: sports.reduce((a, s) => a + s.miles, 0),
    climb: sports.reduce((a, s) => a + s.climb_ft, 0),
  };
  const headline = [
    { label: "Activities", value: total.activities.toLocaleString("en-US") },
    { label: "Time moving", value: hoursMinutes(total.seconds) },
    { label: "Distance", value: mi(total.miles) },
    { label: "Climbed", value: ft(total.climb) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {headline.map((h) => (
          <div key={h.label} className="rounded-[16px] bg-track/60 px-3 py-2.5">
            <dd className="font-display text-xl tabular-nums">{h.value}</dd>
            <dt className="text-sm text-muted">{h.label}</dt>
          </div>
        ))}
      </dl>

      <section>
        <h3 className="mb-2 text-sm font-semibold">By sport</h3>
        <ul className="flex flex-col divide-y divide-divider">
          {sports.map((s) => (
            <SportRow key={s.sport} s={s} />
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold">Records</h3>
        <RecordList records={records} />
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold">Favorite routes</h3>
        {routes.length === 0 ? (
          <p className="text-sm text-muted text-pretty">
            Routes show up after the same route is done twice (same start and about the same distance).
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-divider">
            {routes.map((r, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-medium break-words">{r.name ?? `${mi(r.miles)} ${noun(r.sport)}`}</p>
                  <p className="text-xs text-muted tabular-nums">
                    {sportLabel(r.sport)} · {mi(r.miles)} · last {formatDate(r.last_date)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold tabular-nums">{r.times} times</p>
                  {r.best_mph !== null && (
                    <p className="text-xs text-muted tabular-nums">
                      best {PACE_SPORTS.has(r.sport) && r.best_pace_s ? pace(r.best_pace_s) : mph(r.best_mph)}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function SportRow({ s }: { s: SportSummary }) {
  const hasDistance = DISTANCE_SPORTS.has(s.sport) && s.avg_mph !== null;
  return (
    <li className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="font-medium">{sportLabel(s.sport)}</p>
        <p className="text-xs text-muted tabular-nums">
          {s.activities} {s.activities === 1 ? "activity" : "activities"} · {hoursMinutes(s.seconds)}
          {s.miles > 0 && ` · ${mi(s.miles)}`}
          {s.climb_ft >= 1 && ` · ${ft(s.climb_ft)} up`}
        </p>
      </div>
      <div className="text-right">
        {hasDistance ? (
          <>
            <p className="font-semibold tabular-nums">{mph(s.avg_mph!)}</p>
            <p className="text-xs text-muted tabular-nums">
              {PACE_SPORTS.has(s.sport) ? `avg ${pace(3600 / s.avg_mph!)}` : "average"}
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold tabular-nums">{hoursMinutes(Math.round(s.seconds / s.activities))}</p>
            <p className="text-xs text-muted">average session</p>
          </>
        )}
      </div>
    </li>
  );
}

// One line per record. Fastest and longest come per sport; climb and hardest are overall.
function RecordList({ records }: { records: DeepDiveRecord[] }) {
  const when = (r: DeepDiveRecord) => (r.name ? `${r.name}, ${formatDate(r.activity_date)}` : formatDate(r.activity_date));
  const sortSports = (a: DeepDiveRecord, b: DeepDiveRecord) => b.seconds - a.seconds;

  const rows: { label: string; value: string; detail: string }[] = [];
  const hardest = records.find((r) => r.kind === "hardest");
  if (hardest) {
    rows.push({
      label: "Hardest workout",
      value: hardest.suffer_score !== null ? `Relative Effort ${hardest.suffer_score}` : `${hardest.heartrate} bpm avg`,
      detail: `${sportLabel(hardest.sport)}, ${hoursMinutes(hardest.seconds)} · ${when(hardest)}`,
    });
  }
  for (const r of records.filter((x) => x.kind === "fastest").sort(sortSports)) {
    rows.push({
      label: `Fastest ${noun(r.sport)}`,
      value: PACE_SPORTS.has(r.sport) && r.pace_s ? pace(r.pace_s) : mph(r.mph ?? 0),
      detail: `${mi(r.miles)}${PACE_SPORTS.has(r.sport) && r.mph ? ` at ${mph(r.mph)}` : ""} · ${when(r)}`,
    });
  }
  for (const r of records.filter((x) => x.kind === "longest").sort(sortSports)) {
    rows.push({
      label: `Longest ${noun(r.sport)}`,
      value: hoursMinutes(r.seconds),
      detail: `${r.miles > 0 ? `${mi(r.miles)} · ` : ""}${when(r)}`,
    });
  }
  const climb = records.find((r) => r.kind === "climb");
  if (climb && climb.climb_ft !== null) {
    rows.push({
      label: "Biggest climb",
      value: ft(climb.climb_ft),
      detail: `${sportLabel(climb.sport)}, ${mi(climb.miles)} · ${when(climb)}`,
    });
  }

  return (
    <dl className="flex flex-col divide-y divide-divider">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
          <dt className="max-w-[50%] shrink-0 text-sm text-muted">{r.label}</dt>
          <dd className="min-w-0 text-right">
            <span className="font-semibold tabular-nums">{r.value}</span>
            <span className="block text-xs text-muted break-words">{r.detail}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
