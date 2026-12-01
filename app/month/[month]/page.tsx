import Link from "next/link";
import { notFound } from "next/navigation";
import { awardPrize } from "@/app/actions";
import { Tip } from "@/components/charts";
import { ActionButton } from "@/components/forms";
import { PrizeReveal } from "@/components/reveal";
import { Card, ChevronIcon, titleClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { PRIZE_PCT, formatDay, formatMonth, formatMonthDay, formatNames, formatShortMonth, lastDays, pct } from "@/lib/format";
import { getMonthAwards, getMonthDays, getMonthNotes, getMonthTotals } from "@/lib/month";
import { getLeaderboard, getMonths, getPrizeStatus } from "@/lib/queries";

// The monthly page: one month of the family on one spread. The numbers, who won, everyone's
// days, the month's awards, and the notes people wrote. Open it from the Leaderboard.
// The URL is /month/2026-11.
export default async function MonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ month: string }>;
  searchParams: Promise<{ reveal?: string }>;
}) {
  const me = await requireMember();
  const raw = (await params).month;
  if (!/^\d{4}-\d{2}(-01)?$/.test(raw)) notFound();
  const month = `${raw.slice(0, 7)}-01`;
  const months = await getMonths(me.family_id, me.month); // newest first
  if (!months.includes(month)) notFound();

  const [y, mo] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const inProgress = month === me.month;
  const through = inProgress ? me.today : lastDay;

  const [board, prize, totals, days, awards, notes] = await Promise.all([
    getLeaderboard(me.family_id, month),
    getPrizeStatus(me.family_id, month, me.today),
    getMonthTotals(me.family_id, month, through),
    getMonthDays(me.family_id, month, through),
    getMonthAwards(me.family_id, month, through),
    getMonthNotes(me.family_id, month, through),
  ]);

  const ranked = board.filter((r) => r.place !== null && r.pct !== null);
  const winners = ranked.filter((r) => r.won);
  const above = ranked.filter((r) => (r.pct ?? 0) > PRIZE_PCT);
  const familyPct = totals.target > 0 ? (100 * totals.checkins) / totals.target : null;
  const i = months.indexOf(month);
  const newer = months[i - 1];
  const older = months[i + 1];
  const allDays = lastDays(lastDay, Number(lastDay.slice(8)));
  const award = (kind: string) => awards.find((a) => a.kind === kind);
  const wholeDays = new Set(totals.whole_day_list);

  const hero = [
    { label: inProgress ? "of the month's target so far" : "of the family's target", value: familyPct === null ? "–" : `${Math.round(familyPct)}%` },
    { label: "check-ins", value: totals.checkins.toLocaleString("en-US") },
    ...(totals.whole_days > 0
      ? [{ label: `whole family day${totals.whole_days === 1 ? "" : "s"}`, value: String(totals.whole_days) }]
      : []),
    { label: "cheers", value: totals.cheers.toLocaleString("en-US") },
    ...(totals.meters > 0
      ? [{ label: "miles together", value: Math.round(totals.meters / 1609.344).toLocaleString("en-US") }]
      : []),
  ];

  const awardCards = [
    award("streak") && {
      title: "Longest streak",
      name: award("streak")!.first_name,
      detail: `${award("streak")!.amount} days in a row`,
    },
    award("cheered") && {
      title: "Most cheered",
      name: award("cheered")!.first_name,
      detail: `${award("cheered")!.amount} cheers received`,
    },
    award("fan") && {
      title: "Biggest fan",
      name: award("fan")!.first_name,
      detail: `${award("fan")!.amount} cheers given`,
    },
    award("miles") && {
      title: "Most miles",
      name: award("miles")!.first_name,
      detail: `${Math.round(award("miles")!.amount).toLocaleString("en-US")} miles on Strava`,
    },
    totals.busiest_day && {
      title: "Busiest day",
      name: formatMonthDay(totals.busiest_day),
      detail: `${totals.busiest_checkins} check-ins`,
    },
  ].filter(Boolean) as { title: string; name: string; detail: string }[];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href={`/leaderboard?month=${month}`} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900">
          <ChevronIcon className="h-4 w-4 rotate-180" />
          Leaderboard
        </Link>
        <p className="mt-1 text-sm text-muted">{me.family_name} · the monthly page</p>
        <h1 className="mt-1 font-display text-[2.75rem] leading-none text-balance sm:text-[4rem]">{formatMonth(month)}</h1>
        <p className="mt-3 max-w-[60ch] text-sm text-muted text-pretty">
          {prize.awarded_at
            ? winners.length > 0
              ? `Prize awarded ${prize.awarded_at} to ${formatNames(winners.map((w) => w.full_name))}.`
              : `Closed ${prize.awarded_at}. No one finished above ${PRIZE_PCT}%.`
            : inProgress
              ? `Still being written: ${formatDay(me.today)} is day ${Number(me.today.slice(8))} of ${allDays.length}.`
              : "The month is over. The prize hasn't been awarded yet."}
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          {!inProgress && ranked.length > 0 && (
            <PrizeReveal
              monthLabel={formatMonth(month)}
              familyName={me.family_name}
              prizePct={PRIZE_PCT}
              awarded={prize.awarded_at !== null}
              autoPlay={(await searchParams).reveal === "1"}
              rows={ranked.map((r) => ({ name: r.full_name, pct: r.pct ?? 0, place: r.place ?? 0, won: r.won }))}
            />
          )}
          {!prize.awarded_at && prize.month_has_ended && ranked.length > 0 && me.role === "admin" && (
            <ActionButton
              action={awardPrize.bind(null, month)}
              label={`Award ${formatShortMonth(month)} prize`}
              pendingLabel="Awarding…"
              confirm={`Award the ${formatMonth(month)} prize for ${me.family_name}?`}
              variant="secondary"
              showSuccess
              align="start"
            />
          )}
        </div>
      </div>

      <dl className="rise grid grid-cols-2 gap-x-4 gap-y-5 border-y border-divider py-5 sm:flex sm:flex-wrap sm:gap-x-10">
        {hero.map((h) => (
          <div key={h.label}>
            <dd className="font-display text-[2.25rem] leading-none tabular-nums sm:text-[2.75rem]">{h.value}</dd>
            <dt className="mt-1.5 text-sm text-muted">{h.label}</dt>
          </div>
        ))}
      </dl>

      {(winners.length > 0 || (inProgress && above.length > 0)) && (
        <section className="rise rounded-[28px] bg-success-600 px-5 py-6 text-white sm:rounded-[32px] sm:px-7 [animation-delay:80ms]">
          <p className="text-sm text-white/80">{winners.length > 0 ? "Prize winners" : `Above ${PRIZE_PCT}% so far`}</p>
          <p className="mt-1 font-display text-[1.75rem] leading-tight text-balance sm:text-[2.25rem]">
            {formatNames((winners.length > 0 ? winners : above).map((w) => w.full_name.split(" ")[0]))}
          </p>
        </section>
      )}

      <Card className="rise [animation-delay:120ms]">
        <h2 className={`${titleClass} mb-1`}>Everyone&apos;s month</h2>
        <p className="mb-4 text-sm text-muted">
          One mark per day. Filled means a check-in that day.
          {wholeDays.size > 0 && (
            <>
              {" "}
              <span aria-hidden="true" className="inline-block h-3 w-3 translate-y-[1px] rounded-[3px] bg-gold" /> Gold means a whole family
              day: everyone checked in.
            </>
          )}
        </p>
        <ul className="flex flex-col gap-4">
          {ranked.map((r) => {
            const mine = new Map(days.filter((d) => d.user_id === r.id).map((d) => [d.day, d.n]));
            return (
              <li key={r.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <Link href={`/people/${r.id}`} className="font-semibold hover:underline">
                    {r.full_name}
                  </Link>
                  <span className="text-sm tabular-nums">
                    <span className={`font-semibold ${(r.pct ?? 0) > PRIZE_PCT ? "text-success-700" : ""}`}>{pct(r.pct)}</span>
                    <span className="text-muted">
                      {" "}
                      · {r.checkins} of {r.target}
                    </span>
                  </span>
                </div>
                <div className="grid gap-[2px] sm:gap-[3px]" style={{ gridTemplateColumns: `repeat(${allDays.length}, minmax(0, 1fr))` }}>
                  {allDays.map((day, k) => {
                    const n = mine.get(day) ?? 0;
                    const future = day > through;
                    const whole = !future && n > 0 && wholeDays.has(day);
                    return (
                      <Tip
                        key={day}
                        value={
                          future
                            ? "Still to come"
                            : n > 0
                              ? `${n} check-in${n === 1 ? "" : "s"}${whole ? ", whole family day" : ""}`
                              : "No check-in"
                        }
                        detail={formatDay(day)}
                        align={k < 8 ? "left" : k > allDays.length - 9 ? "right" : "center"}
                        className={`h-6 !rounded-[3px] sm:h-7 sm:!rounded-[5px] ${
                          future ? "border border-dashed border-upcoming" : whole ? "bg-gold" : n > 0 ? "bg-success-600" : "bg-accent-200/70"
                        }`}
                      >
                        <span className="sr-only">{formatDay(day)}</span>
                      </Tip>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {awardCards.length > 0 && (
        <section aria-labelledby="awards" className="rise flex flex-col gap-3 [animation-delay:160ms]">
          <h2 id="awards" className={titleClass}>
            This month&apos;s awards
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {awardCards.map((a) => (
              <li key={a.title} className="rounded-[20px] border border-divider bg-surface px-4 py-3.5">
                <p className="text-sm text-muted">{a.title}</p>
                <p className="mt-0.5 font-display text-xl leading-7">{a.name}</p>
                <p className="text-sm text-muted tabular-nums">{a.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {notes.length > 0 && (
        <Card className="rise [animation-delay:200ms]">
          <h2 className={`${titleClass} mb-3`}>In their words</h2>
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {notes.map((n, k) => (
              <li key={k} className="border-l-2 border-heart/50 pl-3">
                <p className="text-pretty">&ldquo;{n.note}&rdquo;</p>
                <p className="mt-1 text-sm text-muted">
                  {n.first_name}, {n.title}, {formatMonthDay(n.day)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(older || newer) && (
        <nav aria-label="Other months" className="flex justify-between gap-3">
          {older ? (
            <Link href={`/month/${older.slice(0, 7)}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900">
              <ChevronIcon className="h-4 w-4 rotate-180" />
              {formatMonth(older)}
            </Link>
          ) : (
            <span />
          )}
          {newer && (
            <Link href={`/month/${newer.slice(0, 7)}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900">
              {formatMonth(newer)}
              <ChevronIcon className="h-4 w-4" />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
