import { deleteJourney, importMyStravaHistory, setJourney, syncEveryoneStrava } from "@/app/actions";
import { JourneyCard, TogetherCard } from "@/components/together";
import { VolumeColumns, niceTop, type VolumeColumn } from "@/components/charts";
import { ActionButton } from "@/components/forms";
import { JourneyPicker } from "@/components/journey-map";
import {
  Card,
  ChevronIcon,
  EmptyState,
  PageHeader,
  SegmentedNav,
  summaryClass,
  titleClass,
} from "@/components/ui";
import { requireMember } from "@/lib/auth";
import {
  formatDate,
  formatMonthDay,
  formatMonthOnly,
  formatWeekday,
  hoursMinutes,
  miles,
  yards,
} from "@/lib/format";
import { getJourney, getStravaHistoryStart, getVolume, type VolumeRow } from "@/lib/queries";
import { stravaConfigured } from "@/lib/strava";

// The time ranges. Each is drawn as "buckets" columns, and "step" is how long one column covers:
// a week of days, a month of days, 13 or 26 weeks, or 12 months. All count back from today.
// labelEvery = which columns get a date under them (every one, every 2nd, ...).
const RANGES = [
  { key: "7d", label: "Week", title: "Last 7 days", per: "day", step: "1 day", buckets: 7, labelEvery: 1 },
  {
    key: "1m",
    label: "Month",
    title: "Last 30 days",
    per: "day",
    step: "1 day",
    buckets: 30,
    labelEvery: 10,
  },
  {
    key: "3m",
    label: "3 mo",
    title: "Last 13 weeks",
    per: "week",
    step: "7 days",
    buckets: 13,
    labelEvery: 3,
  },
  {
    key: "6m",
    label: "6 mo",
    title: "Last 26 weeks",
    per: "week",
    step: "7 days",
    buckets: 26,
    labelEvery: 6,
  },
  {
    key: "1y",
    label: "Year",
    title: "Last 12 months",
    per: "month",
    step: "1 month",
    buckets: 12,
    labelEvery: 2,
  },
];

// "Sync everyone" talks to Strava once per connected person, so give it up to a minute.
export const maxDuration = 60;

const SPORTS = [
  { key: "Run", label: "Run", noun: ["run", "runs"] },
  { key: "Ride", label: "Ride", noun: ["ride", "rides"] },
  { key: "Swim", label: "Swim", noun: ["swim", "swims"] },
  { key: "Walk", label: "Walk and hike", noun: ["walk or hike", "walks and hikes"] },
  // Pickleball has no real distance, so it is measured in time on court.
  { key: "Pickleball", label: "Pickleball", noun: ["session", "sessions"] },
] as const;

