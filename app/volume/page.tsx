import { importMyStravaHistory } from "@/app/actions";
import { ActionButton } from "@/components/forms";
import { Card, ChevronIcon, EmptyState, PageHeader, SegmentedNav, summaryClass, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { formatDate, hoursMinutes, miles, yards } from "@/lib/format";
import {
  getFamilyMembers,
  getStravaHistoryStart,
  getVolume,
  type VolumeRow,
} from "@/lib/queries";
import { stravaConfigured } from "@/lib/strava";

// The time ranges, newest first. days = how many days back from today (today included).
const RANGES = [
  { key: "7d", label: "Week", title: "Last 7 days", days: 7 },
  { key: "1m", label: "Month", title: "Last 30 days", days: 30 },
  { key: "3m", label: "3 mo", title: "Last 3 months", days: 91 },
  { key: "6m", label: "6 mo", title: "Last 6 months", days: 182 },
  { key: "1y", label: "Year", title: "Last 12 months", days: 365 },
];

const SPORTS = [
  { key: "Run", label: "Run", noun: ["run", "runs"] },
  { key: "Ride", label: "Ride", noun: ["ride", "rides"] },
  { key: "Swim", label: "Swim", noun: ["swim", "swims"] },
] as const;

// Volume: how far each person ran, rode, and swam, added up from their Strava activities.
// Only people who connected Strava appear. The page shows totals only: never an activity's
// name, date, or single distance (those stay private to their owner, on Today).
export default async function VolumePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const me = await requireMember();
  const params = await searchParams;
  const range = RANGES.find((r) => r.key === params.range) ?? RANGES[1];

  const [members, rows, myFirstDay] = await Promise.all([
    getFamilyMembers(me.family_id),
    getVolume(me.family_id, me.today, range.days),
    getStravaHistoryStart(me.id),
  ]);

  // Fold the rows (one per person per sport) into one entry per person, me first.
  const people: { id: string; name: string; sports: VolumeRow[] }[] = [];
  for (const r of rows) {
    let p = people.find((x) => x.id === r.member_id);
    if (!p) {
      p = { id: r.member_id, name: r.full_name, sports: [] };
      people.push(p);
    }
    p.sports.push(r);
  }
  people.sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id));

  const connected = people.some((p) => p.id === me.id);
  const notConnected = members.filter((m) => !people.some((p) => p.id === m.id));
  // Each sport's bars are drawn against the biggest total in the family for that sport.
  const maxOf = (sport: string) => Math.max(0, ...rows.filter((r) => r.sport === sport).map((r) => r.meters));
  // "Import my past year" is offered until we hold something from before this month.
  const hasHistory = myFirstDay !== null && myFirstDay < me.month;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Volume">
        Run, ride, and swim distance, added up from Strava. Only people who connected Strava appear.
      </PageHeader>

      <SegmentedNav
        label="Time range"
        columns={RANGES.length}
        items={RANGES.map((r) => ({
          href: `/volume?range=${r.key}`,
          label: r.label,
          active: r.key === range.key,
        }))}
      />

      {!stravaConfigured() ? (
        <EmptyState
          title="Strava isn't set up"
          description="This page fills in from Strava, and the app has no Strava keys yet."
        />
      ) : (
        <>
          {connected ? (
            !hasHistory && (
              <Card>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-semibold">Add your past year</h2>
                    <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
                      So far the app only has your Strava activities from this month. Import the past
                      year to fill in the longer ranges. It doesn&apos;t change any check-ins.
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
                    Connect Strava and your run, ride, and swim totals show here for the family.
                    Your activities themselves stay private to you.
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

          <Card>
            <div className="mb-4">
              <h2 className={titleClass}>{range.title}</h2>
              <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">
                Each bar is measured against the biggest total in the family for that sport.
                {connected && myFirstDay && ` Your Strava history here starts ${formatDate(myFirstDay)}.`}
              </p>
            </div>

            {people.length === 0 ? (
              <EmptyState
                title="No one has connected Strava yet"
                description="Once someone connects Strava, their run, ride, and swim totals show here."
              />
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-divider">
                  {people.map((p) => (
                    <li key={p.id} className="py-4 first:pt-0 last:pb-0">
                      <h3 className="font-semibold break-words">
                        {p.name}
                        {p.id === me.id && <span className="font-normal text-muted"> (you)</span>}
                      </h3>
                      <dl className="mt-2 flex flex-col gap-3">
                        {SPORTS.map((s) => {
                          const r = p.sports.find((x) => x.sport === s.key);
                          const meters = r?.meters ?? 0;
                          const n = r?.activities ?? 0;
                          const max = maxOf(s.key);
                          return (
                            <div key={s.key}>
                              <div className="flex items-baseline justify-between gap-3">
                                <dt className="text-sm font-medium">{s.label}</dt>
                                <dd className="text-sm tabular-nums">
                                  <span className="font-semibold">{distance(s.key, meters)}</span>
                                  <span className="text-muted">
                                    {" "}
                                    · {n} {s.noun[n === 1 ? 0 : 1]}
                                    {n > 0 && ` · ${hoursMinutes(r?.seconds ?? 0)}`}
                                  </span>
                                </dd>
                              </div>
                              {/* Decoration only: the number beside the label says the same thing. */}
                              <div
                                aria-hidden
                                className="mt-1.5 h-2.5 overflow-hidden rounded-full"
                                style={{ background: "var(--viz-track)" }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${max > 0 ? (100 * meters) / max : 0}%`,
                                    background: "var(--viz-1)",
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </dl>
                    </li>
                  ))}
                </ul>

                <details className="mt-5 border-t border-divider pt-2">
                  <summary className={summaryClass}>
                    <ChevronIcon />
                    Show the {rows.length} rows as a table
                  </summary>
                  <div className="-mx-4 mt-2 overflow-x-auto sm:mx-0">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-divider text-left text-xs text-muted">
                          <th scope="col" className="sticky left-0 bg-surface py-2 pr-4 pl-4 font-medium sm:pl-0">
                            Person
                          </th>
                          <th scope="col" className="py-2 pr-4 font-medium">Sport</th>
                          <th scope="col" className="py-2 pr-4 text-right font-medium">Activities</th>
                          <th scope="col" className="py-2 pr-4 text-right font-medium">Distance</th>
                          <th scope="col" className="py-2 pr-4 text-right font-medium">Moving time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={`${r.member_id}-${r.sport}`} className="border-b border-divider last:border-0">
                            <td className="sticky left-0 bg-surface py-2 pr-4 pl-4 whitespace-nowrap sm:pl-0">
                              {r.full_name}
                            </td>
                            <td className="py-2 pr-4">{r.sport}</td>
                            <td className="py-2 pr-4 text-right tabular-nums">{r.activities}</td>
                            <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                              {distance(r.sport, r.meters)}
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

            {notConnected.length > 0 && people.length > 0 && (
              <p className="mt-4 border-t border-divider pt-3 text-sm text-muted text-pretty">
                Not on Strava here yet: {notConnected.map((m) => m.full_name).join(", ")}
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

// Runs and rides in miles; swims in yards.
function distance(sport: string, meters: number) {
  return sport === "Swim" ? yards(meters) : miles(meters);
}
