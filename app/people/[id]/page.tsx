import Link from "next/link";
import { notFound } from "next/navigation";
import { Tip } from "@/components/charts";
import { DEEP_DIVE_RANGES, StravaDeepDive, rangeStart } from "@/components/deep-dive";
import { Avatar, Card, ChevronIcon, HeartIcon, ProgressBar, titleClass } from "@/components/ui";
import { TodayWorkout, WorkoutTipLines, workoutSentence } from "@/components/workout";
import { requireMember } from "@/lib/auth";
import { getNextUp, getPersonalMilestones, getTrophies as getMilestoneTrophies } from "@/lib/moments";
import { MilestoneList, TrophyCase } from "@/components/moments";
import {
  formatDate,
  formatDay,
  formatMonthDay,
  formatMonthOnly,
  formatShortMonth,
  lastDays,
  pct,
} from "@/lib/format";
import {
  getFans,
  getPerson,
  getRecentCheers,
  getRecords,
  getTrophies,
} from "@/lib/people";
import { getDeepDive } from "@/lib/deep-dive";
import { getFamilyGoals } from "@/lib/queries";
import { findReport, runReport } from "@/lib/reports";
import { getWorkouts, type Workout } from "@/lib/workouts";
import { getLooks } from "@/lib/store";
import { BannerArt, FrameArt, Portrait } from "@/components/game/art";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEEKS = 26;

