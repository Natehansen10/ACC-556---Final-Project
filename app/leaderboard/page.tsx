import Link from "next/link";
import { awardPrize } from "@/app/actions";
import { setPrizePlan } from "@/app/prize-actions";
import { PrizeShelf } from "@/components/prize";
import { PrizePlanForm } from "@/components/prize-forms";
import { ActionButton } from "@/components/forms";
import { ChallengeStandings } from "@/components/challenges";
import { Podium } from "@/components/podium";
import { Race } from "@/components/race";
import {
  Card,
  CheckIcon,
  ChevronIcon,
  EmptyState,
  PageHeader,
  ProgressBar,
  SegmentedNav,
  buttonClass,
  summaryClass,
  titleClass,
} from "@/components/ui";
import { PRIZE_PCT, formatMonth, formatNames, formatShortMonth, pct } from "@/lib/format";
import { requireMember } from "@/lib/auth";
import { getChallengeStandings, getChallengesInMonth } from "@/lib/challenges";
import { getPrizePlan, getPrizeShelf } from "@/lib/prizes";
import {
  getGoalBreakdown,
  getLeaderboard,
  getMonths,
  getPrizeStatus,
} from "@/lib/queries";

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const me = await requireMember();
  const family = { id: me.family_id, name: me.family_name };
  const params = await searchParams;
  const months = await getMonths(family.id, me.month);

  if (months.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Leaderboard" />
        <EmptyState
          title="No goals yet"
          description="The leaderboard starts once someone in your family adds a goal."
          action={
            <Link href="/goals" className={buttonClass}>
              Add a goal
            </Link>
          }
        />
      </div>
    );
  }

  const month = months.includes(params.month ?? "") ? params.month! : months[0];
  const href = (m: string) => `/leaderboard?month=${m}`;

  const [rows, breakdown, prize, challenges, plan, shelf] = await Promise.all([
    getLeaderboard(family.id, month),
    getGoalBreakdown(family.id, month),
    getPrizeStatus(family.id, month, me.today),
    getChallengesInMonth(family.id, me.id, month),
    getPrizePlan(family.id, month),
    getPrizeShelf(family.id),
  ]);
  const standings = await Promise.all(challenges.map((c) => getChallengeStandings(c.id, family.id, me.today)));

  const ranked = rows.filter((r) => r.place !== null);
  const unranked = rows.filter((r) => r.place === null);
  const winners = rows.filter((r) => r.won).map((r) => r.full_name);

  // The month in progress: how far through it we are, for the pace mark.
  const inProgress = month === me.month;
  const [y, mo, d] = me.today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const pace = (100 * (d - 1)) / daysInMonth; // complete days only: today isn't over yet
  // Admins name the prize for the month in progress, and in its last 10 days, next month's too.
  const nextMonth = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10);
  const planMonths =
    me.role === "admin" && inProgress && !prize.awarded_at
      ? [
          { value: month, label: formatMonth(month).split(" ")[0] },
          ...(daysInMonth - d < 10 ? [{ value: nextMonth, label: formatMonth(nextMonth).split(" ")[0] }] : []),
        ]
      : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Leaderboard">
        Everyone&apos;s check-ins against their monthly target. Finish the month above {PRIZE_PCT}% and
        you win the prize.
      </PageHeader>

      {months.length > 1 && (
        <SegmentedNav
          label="Month"
          items={months.map((m) => ({
            href: href(m),
            label: formatShortMonth(m),
            active: m === month,
          }))}
        />
      )}

      <Card>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className={titleClass}>{formatMonth(month)}</h2>
            <p className="mt-1 text-sm text-muted text-pretty">
              {prize.awarded_at
                ? winners.length > 0
                  ? `Prize awarded ${prize.awarded_at} to ${formatNames(winners)}.`
                  : `Prize closed ${prize.awarded_at}. No one finished above ${PRIZE_PCT}%.`
                : prize.month_has_ended
                  ? "This month is over and the prize hasn't been awarded yet."
                  : inProgress
                    ? `In progress: day ${d} of ${daysInMonth}. The dark mark on each bar is where an on-track rate would be after yesterday.`
                    : "The prize is awarded after the month ends."}
            </p>
            {plan && (
              <p className="mt-2 text-sm text-pretty">
                <span className="text-muted">The prize: </span>
                <span className="font-semibold">{plan.title}</span>
                {plan.details && <span className="text-muted"> · {plan.details}</span>}
              </p>
            )}
            {planMonths.length > 0 && (
              <details className="mt-1">
                <summary className={summaryClass}>
                  <ChevronIcon />
                  {plan ? "Change the prize" : "Name the prize"}
                </summary>
                <PrizePlanForm
                  action={setPrizePlan}
                  months={planMonths}
                  defaults={{ title: plan?.title ?? "", details: plan?.details ?? "" }}
                />
              </details>
            )}
            <Link
              href={`/month/${month.slice(0, 7)}${prize.awarded_at ? "?reveal=1" : ""}`}
              className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900"
            >
              {prize.awarded_at ? "Play the reveal" : `Open the ${formatMonth(month).split(" ")[0]} page`}
              <ChevronIcon className="h-4 w-4" />
            </Link>
          </div>
          {!prize.awarded_at &&
            prize.month_has_ended &&
            ranked.length > 0 &&
            (me.role === "admin" ? (
              <ActionButton
                action={awardPrize.bind(null, month)}
                label={`Award ${formatShortMonth(month)} prize`}
                pendingLabel="Awarding…"
                confirm={`Award the ${formatMonth(month)} prize for ${family.name}?`}
                variant="primary"
                align="start"
              />
            ) : (
              <p className="text-sm text-muted">A family admin can award it.</p>
            ))}
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title="No one in this family yet"
            description="Nate adds family members."
          />
        ) : ranked.length === 0 ? (
          <EmptyState
            title={`No goals tracked in ${formatMonth(month)}`}
            description="Nobody had a target this month. Pick another month, or add a goal."
            action={
              <Link href="/goals" className={buttonClass}>
                Go to Goals
              </Link>
            }
          />
        ) : (
          <>
          {/* key: switching months sends the next three up onto a fresh podium. */}
          <div className="mb-6">
            <Podium key={month} rows={ranked} prizePct={PRIZE_PCT} inProgress={inProgress} />
          </div>
          {/* Phones: the podium already shows each place and rate, so the race is one tap away
              instead of another 1,000px of scrolling. Tablets and laptops show it open. */}
          <details className="sm:hidden">
            <summary className={summaryClass}>
              <ChevronIcon />
              The race to {PRIZE_PCT}%
            </summary>
            <div className="mt-2">
              <Race rows={ranked} breakdown={breakdown} prizePct={PRIZE_PCT} pace={inProgress ? pace : undefined} showTitle={false} />
            </div>
          </details>
          <div className="hidden sm:block">
            <Race rows={ranked} breakdown={breakdown} prizePct={PRIZE_PCT} pace={inProgress ? pace : undefined} />
          </div>
          </>
        )}

        {unranked.length > 0 && ranked.length > 0 && (
          <p className="mt-4 border-t border-divider pt-3 text-sm text-muted text-pretty">
            No goals this month: {unranked.map((r) => r.full_name).join(", ")}
          </p>
        )}
      </Card>

      {/* Family challenges that ran this month (sql/21): ranked by days completed. */}
      {challenges.length > 0 && (
        <Card>
          <div id="challenges" className="flex scroll-mt-24 flex-col gap-6">
            {challenges.map((c, i) => (
              <ChallengeStandings
                key={c.id}
                challenge={c}
                rows={standings[i].rows}
                daysSoFar={standings[i].days_so_far}
                daysTotal={standings[i].days_total}
                meId={me.id}
              />
            ))}
          </div>
        </Card>
      )}

      {/* Every prize the family has awarded, and who won it (sql/23 adds the names). */}
      {shelf.length > 0 && (
        <Card>
          <PrizeShelf prizes={shelf} />
        </Card>
      )}
    </div>
  );
}
