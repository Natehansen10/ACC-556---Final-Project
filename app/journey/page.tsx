import { deleteJourney, setJourney } from "@/app/actions";
import { setJourneyFinish } from "@/app/prize-actions";
import { JourneyFinishForm } from "@/components/prize-forms";
import { ActionButton } from "@/components/forms";
import { JourneyPicker } from "@/components/journey-map";
import { Milestones } from "@/components/milestones";
import { JourneyCard, TodayLine } from "@/components/together";
import { Card, ChevronIcon, EmptyState, PageHeader, SegmentedNav, summaryClass, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { formatDate, lastDays } from "@/lib/format";
import { getFamilyDistance, getFamilyPace, getFamilyToday, getJourneys } from "@/lib/queries";
import { PAGE_STRAVA_MS, stravaConfigured, syncStrava } from "@/lib/strava";

// The time ranges for "How far we've come". days = how far back to count; null = everything.
const RANGES = [
  { key: "1m", label: "Month", title: "the last 30 days", days: 30 },
  { key: "3m", label: "3 months", title: "the last 3 months", days: 91 },
  { key: "6m", label: "6 months", title: "the last 6 months", days: 182 },
  { key: "all", label: "All time", title: "all time", days: null },
] as const;

// Journey: the places the family is travelling to together (each on its own map), and the
// family's Strava distance turned into six pictures. All of it is added up from Strava,
// so only people who connected Strava move the family along.
export default async function JourneyPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const me = await requireMember();
  // Pull your new Strava activities first (at most every 10 minutes, like Today), so your miles
  // from today are on the journeys when you look. Strava gets 4 seconds, then this visit skips it.
  // Awaited, so it never overlaps the page's own queries. A Strava outage must never break the page.
  await syncStrava(me, false, AbortSignal.timeout(PAGE_STRAVA_MS)).catch((err) => console.error("Strava sync skipped:", err));
  const chosen = (await searchParams).range;
  const range = RANGES.find((r) => r.key === chosen) ?? RANGES[3];
  // "the last 30 days" includes today, so it starts 29 days back.
  const since = range.days === null ? null : lastDays(me.today, range.days)[0];

  const [journeys, total, pace, today] = await Promise.all([
    getJourneys(me.family_id),
    getFamilyDistance(me.family_id, since),
    getFamilyPace(me.family_id, me.today),
    getFamilyToday(me.family_id, me.today),
  ]);
  const milesPerDay = pace.meters_per_day / 1609.344;
  const isAdmin = me.role === "admin";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Journey">
        Where the family is headed together, and how far everyone&apos;s miles have taken us. Added up from Strava.
      </PageHeader>

      {!stravaConfigured() ? (
        <EmptyState
          title="Strava isn't set up"
          description="This page fills in from Strava, and the app has no Strava keys yet."
        />
      ) : (
        <>
          <section aria-labelledby="headed" className="flex flex-col gap-4">
            <h2 id="headed" className={titleClass}>
              Where we&apos;re headed
            </h2>
            {journeys.length > 0 && <TodayLine today={today} />}
            {journeys.length === 0 && !isAdmin && (
              <EmptyState title="No journeys yet" description="A family admin can pick somewhere for the family to travel to together." />
            )}
            {/* Two maps across on a laptop. */}
            <div className="grid gap-4 lg:grid-cols-2">
            {journeys.map((j) => (
              <JourneyCard
                key={j.id}
                journey={j}
                shares={j.shares}
                startLabel={formatDate(j.start_date)}
                milesPerDay={milesPerDay}
                todayMeters={j.start_date <= me.today ? today.meters : 0}
                today={me.today}
              >
                {isAdmin && (
                  <div className="mt-3 flex flex-wrap items-start justify-between gap-x-3 border-t border-divider pt-2">
                    <details className="min-w-0 flex-1">
                      <summary className={summaryClass}>
                        <ChevronIcon />
                        {j.end_date || j.reward ? "Change the finish line" : "Add a finish date and reward"}
                      </summary>
                      <JourneyFinishForm
                        action={setJourneyFinish.bind(null, j.id)}
                        minDate={j.start_date}
                        defaults={{ end_date: j.end_date ?? "", reward: j.reward ?? "" }}
                      />
                    </details>
                    <ActionButton
                      action={deleteJourney.bind(null, j.id)}
                      label="Delete journey"
                      pendingLabel="Deleting…"
                      variant="quiet"
                      confirm={`Delete "${j.title}"? The family stops tracking it. No activities or check-ins are removed.`}
                    />
                  </div>
                )}
              </JourneyCard>
            ))}
            </div>
            {isAdmin && (
              <Card>
                <details open={journeys.length === 0}>
                  <summary className={`${summaryClass} !text-foreground`}>
                    <ChevronIcon />
                    <span className="font-semibold">{journeys.length === 0 ? "Pick a family journey" : "Add another journey"}</span>
                  </summary>
                  <p className="mt-1 mb-3 max-w-[60ch] text-sm text-muted text-pretty">
                    Pick where you&apos;re going. The map works out the miles, by road when there is one and
                    straight across the ocean when there isn&apos;t. You can track several journeys at once: every
                    mile counts toward all of them.
                  </p>
                  <JourneyPicker action={setJourney} today={me.today} />
                </details>
              </Card>
            )}
          </section>

          <section aria-labelledby="come" className="flex flex-col gap-4">
            <div>
              <h2 id="come" className={titleClass}>
                How far we&apos;ve come
              </h2>
              <p className="mt-1 text-sm text-muted text-pretty">
                Everyone&apos;s run, ride, walk, and hike miles, and every foot climbed, for {range.title}
                {range.days === null && total.first_day ? ` (since ${formatDate(total.first_day)})` : ""}.
                {milesPerDay > 0 &&
                  ` Point at a picture to see how long the next arrival takes at the family's pace: ${milesPerDay.toFixed(1)} miles a day (each person's average over their own Strava history, up to a year, added together).`}
              </p>
            </div>
            <SegmentedNav
              label="Time range"
              columns={RANGES.length}
              items={RANGES.map((r) => ({ href: `/journey?range=${r.key}`, label: r.label, active: r.key === range.key }))}
            />
            {total.activities === 0 ? (
              <EmptyState
                title="Nothing in this range yet"
                description="Once someone with Strava connected logs an activity, the pictures start moving."
              />
            ) : (
              // key: switching the range redraws the pictures, so each traveller sets off again.
              <Milestones
                key={range.key}
                meters={total.meters}
                climbMeters={total.climb_m}
                milesPerDay={milesPerDay}
                climbMetersPerDay={pace.climb_m_per_day}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
