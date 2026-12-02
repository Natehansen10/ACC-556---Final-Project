import type { MonthProgress } from "@/components/charts";
import { MonthLines, StreakChains, WeekBubbles, WeekdayTowers, insight, type Ids } from "@/components/trend-charts";
import { PersonSelect } from "@/components/forms";
import { Card, ChevronIcon, EmptyState, PageHeader, SegmentedNav, summaryClass, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { PRIZE_PCT, formatShortMonth } from "@/lib/format";
import { getFamilyMembers } from "@/lib/queries";
import { REPORTS, findReport, runReport, type ChartKind, type Column } from "@/lib/reports";

// Short labels for the report switcher (four fit side by side on a phone).
const SHORT: Record<string, string> = {
  monthly: "Monthly",
  weekly: "Weekly",
  streaks: "Streaks",
  weekday: "Weekdays",
};

// How to read each picture, in one line.
const HINT: Record<string, string> = {
  monthly: "One line per person: their completion rate each month. Point at a name to follow their line, or at a dot for its numbers.",
  weekly: "One bubble per person per week. The bigger the bubble, the closer they got to their weekly goal. Olive means they met it.",
  streaks: "One chain per goal. Filled links are days in a row right now. Outlined links are the rest of their longest streak ever.",
  weekday: "All the family's check-ins, sorted by the day of the week they happened on.",
};

// Trends: pick a report and a person. Each report is one query (lib/reports.ts);
// the page shows the chart and the rows behind it.
export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string; member?: string }>;
}) {
  const me = await requireMember();
  const params = await searchParams;
  const members = await getFamilyMembers(me.family_id);

  const report = findReport(params.report);
  // Only accept a person from your own family; anything else means "everyone".
  const member = members.find((m) => m.id === params.member) ?? null;

  const { rows } = await runReport(report, me.family_id, member?.id ?? null, me.today);

  // The month in progress (for the Monthly report's pace mark). Plain date math on "today".
  const [y, mo, d] = me.today.split("-").map(Number);
  const progress: MonthProgress = {
    label: formatShortMonth(me.month),
    day: d - 1, // complete days so far (today isn't over yet)
    daysInMonth: new Date(Date.UTC(y, mo, 0)).getUTCDate(),
  };

  const ids: Ids = Object.fromEntries(members.map((m) => [m.full_name, m.id]));
  // Share of this month counted so far (today's check-ins count, so today does too), for the
  // Monthly projection. Before day 7 one check-in swings it too far, so it starts on day 7.
  const elapsed = d >= 7 ? d / progress.daysInMonth : 0;
  const headline = insight(report.chart, rows, progress.label, elapsed);

  const href = (r: string, m: string | null) => `/trends?report=${r}${m ? `&member=${m}` : ""}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Trends">
        Four ways to look at how the family is doing. Pick one, and point at anything for its numbers.
      </PageHeader>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem] md:items-end">
        <SegmentedNav
          label="Report"
          columns={4}
          items={REPORTS.map((r) => ({
            href: href(r.key, member?.id ?? null),
            label: SHORT[r.key] ?? r.title,
            active: r.key === report.key,
          }))}
        />
        <div>
          <PersonSelect
            report={report.key}
            value={member?.id ?? ""}
            options={[
              { value: "", label: "Everyone" },
              ...members.map((m) => ({
                value: m.id,
                label: m.id === me.id ? `${m.full_name} (you)` : m.full_name,
              })),
            ]}
          />
        </div>
      </div>

      <Card>
        <div className="mb-5">
          <h2 className={titleClass}>{report.title}</h2>
          {/* The headline: one sentence that says what the picture below shows. */}
          {headline ? (
            <p className="mt-2 max-w-[48ch] font-display text-xl leading-7 text-balance sm:text-2xl sm:leading-8 [&>b]:text-[var(--viz-month-3)]">
              {headline}
            </p>
          ) : (
            <p className="mt-1 max-w-[60ch] text-sm text-muted text-pretty">{report.question}</p>
          )}
          <p className="mt-2 max-w-[70ch] text-sm text-muted text-pretty">
            {HINT[report.key]}
            {report.chart === "monthBars" && rows.length > 0 && elapsed > 0 && ` ${progress.label} is still in progress, so its open dots show where each person is on track to finish.`}
          </p>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title="Nothing to show yet"
            description={
              member
                ? `${member.full_name} has no check-ins for this report yet. Pick "Everyone" to see the whole family.`
                : "This report fills in as the family checks in."
            }
          />
        ) : (
          <>
            <Chart kind={report.chart} rows={rows} ids={ids} currentMonth={progress.label} elapsed={elapsed} />

            <details className="mt-5 border-t border-divider pt-2">
              <summary className={summaryClass}>
                <ChevronIcon />
                Show the {rows.length} row{rows.length === 1 ? "" : "s"} as a table
              </summary>
              <p className="mt-1 text-xs text-muted sm:hidden">Scroll the table sideways to see every column.</p>
              <div className="-mx-4 mt-2 overflow-x-auto sm:mx-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-divider text-left text-xs text-muted">
                      {report.columns.map((c, i) => (
                        <th
                          key={c.key}
                          scope="col"
                          className={`py-2 pr-4 font-medium whitespace-nowrap ${c.format === "text" ? "" : "text-right"} ${
                            i === 0 ? "sticky left-0 bg-surface pl-4 sm:pl-0" : ""
                          }`}
                        >
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, i) => (
                      <tr key={i} className="border-b border-divider last:border-0">
                        {report.columns.map((c, j) => (
                          <td
                            key={c.key}
                            className={`py-2 pr-4 whitespace-nowrap ${c.format === "text" ? "" : "text-right tabular-nums"} ${
                              j === 0 ? "sticky left-0 bg-surface pl-4 sm:pl-0" : ""
                            }`}
                          >
                            <Cell value={row[c.key]} column={c} />
                          </td>
                        ))}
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
  );
}

// One picture per report; each draws from the same rows as the table.
function Chart({
  kind,
  rows,
  ids,
  currentMonth,
  elapsed,
}: {
  kind: ChartKind;
  rows: Record<string, unknown>[];
  ids: Ids;
  currentMonth: string;
  elapsed: number;
}) {
  switch (kind) {
    case "monthBars":
      return <MonthLines rows={rows} ids={ids} currentMonth={currentMonth} elapsed={elapsed} prizePct={PRIZE_PCT} />;
    case "weeklyMultiples":
      return <WeekBubbles rows={rows} ids={ids} />;
    case "streakMeters":
      return <StreakChains rows={rows} ids={ids} />;
    case "weekdayColumns":
      return <WeekdayTowers rows={rows} />;
  }
}

// Postgres returns counts and decimals as text; format them for reading.
function Cell({ value, column }: { value: unknown; column: Column }) {
  if (value === null || value === undefined) return <span className="text-muted">–</span>;
  if (column.format === "text") return <>{String(value)}</>;
  const n = Number(value);
  if (Number.isNaN(n)) return <>{String(value)}</>;
  if (column.format === "pct") return <>{n.toFixed(1)}%</>;
  if (column.format === "change") {
    // In words: "up 5.0" / "down 23.1" (percentage points, e.g. 70% -> 47% is down 23).
    // The table shows the raw rows, so no red/green here: the words carry the direction.
    if (n === 0) return <span className="text-muted">same</span>;
    return <>{`${n > 0 ? "up" : "down"} ${Math.abs(n).toFixed(1)}`}</>;
  }
  return <>{n.toLocaleString("en-US")}</>;
}