// One person's page: today's workout, their last 26 weeks, streaks, records, trophies, cheers,
// and Strava deep dive. Anyone in the family can open anyone's page and sees the same workout
// details the owner does (the family shares them). An id from another family is "not found".
export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ range?: string; day?: string }>;
}) {
  const me = await requireMember();
  const { id } = await params;
  const { range: rangeParam, day: dayParam } = await searchParams;
  const range = DEEP_DIVE_RANGES.find((r) => r.key === rangeParam)?.key ?? "all";
  if (!UUID_RE.test(id)) notFound();
  const person = await getPerson(me.family_id, id);
  if (!person) notFound();

  const isMe = person.id === me.id;
  // Their game look (sql/26). Null until the game is switched on, and the page stays as it was.
  const look = (await getLooks([person.id]).catch(() => new Map())).get(person.id) ?? null;
  const first = person.full_name.split(" ")[0];
  // The grid ends on this week's Saturday, so today sits in the last column.
  const dow = new Date(`${me.today}T00:00:00Z`).getUTCDay();
  const gridDays = WEEKS * 7 - (6 - dow);
  const gridList = lastDays(me.today, gridDays);
  // The day the workout card shows: today, unless the link asks for a day inside the grid
  // (?day=2026-11-14, what a grid square links to). Anything else falls back to today.
  const askedDay = dayParam && gridList.includes(dayParam) ? dayParam : me.today;

  const [workouts, streaks, records, trophies, fans, recent, goals, deepDive, earned, milestones] = await Promise.all([
    // Every workout in the grid's window, newest first. The route line comes back for one day
    // only: the day the workout card is showing, which draws it on a map.
    getWorkouts(me.family_id, {
      personId: person.id,
      from: gridList[0],
      to: me.today,
      timezone: me.timezone,
      routeDay: askedDay,
    }),
    runReport(findReport("streaks"), me.family_id, person.id, me.today),
    getRecords(person.id, me.month),
    getTrophies(person.id),
    getFans(person.id),
    getRecentCheers(person.id),
    getFamilyGoals(me.family_id, me.month),
    person.strava_connected
      ? getDeepDive(me.family_id, person.id, rangeStart(range, me.today))
      : Promise.resolve(null),
    // Milestones (sql/22): everything they've earned, and the ones they're working toward.
    getMilestoneTrophies(person.id, me.family_id),
    getPersonalMilestones(me.family_id, person.id),
  ]);

  // Medallions not earned yet: the next one on each ladder this person has started (sql/24).
  const nextUp = await getNextUp(person.id, new Set(earned.map((e) => e.code)));

  // A past day with no workout has nothing to show, so the card stays on today.
  const shownDay = workouts.some((w) => w.day === askedDay) ? askedDay : me.today;
  // Links that pick a day keep the deep dive's range. `key` on the card restarts its motion.
  const dayHref = (day: string) => {
    const q = new URLSearchParams();
    if (day !== me.today) q.set("day", day);
    if (range !== "all") q.set("range", range);
    return `/people/${person.id}${q.size ? `?${q}` : ""}#today`;
  };

  const streakRows = streaks.rows.map((r) => ({
    goal: String(r.goal),
    current: Number(r.current_streak),
    longest: Number(r.longest_streak),
  }));
  const longest = Math.max(0, ...streakRows.map((s) => s.longest));
  const current = Math.max(0, ...streakRows.map((s) => s.current));
  const theirGoals = goals.filter((g) => g.user_id === person.id && g.end_date === null);
  const [y, mo, d] = me.today.split("-").map(Number);
  const pace = (100 * (d - 1)) / new Date(Date.UTC(y, mo, 0)).getUTCDate();

  const stats = [
    { label: "Check-ins", value: person.checkins.toLocaleString("en-US") },
    { label: current > 0 ? "Day streak now" : "Longest streak", value: String(current > 0 ? current : longest) },
    { label: person.prizes === 1 ? "Prize" : "Prizes", value: String(person.prizes) },
    { label: "Cheers", value: String(person.cheers_received) },
  ];

  const recordList = [
    longest > 0 && { label: "Longest streak", value: `${longest} day${longest === 1 ? "" : "s"}`, detail: "in a row on one goal" },
    records.best_week_start && {
      label: "Biggest week",
      value: `${records.best_week_checkins} check-ins`,
      detail: `week of ${formatMonthDay(records.best_week_start)}`,
    },
    records.best_month && {
      label: "Best month",
      value: pct(records.best_month_pct),
      detail: formatShortMonth(records.best_month),
    },
    records.best_weekday && {
      label: "Favorite day",
      value: `${records.best_weekday}s`,
      detail: `${records.best_weekday_checkins} check-ins`,
    },
  ].filter(Boolean) as { label: string; value: string; detail: string }[];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/" className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-700 hover:text-accent-900">
          <ChevronIcon className="h-4 w-4 rotate-180" />
          Family
        </Link>
        {look?.banner && (
          <BannerArt id={look.banner} className="rise mt-1 mb-2 block h-20 w-full overflow-hidden rounded-[20px]" />
        )}
        <div className="mt-1 flex items-center gap-4">
          {person.avatar_url ? (
            <span className="relative shrink-0">
              <Avatar id={person.id} name={person.full_name} size={72} photo={person.avatar_url} />
              {look?.frame && (
                <span className="pointer-events-none absolute -inset-1.5">
                  <FrameArt id={look.frame} />
                </span>
              )}
            </span>
          ) : look ? (
            <span className="h-[84px] w-[84px] shrink-0">
              <Portrait look={look} />
            </span>
          ) : (
            <span
              aria-hidden
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-success-100 font-display text-2xl text-success-700"
            >
              {first[0]}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[2rem] leading-[1.1] break-words sm:text-[2.25rem]">
              {person.full_name}
              {isMe && <span className="ml-2 align-middle text-sm font-medium text-muted">You</span>}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {person.first_day ? `Checking in since ${formatDate(person.first_day)}` : "No check-ins yet"}
            </p>
            {look?.name && <p className="mt-0.5 text-sm text-muted">Runner: {look.name}</p>}
          </div>
        </div>
        {person.bio && <p className="rise mt-3 max-w-[60ch] text-pretty">{person.bio}</p>}
        {(person.training_for || person.favorite_workout || person.fun_fact) && (
          <dl className="rise mt-3 flex flex-wrap gap-2 text-sm">
            {[
              ["Training for", person.training_for],
              ["Favorite workout", person.favorite_workout],
              ["Fun fact", person.fun_fact],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="rounded-2xl border border-divider bg-surface px-3 py-2">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="font-medium text-pretty">{v}</dd>
                </div>
              ))}
          </dl>
        )}
        {isMe && (
          <Link href="/profile" className="mt-3 inline-flex min-h-11 items-center rounded-full border border-accent-700 px-4 text-sm font-medium press hover:bg-accent-100">
            {person.avatar_url || person.bio ? "Edit profile" : "Add a photo and bio"}
          </Link>
        )}
      </div>

      <dl className="rise grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-[20px] border border-divider bg-surface px-4 py-3">
            <dd className="font-display text-[1.75rem] leading-8 tabular-nums">{s.value}</dd>
            <dt className="text-sm text-muted">{s.label}</dt>
          </div>
        ))}
      </dl>

      <TodayWorkout
        key={shownDay}
        workouts={workouts.filter((w) => w.day === shownDay)}
        day={shownDay}
        today={me.today}
        backHref={dayHref(me.today)}
        first={first}
        isMe={isMe}
      />

      <Card className="rise [animation-delay:80ms]">
        <h2 className={`${titleClass} mb-1`}>Last {WEEKS} weeks</h2>
        <p className="mb-4 text-sm text-muted text-pretty">
          One square per day. Darker means more check-ins that day. Point at or tab to a day to see the workout.
          Click or tap a day with a workout to open it above, with its route on a map.
        </p>
        <YearGrid workouts={workouts} today={me.today} days={gridDays} shown={shownDay} dayHref={dayHref} />
      </Card>

      {theirGoals.length > 0 && (
        <Card className="rise [animation-delay:120ms]">
          <h2 className={`${titleClass} mb-3`}>Goals this month</h2>
          <ul className="flex flex-col gap-4">
            {theirGoals.map((g) => {
              const p = g.month_target ? (100 * g.month_checkins) / g.month_target : null;
              const s = streakRows.find((r) => r.goal === g.title);
              return (
                <li key={g.id} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="font-medium break-words">{g.title}</p>
                    {s && s.current > 1 && (
                      <p className="text-sm font-medium text-success-700 tabular-nums">{s.current} days in a row</p>
                    )}
                  </div>
                  {g.paused_on ? (
                    <p className="text-sm text-muted">Paused since {formatDay(g.paused_on)}</p>
                  ) : g.month_target === null ? (
                    <p className="text-sm text-muted">Not tracked this month.</p>
                  ) : (
                    <>
                      <ProgressBar value={p} pace={pace} label={`${g.title}, this month`} />
                      <p className="text-sm text-muted tabular-nums">
                        {g.month_checkins} of {g.month_target} this month
                        {s && s.longest > 0 && ` · longest streak ${s.longest}`}
                      </p>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 sm:grid-cols-2">
        <Card className="rise [animation-delay:160ms]">
          <h2 className={`${titleClass} mb-3`}>Records</h2>
          {recordList.length === 0 ? (
            <p className="text-sm text-muted">Records show up after the first check-ins.</p>
          ) : (
            <dl className="flex flex-col divide-y divide-divider">
              {recordList.map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <dt className="text-sm text-muted">{r.label}</dt>
                  <dd className="text-right">
                    <span className="font-semibold tabular-nums">{r.value}</span>
                    <span className="block text-xs text-muted">{r.detail}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>

        <Card className="rise [animation-delay:200ms]">
          <h2 className={`${titleClass} mb-3`}>Trophies</h2>
          {trophies.length === 0 ? (
            <p className="text-sm text-muted text-pretty">
              No prizes yet. Finish a month above 90% to earn one.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {trophies.map((m) => (
                <li key={m}>
                  <Link
                    href={`/month/${m.slice(0, 7)}`}
                    className="press flex h-20 w-20 flex-col items-center justify-center rounded-full bg-success-600 text-white outline-4 outline-success-100"
                  >
                    <span className="font-display text-lg leading-5">{formatMonthOnly(m)}</span>
                    <span className="text-xs text-white/80">{m.slice(0, 4)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="rise [animation-delay:220ms]">
        <TrophyCase trophies={earned} name={person.full_name} nextUp={nextUp} />
        {milestones.length > 0 && (
          <div className="mt-5 border-t border-divider pt-4">
            <h3 className="mb-3 text-sm font-semibold">Working toward</h3>
            <MilestoneList milestones={milestones} today={me.today} />
          </div>
        )}
      </Card>

      <Card className="rise [animation-delay:240ms]">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className={titleClass}>Cheers</h2>
          <p className="text-sm text-muted tabular-nums">
            {person.cheers_received} received · {person.cheers_given} given
          </p>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-muted text-pretty">
            {isMe ? "No cheers yet. They show up here when family cheers your check-ins." : `No cheers yet. Cheer one of ${first}'s check-ins on Today.`}
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold">Biggest fans</h3>
              <ul className="flex flex-col gap-1.5">
                {fans.map((f) => (
                  <li key={f.first_name} className="flex items-center gap-2 text-sm">
                    <span className="w-20 shrink-0 truncate">{f.first_name}</span>
                    <span className="h-2 rounded-full bg-heart" style={{ width: `${(f.n / fans[0].n) * 55}%` }} />
                    <span className="text-muted tabular-nums">{f.n}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Latest</h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {recent.map((c, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <HeartIcon filled className="mt-0.5 h-4 w-4 shrink-0 text-heart" />
                    <span className="text-pretty">
                      <span className="font-medium">{c.first_name}</span>{" "}
                      <span className="text-muted">
                        cheered {c.title}, {formatMonthDay(c.day)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Card>

      <StravaDeepDive
        personId={person.id}
        first={first}
        isMe={isMe}
        connected={person.strava_connected}
        range={range}
        data={deepDive}
      />
    </div>
  );
}

// 26 columns (weeks, oldest on the left), 7 rows (Sunday on top). Olive = check-ins that day.
// Each square's card says what the workout was that day: every check-in's goal, and for a
// Strava one the activity's name, sport, distance, time, and heart rate. A day with a workout
// is a link: it opens that day in the workout card above the grid.
function YearGrid({
  workouts,
  today,
  days,
  shown,
  dayHref,
}: {
  workouts: Workout[];
  today: string;
  days: number;
  shown: string; // the day the workout card is showing
  dayHref: (day: string) => string;
}) {
  // The rows arrive newest first, so each day's list is already in that order.
  const byDay = new Map<string, Workout[]>();
  for (const w of workouts) byDay.set(w.day, [...(byDay.get(w.day) ?? []), w]);
  // The shade counts check-ins (a Strava activity that isn't a check-in doesn't darken a day).
  const checkins = (day: string) => (byDay.get(day) ?? []).filter((w) => w.checkin_id !== null).length;
  const counts = [...byDay.keys()].map((day) => ({ day, n: checkins(day) })).filter((c) => c.n > 0);
  const list = lastDays(today, days);
  // Pad the front so the first column starts on a Sunday, and the back to finish the week.
  const firstDow = new Date(`${list[0]}T00:00:00Z`).getUTCDay();
  const cells: (string | null)[] = [...Array(firstDow).fill(null), ...list];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = cells.length / 7;
  const total = counts.reduce((a, c) => a + c.n, 0);
  const active = counts.length;

  // A month label over the first column where that month starts.
  const labels = Array.from({ length: weeks }, (_, w) => {
    const day = cells.slice(w * 7, w * 7 + 7).find((c) => c && c.slice(8) === "01");
    return day ? formatMonthOnly(day) : "";
  });

  return (
    <div className="max-w-[38rem]">
      <div className="grid gap-[3px] text-xs text-muted" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className="h-4 overflow-visible whitespace-nowrap">
            {l}
          </span>
        ))}
      </div>
      <div
        // While the mouse is over the grid, a square that kept focus from an earlier click
        // hides its card, so two cards never overlap.
        className="mt-1 grid grid-flow-col gap-[3px] [&:hover>:focus:not(:hover)>[role=tooltip]]:hidden"
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))`, gridTemplateRows: "repeat(7, auto)" }}
        role="img"
        aria-label={`${total} check-ins on ${active} days in the last ${WEEKS} weeks`}
      >
        {cells.map((day, i) => {
          if (!day) return <span key={i} className="aspect-square" />;
          const n = checkins(day);
          const dayWorkouts = byDay.get(day) ?? [];
          const count = n === 0 ? "No check-ins" : `${n} check-in${n === 1 ? "" : "s"}`;
          const cls =
            n === 0 ? "bg-accent-200/70" : n === 1 ? "bg-success-500/55" : n === 2 ? "bg-success-600" : "bg-success-700";
          return (
            <Tip
              key={day}
              value={count}
              detail={formatDay(day)}
              label={`${formatDay(day)}: ${dayWorkouts.length === 0 ? "no workout" : `${dayWorkouts.map(workoutSentence).join("; ")}. Open this day.`}`}
              href={dayWorkouts.length > 0 ? dayHref(day) : undefined}
              current={day === shown}
              card={
                <>
                  <span className="block text-white/80">
                    {formatDay(day)}
                    {dayWorkouts.length > 0 && ` · ${count.toLowerCase()}`}
                  </span>
                  {dayWorkouts.length === 0 ? (
                    <span className="block font-semibold">No workout this day</span>
                  ) : (
                    <span className="mt-1 block">
                      <WorkoutTipLines workouts={dayWorkouts} />
                    </span>
                  )}
                </>
              }
              align={i < cells.length / 3 ? "left" : i > (2 * cells.length) / 3 ? "right" : "center"}
              className={`aspect-square !rounded-[3px] sm:!rounded-[5px] ${cls} ${day === shown ? "ring-2 ring-accent-900 ring-offset-2 ring-offset-surface" : day === today ? "ring-2 ring-accent-700 ring-offset-1 ring-offset-surface" : ""}`}
            >
              <span className="sr-only">{formatDay(day)}</span>
            </Tip>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted tabular-nums">
        {total} check-ins on {active} days
      </p>
    </div>
  );
}