// Volume: how far each person ran, rode, swam, and walked, added up from their Strava activities.
// Only people who connected Strava appear. The page shows totals only: never an activity's
// name, date, or single distance (those stay private to their owner, on Today).
export default async function VolumePage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const me = await requireMember();
  const params = await searchParams;
  const range = RANGES.find((r) => r.key === params.range) ?? RANGES[1];

  const [rows, myFirstDay, trip] = await Promise.all([
    getVolume(me.family_id, me.today, range.step, range.buckets),
    getStravaHistoryStart(me.id),
    getJourney(me.family_id),
  ]);

  // Fold the rows (one per person per sport per period) into one entry per person, me first.
  const people: { id: string; name: string; rows: VolumeRow[] }[] = [];
  for (const r of rows) {
    let p = people.find((x) => x.id === r.member_id);
    if (!p) {
      p = { id: r.member_id, name: r.full_name, rows: [] };
      people.push(p);
    }
    p.rows.push(r);
  }
  people.sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id));

  const connected = people.some((p) => p.id === me.id);
  // One scale per sport, shared by everyone: the family's biggest single period, rounded up.
  const topOf = (sport: string) =>
    niceTop(Math.max(0, ...rows.filter((r) => r.sport === sport).map((r) => amount(sport, r))));
  // Only periods with something in them go in the table.
  const tableRows = rows.filter((r) => r.activities > 0);
  // "Import my past year" is offered until we hold something from before this month.
  const hasHistory = myFirstDay !== null && myFirstDay < me.month;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Volume" />

      {!stravaConfigured() ? (
        <EmptyState
          title="Strava isn't set up"
          description="This page fills in from Strava, and the app has no Strava keys yet."
        />
      ) : (
        <>
          {/* The family's joint progress: the shared journey, then everyone's miles added up. */}
          {trip ? (
            <JourneyCard journey={trip.journey} shares={trip.shares} startLabel={formatDate(trip.journey.start_date)}>
              {me.role === "admin" && (
                <details className="mt-3 border-t border-divider pt-2">
                  <summary className={summaryClass}>
                    <ChevronIcon />
                    Change or delete this journey
                  </summary>
                  <div className="mt-2 flex flex-col gap-4">
                    <div>
                      <h3 className="mb-2 font-semibold">Start a new journey</h3>
                      <JourneyPicker action={setJourney} today={me.today} />
                    </div>
                    <div className="flex flex-col gap-2 border-t border-divider pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="max-w-[60ch] text-sm text-muted text-pretty">
                        Deleting stops tracking this journey and takes it off this page. Everyone&apos;s Strava
                        activities and check-ins stay. You can pick a new journey any time.
                      </p>
                      <ActionButton
                        action={deleteJourney}
                        label="Delete journey"
                        pendingLabel="Deleting…"
                        align="start"
                        confirm={`Delete "${trip.journey.title}"? The family stops tracking it. No activities or check-ins are removed.`}
                      />
                    </div>
                  </div>
                </details>
              )}
            </JourneyCard>
          ) : (
            me.role === "admin" &&
            people.length > 0 && (
              <Card>
                <h2 className={titleClass}>Pick a family journey</h2>
                <p className="mt-1 mb-3 max-w-[60ch] text-sm text-muted text-pretty">
                  Choose where you start and where you&apos;re going. The map works out the miles. Everyone&apos;s
                  run, ride, and walk miles from Strava then move the family along the road.
                </p>
                <JourneyPicker action={setJourney} today={me.today} />
              </Card>
            )
          )}
          <TogetherCard rows={rows} title={range.title} />

          {/* The range switcher sits under the family cards and right above the charts it drives. */}
          <p className="text-sm text-muted text-pretty">
            Run, ride, swim, and walk distance, plus pickleball time, added up from Strava. Only people who
            connected Strava appear.
          </p>
          <SegmentedNav
            label="Time range"
            columns={RANGES.length}
            items={RANGES.map((r) => ({
              href: `/volume?range=${r.key}`,
              label: r.label,
              active: r.key === range.key,
            }))}
          />

          {connected ? (
            !hasHistory && (
              <Card>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-semibold">Add your past year</h2>
                    <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
                      So far the app only has your Strava activities from this month. Import the past year to
                      fill in the longer ranges. It doesn&apos;t change any check-ins.
                    </p>
                  </div>
                  <ActionButton
                    action={importMyStravaHistory}
                    label="Import my past year"
                    pendingLabel="Importing…"
                    variant="primary"
                    align="start"
                  />
                </div>
              </Card>
            )
          ) : (
            <Card>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-semibold">Add your volume</h2>
                  <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
                    Connect Strava and your run, ride, swim, and walk totals show here for the family. Your
                    activities themselves stay private to you.
                  </p>
                </div>
                {/* A plain link, not a form: the route redirects to strava.com. */}
                <a
                  href="/strava/connect"
                  className="press inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-strava px-4 text-sm font-semibold text-white hover:bg-strava-ink"
                >
                  Connect with Strava
                </a>
              </div>
            </Card>
          )}

          {/* On a laptop the chart card is wider than the page column: it grows to nearly the full
              window (32px of margin each side, at most 96rem) and stays centered. left-1/2 plus
              -translate-x-1/2 is the usual way to center something wider than its parent. */}
          <div className="lg:relative lg:left-1/2 lg:w-[min(100vw-4rem,96rem)] lg:-translate-x-1/2">
            <Card>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className={titleClass}>{range.title}</h2>
                  <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
                    Amount per {range.per}. Each sport uses one scale for everyone, so the columns can be
                    compared between people. Point at a column for its numbers.
                    {connected && myFirstDay && ` Your Strava history here starts ${formatDate(myFirstDay)}.`}
                  </p>
                </div>
                {/* Family admin only: pull this month and the past year for everyone who connected. */}
                {me.role === "admin" && people.length > 0 && (
                  <div className="shrink-0 sm:max-w-xs">
                    <ActionButton
                      action={syncEveryoneStrava}
                      label="Sync everyone"
                      pendingLabel="Syncing everyone…"
                      showSuccess
                      align="start"
                    />
                  </div>
                )}
              </div>

              {people.length === 0 ? (
                <EmptyState
                  title="No one has connected Strava yet"
                  description="Once someone connects Strava, their run, ride, swim, and walk distance shows here."
                />
              ) : (
                <>
                  <ul className="flex flex-col divide-y divide-divider">
                    {people.map((p) => {
                      // Only the sports this person did in this range get a chart.
                      const sports = SPORTS.filter((s) =>
                        p.rows.some((r) => r.sport === s.key && r.activities > 0),
                      );
                      return (
                        <li key={p.id} className="py-3 first:pt-0 last:pb-0">
                          {/* Tap the name to fold a person away, tap again to bring them back.
                          <details> is the browser's own show/hide: no JavaScript needed. */}
                          <details open>
                            <summary className={`${summaryClass} !text-base !font-semibold !text-foreground`}>
                              <ChevronIcon />
                              <h3 className="break-words">
                                {p.name}
                                {p.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                              </h3>
                            </summary>
                            {sports.length === 0 && (
                              <p className="pb-2 text-sm text-muted">Nothing on Strava in this range.</p>
                            )}
                            <div className="mt-1 mb-2 grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-10 xl:grid-cols-5 xl:gap-x-8">
                              {sports.map((s) => {
                                const mine = p.rows.filter((r) => r.sport === s.key);
                                const meters = mine.reduce((sum, r) => sum + r.meters, 0);
                                const seconds = mine.reduce((sum, r) => sum + r.seconds, 0);
                                const n = mine.reduce((sum, r) => sum + r.activities, 0);
                                const top = topOf(s.key);
                                const columns: VolumeColumn[] = mine.map((r) => ({
                                  key: String(r.bucket_no),
                                  tick: tick(range, r),
                                  period: period(r),
                                  value: amount(s.key, r),
                                  valueLabel: amountLabel(s.key, r.meters, r.seconds),
                                  detail:
                                    r.activities === 0
                                      ? `no ${s.noun[1]}`
                                      : `${r.activities} ${s.noun[r.activities === 1 ? 0 : 1]}${
                                          s.key === "Pickleball" ? "" : `, ${hoursMinutes(r.seconds)}`
                                        }`,
                                }));
                                return (
                                  <section key={s.key} aria-label={`${p.name}, ${s.label}`}>
                                    <h4 className="text-sm font-medium text-muted">{s.label}</h4>
                                    <p className="text-2xl font-semibold tabular-nums">
                                      {amountLabel(s.key, meters, seconds)}
                                    </p>
                                    <p className="mb-3 text-sm text-muted tabular-nums">
                                      {n} {s.noun[n === 1 ? 0 : 1]}
                                      {n > 0 && s.key !== "Pickleball" && ` · ${hoursMinutes(seconds)}`}
                                    </p>
                                    <VolumeColumns
                                      columns={columns}
                                      top={top}
                                      labelEvery={range.labelEvery}
                                      topLabel={`${top.toLocaleString("en-US")} ${unit(s.key)}`}
                                    />
                                  </section>
                                );
                              })}
                            </div>
                          </details>
                        </li>
                      );
                    })}
                  </ul>

                  <details className="mt-5 border-t border-divider pt-2">
                    <summary className={summaryClass}>
                      <ChevronIcon />
                      Show the {tableRows.length} row{tableRows.length === 1 ? "" : "s"} as a table
                    </summary>
                    <div className="-mx-4 mt-2 overflow-x-auto sm:mx-0">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-divider text-left text-xs text-muted">
                            <th
                              scope="col"
                              className="sticky left-0 bg-surface py-2 pr-4 pl-4 font-medium sm:pl-0"
                            >
                              Person
                            </th>
                            <th scope="col" className="py-2 pr-4 font-medium">
                              Sport
                            </th>
                            <th scope="col" className="py-2 pr-4 font-medium">
                              Period
                            </th>
                            <th scope="col" className="py-2 pr-4 text-right font-medium">
                              Activities
                            </th>
                            <th scope="col" className="py-2 pr-4 text-right font-medium">
                              Distance
                            </th>
                            <th scope="col" className="py-2 pr-4 text-right font-medium">
                              Moving time
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {tableRows.map((r) => (
                            <tr
                              key={`${r.member_id}-${r.sport}-${r.bucket_no}`}
                              className="border-b border-divider last:border-0"
                            >
                              <td className="sticky left-0 bg-surface py-2 pr-4 pl-4 whitespace-nowrap sm:pl-0">
                                {r.full_name}
                              </td>
                              <td className="py-2 pr-4">{r.sport}</td>
                              <td className="py-2 pr-4 whitespace-nowrap">{period(r)}</td>
                              <td className="py-2 pr-4 text-right tabular-nums">{r.activities}</td>
                              <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                                {r.sport === "Pickleball" ? "–" : amountLabel(r.sport, r.meters, r.seconds)}
                              </td>
                              <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                                {hoursMinutes(r.seconds)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// What each sport is measured in: runs, rides, and walks in miles, swims in yards,
// pickleball in hours (it has no real distance).
function unit(sport: string) {
  return sport === "Swim" ? "yd" : sport === "Pickleball" ? "h" : "mi";
}
// The amount as text: "12.4 mi", "2,500 yd", "1h 30m".
function amountLabel(sport: string, meters: number, seconds: number) {
  if (sport === "Pickleball") return hoursMinutes(seconds);
  return sport === "Swim" ? yards(meters) : miles(meters);
}
// The same, as a plain number for the chart's scale.
function amount(sport: string, r: { meters: number; seconds: number }) {
  if (sport === "Pickleball") return r.seconds / 3600;
  return sport === "Swim" ? r.meters / 0.9144 : r.meters / 1609.344;
}
// The label under a column: the weekday, the day a week ends, or the month.
function tick(range: { per: string; buckets: number }, r: VolumeRow) {
  if (range.per === "month") return formatMonthOnly(r.last_day);
  return range.per === "day" && range.buckets === 7 ? formatWeekday(r.last_day) : formatMonthDay(r.last_day);
}
// "Nov 9" for one day, "Nov 3 to Nov 9" for a longer period.
function period(r: VolumeRow) {
  return r.first_day === r.last_day
    ? formatMonthDay(r.last_day)
    : `${formatMonthDay(r.first_day)} to ${formatMonthDay(r.last_day)}`;
}
