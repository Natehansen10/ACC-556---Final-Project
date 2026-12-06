import Link from "next/link";
import {
  cheer,
  disconnectStrava,
  logCheckin,
  refreshFamilyPulse,
  syncStravaNow,
  thankCheers,
  uncheer,
  undoCheckin,
} from "@/app/actions";
import { DayRing } from "@/components/feel";
import { ActionButton, CheckRow, NoteCheckinForm, PulseRefresh } from "@/components/forms";
import { Pulse } from "@/components/pulse";
import { ChallengeCard, RepGoalRow } from "@/components/challenges";
import { CheerButton, ThanksButton } from "@/components/social";
import { JourneyStrip, RouteSketch } from "@/components/together";
import { PrizeCard } from "@/components/prize";
import { WorkoutTipLines, workoutSentence } from "@/components/workout";
import { WorkoutPeek } from "@/components/workout-peek";
import { Celebration } from "@/components/celebration";
import { Countdown } from "@/components/countdown";
import { FamilyFaces, type Face } from "@/components/family-faces";
import { FamilyMoments, eventLine } from "@/components/moments";
import { saveResult } from "@/app/moment-actions";
import { InstallGuide } from "@/components/install-guide";
import { WorkoutPlans } from "@/components/plans";
import {
  Alert,
  Avatar,
  Card,
  CheckIcon,
  ChevronIcon,
  EmptyState,
  HeartIcon,
  PageHeader,
  buttonClass,
  summaryClass,
  titleClass,
} from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { getActiveChallenges, getMyRepGoals, type RepGoal } from "@/lib/challenges";
import { getFavorites } from "@/lib/favorites";
import { earnMilestones, getFamilyMoments, getMyHistoryMedals, getMyMilesThisWeek, getMyNextEvent, getMyUncelebrated } from "@/lib/moments";
import { MedalHistory } from "@/components/medal-history";
import { PRIZE_PCT, formatDay, formatMonth, formatNames, formatWeekday, weekDays } from "@/lib/format";
import { checkinsToWin, getPrizePlan } from "@/lib/prizes";
import {
  getFamilyMembers,
  getFamilyPace,
  getJourneys,
  getLeaderboard,
  getMyStravaActivities,
  getNewCheers,
  getPrizeStatus,
  getPulse,
  getStravaStatus,
  getTodayBoard,
  type TodayCell,
} from "@/lib/queries";
import { PAGE_STRAVA_MS, stravaConfigured, syncStrava } from "@/lib/strava";
import { stravaTypeLabel } from "@/lib/strava-types";
import { getWorkouts } from "@/lib/workouts";
import { getUpcomingPlans } from "@/lib/plans";
import { settleQuietly } from "@/lib/tokens";
import { OPTIONAL_DB_MS, PAGE_DB_MS, withDeadline } from "@/lib/db";
import { SECRETS, findServerSecrets } from "@/lib/secrets";
import { SecretToast } from "@/components/game/secret-toast";

// Messages after coming back from strava.com (?strava=...).
const STRAVA_NOTICES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Strava connected. Your activities this month were imported." },
  denied: { ok: false, text: "Strava wasn't connected (access was declined)." },
  "no-activity-access": { ok: false, text: "Strava was connected without activity access. Connect again and allow it." },
  "already-linked": { ok: false, text: "That Strava account is already linked to another family member." },
  expired: { ok: false, text: "That Strava link expired. Try Connect Strava again." },
  failed: { ok: false, text: "Couldn't connect to Strava. Try again in a minute." },
  "not-configured": { ok: false, text: "Strava isn't set up for this app yet (missing API keys)." },
};

// The refresh button on the Family pulse talks to Strava once per connected person, so give it
// up to a minute.
export const maxDuration = 60;

// From this many other people, the Family section switches from full tiles to the face grid.
// Below it, every tile fits in a short scroll on a phone.
const FACE_GRID_AT = 9;

type Goal = { goal_id: string; title: string; frequency_per_week: number; days: TodayCell[] };

// Today: your goals first (one big button each), then the family's week (Sunday to Saturday).
// You can check in for today or yesterday, on your own goals only.
export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ strava?: string; password?: string; joined?: string }>;
}) {
  const me = await requireMember();
  // Pull new Strava activities first (at most every 10 minutes), so auto check-ins show below.
  // Strava gets 4 seconds; if it's slower, this visit skips it (the webhook, the next visit or
  // "Sync now" catch up). It is awaited on purpose: everything after it runs only once it is
  // done, so it never shares the database with the milestone queries (the Dec 4 outage).
  // A Strava outage must never break the page, so errors are only logged.
  await syncStrava(me, false, AbortSignal.timeout(PAGE_STRAVA_MS)).catch((err) => console.error("Strava sync skipped:", err));
  const params = await searchParams;
  const notice =
    params.password === "updated"
      ? { ok: true, text: "Password updated. Use the new one next time you sign in." }
      : params.joined === "1"
        ? { ok: true, text: `Welcome to ${me.family_name}. Add your first goal to get started.` }
        : STRAVA_NOTICES[params.strava ?? ""];

  // On the 1st, yesterday belongs to last month. If that month's prize is already awarded, it is
  // closed, so the "yesterday" buttons are not offered.
  const yesterdayMonth = `${me.yesterday.slice(0, 7)}-01`;
  const yesterdayClosed =
    yesterdayMonth !== me.month && (await getPrizeStatus(me.family_id, yesterdayMonth, me.today)).awarded_at !== null;

  // Milestones: check everyone's totals against the lines and save what's newly crossed (sql/22).
  // Like Strava, a failure here must never break Today, and neither may a query that never
  // answers: each of these three steps gets a deadline and is skipped past it (lib/db.ts).
  await withDeadline(earnMilestones(me.family_id), OPTIONAL_DB_MS, "Milestones").catch((err) => console.error("Milestones failed:", err));
  // The game (sql/26): pay tokens for anything new (Strava, medallions), and look for secrets.
  // Like milestones, the game must never break Today.
  await settleQuietly(me.id, me.timezone, me.today);
  const newSecrets = await withDeadline(findServerSecrets(me.id, me.today), OPTIONAL_DB_MS, "Secrets").catch(() => [] as string[]);

  // The page's own data. If it stops answering, show "Couldn't load this page" after 8 seconds
  // instead of a blank screen; "Try again" then runs on a fresh pool.
  const [members, cells, pulse, newCheers, workouts, repGoals, challenges, nextEvent, uncelebrated, moments, weekMiles, historyMedals] = await withDeadline(Promise.all([
    getFamilyMembers(me.family_id),
    getTodayBoard(me.family_id, me.today, me.id),
    getPulse(me.family_id, me.today, me.timezone),
    getNewCheers(me.id),
    // Everyone's workouts today, for the card on each tile's arrow.
    getWorkouts(me.family_id, { from: me.today, to: me.today, timezone: me.timezone }),
    // Count goals (100 pushups a day) and family challenges (sql/21).
    getMyRepGoals(me.id, me.today, me.month),
    getActiveChallenges(me.family_id, me.id, me.today),
    // Races and milestones (sql/22): your next big day, your new milestones, the family's.
    getMyNextEvent(me.family_id, me.id, me.today, me.timezone),
    getMyUncelebrated(me.id),
    getFamilyMoments(me.family_id, me.id),
    getMyMilesThisWeek(me.id, weekDays(me.today)[0], me.today),
    // Medallions found in your older workouts (sql/24): one quiet card, not a celebration each.
    getMyHistoryMedals(me.id),
  ]), PAGE_DB_MS, "Today's data");
  // The month's prize and the journey with the nearest finish date (sql/23).
  const [board, prizePlan, journeys, familyPace, plans] = await withDeadline(Promise.all([
    getLeaderboard(me.family_id, me.month),
    getPrizePlan(me.family_id, me.month),
    getJourneys(me.family_id),
    getFamilyPace(me.family_id, me.today),
    // Workouts the family planned together (sql/25).
    getUpcomingPlans(me.family_id, me.id, me.timezone),
  ]), PAGE_DB_MS, "Today's data");
  const myBoard = board.find((r) => r.id === me.id);
  const toWin = myBoard && myBoard.target > 0 ? checkinsToWin(myBoard.target, PRIZE_PCT) : 0;
  const lockedIn = board
    .filter((r) => r.id !== me.id && r.target > 0 && r.checkins >= checkinsToWin(r.target, PRIZE_PCT))
    .map((r) => r.full_name.split(" ")[0]);
  const [ty, tm, td] = me.today.split("-").map(Number);
  const monthDaysLeft = new Date(Date.UTC(ty, tm, 0)).getUTCDate() - td + 1;
  // Only journeys still racing a finish date: not there yet, and the date hasn't passed.
  const racing = journeys
    .filter((j) => j.end_date && j.end_date >= me.today && j.start_date <= me.today)
    .filter((j) => j.shares.reduce((a, s) => a + s.meters, 0) / 1609.344 < j.target_miles)
    .sort((a, b) => a.end_date!.localeCompare(b.end_date!));
  const journeyStrip = racing[0];
  // Under a countdown that's a week or more out: "Weeks left: 6. Miles this week: 14."
  const training =
    nextEvent && nextEvent.days_away >= 7 && nextEvent.kind !== "trip" && nextEvent.kind !== "other"
      ? `Weeks left: ${Math.floor(nextEvent.days_away / 7)}. Miles this week: ${weekMiles.toFixed(weekMiles < 10 ? 1 : 0)}.`
      : null;
  // This week, Sunday to Saturday. The board query returns the last 7 days, which always
  // covers Sunday through today; later days this week are drawn as empty slots.
  const days = weekDays(me.today);
  const goalsOf = (memberId: string) => groupByGoal(cells.filter((c) => c.member_id === memberId));

  const myGoals = goalsOf(me.id);
  const myActive = myGoals.filter((g) => dayOf(g, me.today)?.counts);
  const myDone = myActive.filter((g) => dayOf(g, me.today)?.done).length;
  const allDone = myActive.length > 0 && myDone === myActive.length;
  const others = members.filter((m) => m.id !== me.id);
  const bigFamily = others.length >= FACE_GRID_AT;
  const pinned = bigFamily ? (await getFavorites(me.id)).filter((id) => others.some((o) => o.id === id)) : [];

  // One person's card: their circle fills as they check in today, their week is the row of dots,
  // and the heart cheers their latest check-in. Pictures first, few words.
  const progressOf = (memberId: string) => {
    const active = goalsOf(memberId).filter((g) => dayOf(g, me.today)?.counts);
    const done = active.filter((g) => dayOf(g, me.today)?.done).length;
    return { active: active.length, done, allDone: active.length > 0 && done === active.length };
  };
  const tileFor = (m: (typeof others)[number]) => {
    const goals = goalsOf(m.id);
    const { active: activeCount, done, allDone: allDoneToday } = progressOf(m.id);
    const firstName = m.full_name.split(" ")[0];
    const theirWorkouts = workouts.filter((w) => w.member_id === m.id);
    return (
      <div className="tile-lift relative rounded-[24px] border border-divider bg-surface p-3.5">
        {/* The whole tile opens their page: the name's link stretches over the card (tile-link).
            The arrow, the week badge and the cheer hearts sit above it (relative z-10). The arrow
            previews today's workout (hover, tap, or keyboard focus) and opens the "Today's
            workout" card on their page. */}
        <div className="-m-1 flex items-center gap-1">
        <Link
          href={`/people/${m.id}`}
          className="tile-link group flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
        >
          <Avatar
            id={m.id}
            name={m.full_name}
            photo={m.avatar_url}
            size={48}
            ring={activeCount > 0 ? done / activeCount : 0}
            done={allDoneToday}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold group-hover:underline">{m.full_name}</span>
            <span className={`block text-sm tabular-nums ${allDoneToday ? "font-medium text-success-700" : "text-muted"}`}>
              {activeCount === 0 ? "No goals yet" : allDoneToday ? "Done today" : `${done} of ${activeCount} today`}
            </span>
          </span>
        </Link>
        <WorkoutPeek
          href={`/people/${m.id}#today`}
          label={
            theirWorkouts.length === 0
              ? `${firstName}'s workout today: none yet. Open their page.`
              : `${firstName}'s workout today: ${theirWorkouts.map(workoutSentence).join("; ")}. Open their page.`
          }
          hint={`Tap the arrow again to open ${firstName}'s page.`}
        >
          <span className="block text-white/80">{firstName}&rsquo;s workout today</span>
          {theirWorkouts.length === 0 ? (
            <span className="block font-semibold">No workout yet today</span>
          ) : (
            <span className="mt-1 block">
              <WorkoutTipLines workouts={theirWorkouts} />
            </span>
          )}
        </WorkoutPeek>
        </div>
        {goals.length > 0 && (
          <ul className="mt-3 flex flex-col gap-3 border-t border-divider pt-3">
            {goals.map((g) => {
              const latest = latestDone(g, days);
              const note = dayOf(g, me.today)?.note;
              const week = g.days.filter((d) => days.includes(d.day) && d.done).length;
              return (
                <li key={g.goal_id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium" title={g.title}>
                      {g.title}
                    </p>
                    <p
                      className={`relative z-10 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        week >= g.frequency_per_week ? "bg-success-100 text-success-700" : "bg-accent-100 text-muted"
                      }`}
                      title={`${week} of ${g.frequency_per_week} this week`}
                    >
                      <span className="sr-only">This week: </span>
                      {week}/{g.frequency_per_week}
                    </p>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <DayDots goal={g} days={days} today={me.today} compact />
                    {latest?.checkin_id && (
                      <span className="relative z-10">
                        <CheerButton
                          key={latest.checkin_id}
                          action={(latest.cheered_by_me ? uncheer : cheer).bind(null, latest.checkin_id)}
                          cheered={latest.cheered_by_me}
                          label={latest.day === me.today ? `Cheer ${m.full_name.split(" ")[0]}` : `Cheer ${m.full_name.split(" ")[0]}'s ${formatWeekday(latest.day)}`}
                          names={cheerNames(latest, me.full_name)}
                        />
                      </span>
                    )}
                  </div>
                  {note && <p className="text-sm text-foreground/85 text-pretty">&ldquo;{note}&rdquo;</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  // Big family: everyone as a face. Newest check-in first, then people still to go, then people
  // with no goals today, so the grid reads like a live feed of the day.
  const faces = (): Face[] => {
    const lastBeat = new Map<string, number>();
    for (const b of pulse.beats) lastBeat.set(b.member_id, Math.max(lastBeat.get(b.member_id) ?? -1, b.minute));
    const firstWord = (name: string) => name.trim().split(/\s+/)[0];
    const shortName = (name: string) =>
      others.filter((o) => firstWord(o.full_name) === firstWord(name)).length > 1
        ? name.trim().split(/\s+/).slice(0, 2).join(" ")
        : firstWord(name);
    const rank = (id: string) => (lastBeat.has(id) ? 0 : progressOf(id).active > 0 ? 1 : 2);
    return [...others]
      .sort((a, b) => rank(a.id) - rank(b.id) || (lastBeat.get(b.id) ?? 0) - (lastBeat.get(a.id) ?? 0) || a.full_name.localeCompare(b.full_name))
      .map((m) => {
        const p = progressOf(m.id);
        return {
          id: m.id,
          name: m.full_name,
          short: shortName(m.full_name),
          photo: m.avatar_url ?? null,
          ring: p.active > 0 ? p.done / p.active : undefined,
          done: p.allDone,
          checkedIn: checkedIn.has(m.id) || lastBeat.has(m.id),
          line: p.active === 0 ? "No goals today" : p.allDone ? "Done today" : `${p.done} of ${p.active} today`,
          tile: tileFor(m),
        };
      });
  };

  // For the Pulse: who has a goal running today, who has checked in, and whether everyone is done.
  const todayCells = cells.filter((c) => c.day === me.today && c.counts);
  const withGoals = new Set(todayCells.map((c) => c.member_id));
  const checkedIn = new Set(todayCells.filter((c) => c.done).map((c) => c.member_id));
  const everyoneDone = todayCells.length > 0 && todayCells.every((c) => c.done);

  const hour = Math.floor(pulse.nowMinute / 60);
  // The plan form starts at the next half hour (or 7:00 AM late at night).
  const nextHalf = Math.ceil((pulse.nowMinute + 1) / 30) * 30;
  const planTime =
    nextHalf >= 22 * 60 ? "07:00" : `${String(Math.floor(nextHalf / 60)).padStart(2, "0")}:${String(nextHalf % 60).padStart(2, "0")}`;
  const tomorrow = new Date(Date.parse(`${me.today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Today">
        {greeting}, {me.full_name.split(" ")[0]}. {formatDay(me.today)}
      </PageHeader>

      {notice && <Alert ok={notice.ok}>{notice.text}</Alert>}

      <InstallGuide />

      <Pulse
        beats={pulse.beats}
        nowMinute={pulse.nowMinute}
        meId={me.id}
        peopleWithGoals={withGoals.size}
        peopleCheckedIn={checkedIn.size}
        everyoneDone={everyoneDone}
        refresh={stravaConfigured() ? <PulseRefresh action={refreshFamilyPulse} /> : undefined}
      />

      {/* Family challenges: join one, or see the family's total for the one you're in. */}
      {/* Your next race or big day, counting down. */}
      {nextEvent && (
        <Countdown
          id={nextEvent.id}
          title={nextEvent.title}
          dateLabel={eventLine(nextEvent)}
          daysAway={nextEvent.days_away}
          startsAtMs={nextEvent.starts_at_ms}
          training={training}
          saveResult={saveResult.bind(null, nextEvent.id)}
        />
      )}

      {/* Walks and rides the family planned: tap to join, or plan one. */}
      <WorkoutPlans
        plans={plans}
        me={me}
        people={others.map((o) => ({ id: o.id, name: o.full_name }))}
        tomorrow={tomorrow}
        defaultTime={planTime}
      />

      {/* The family's new milestones: "Mom hit 1,000 miles." */}
      <FamilyMoments moments={moments} />

      {/* Medallions found in your history: shown once, then "Nice" puts them away. */}
      <MedalHistory
        medals={historyMedals.map((m) => ({ code: m.code, label: m.label, value: m.value }))}
        profileHref={`/people/${me.id}#trophies`}
      />

      {/* This month's prize, and where you stand against the 90% line. */}
      {myBoard && myBoard.target > 0 && (
        <PrizeCard
          monthLabel={formatMonth(me.month).split(" ")[0]}
          title={prizePlan?.title ?? null}
          details={prizePlan?.details ?? null}
          checkins={myBoard.checkins}
          target={myBoard.target}
          toWin={toWin}
          prizePct={PRIZE_PCT}
          lockedIn={lockedIn}
          daysLeft={monthDaysLeft}
          isAdmin={me.role === "admin"}
        />
      )}

      {/* A family journey racing a finish date: your part of the bar, and the pace it needs. */}
      {journeyStrip && (
        <JourneyStrip
          journey={journeyStrip}
          shares={journeyStrip.shares}
          meId={me.id}
          milesPerDay={familyPace.meters_per_day / 1609.344}
          today={me.today}
        />
      )}

      {challenges.length > 0 && (
        <div className="flex flex-col gap-3">
          {challenges.map((c) => (
            <ChallengeCard key={c.id} challenge={c} today={me.today} />
          ))}
        </div>
      )}

      {/* On a laptop: your goals on the left, the family on the right. Stacked on phones. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <Card className="rise [animation-delay:80ms]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className={titleClass}>Your goals</h2>
            {myActive.length > 0 && (
              <p className={`text-sm tabular-nums ${allDone ? "font-medium text-success-700" : "text-muted"}`}>
                {allDone ? "All done today" : `${myDone} of ${myActive.length} done today`}
              </p>
            )}
          </div>
          {myActive.length > 0 && <DayRing done={myDone} total={myActive.length} />}
        </div>

        {newCheers.length > 0 && (
          <div className="rise mb-4 flex items-start gap-3 rounded-xl bg-heart-100 px-3 py-2.5">
            <HeartIcon filled className="check-pop mt-1 h-5 w-5 shrink-0 text-heart" />
            <ul className="min-w-0 flex-1 text-sm text-heart-ink">
              {newCheers.slice(0, 3).map((c) => (
                <li key={c.checkin_id} className="py-0.5 text-pretty">
                  <span className="font-semibold">{formatNames(c.from_names)}</span> cheered your{" "}
                  {c.title} <span className="whitespace-nowrap">({c.day === me.today ? "today" : formatDay(c.day)})</span>
                </li>
              ))}
              {newCheers.length > 3 && (
                <li className="py-0.5 font-medium">and cheers on {newCheers.length - 3} more of your check-ins</li>
              )}
            </ul>
            <ThanksButton action={thankCheers} />
          </div>
        )}

        {myGoals.length === 0 ? (
          <EmptyState
            title="Start with one goal"
            description="Pick one habit, like a daily walk. Then tap it here each day you do it. Your family sees your progress."
            action={
              <Link href="/goals" className={buttonClass}>
                Add your first goal
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-4">
            {myGoals.map((g) => (
              <li key={g.goal_id}>
                <MyGoal
                  goal={g}
                  rep={repGoals.find((r) => r.goal_id === g.goal_id)}
                  days={days}
                  today={me.today}
                  yesterday={me.yesterday}
                  yesterdayClosed={yesterdayClosed}
                />
              </li>
            ))}
          </ul>
        )}

        {stravaConfigured() && <StravaPanel memberId={me.id} hasGoals={myGoals.length > 0} />}
      </Card>

      {others.length === 0 && (
        <Card className="rise [animation-delay:160ms]">
          <h2 className={titleClass}>Invite your family</h2>
          <p className="mt-1 mb-4 text-sm text-muted text-pretty">
            Just you so far. Invite everyone to see their progress here.
          </p>
          <Link href="/family" className={buttonClass}>
            Get the invite link
          </Link>
        </Card>
      )}
      {others.length > 0 && (
        <section aria-labelledby="family-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="family-heading" className={titleClass}>
              Family
            </h2>
            <Link href="/family" className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-accent-700 press hover:bg-accent-100">
              Invite
            </Link>
          </div>
          {/* Small family: one full tile per person. Big family (FACE_GRID_AT or more others): a
              grid of faces, with pinned people keeping their full tile on top. */}
          {!bigFamily ? (
            <ul className="rise grid gap-3 sm:grid-cols-2 [animation-delay:160ms]">
              {others.map((m) => (
                <li key={m.id}>{tileFor(m)}</li>
              ))}
            </ul>
          ) : (
            <div className="rise flex flex-col gap-3 [animation-delay:160ms]">
              <FamilyFaces faces={faces()} pinned={pinned} />
            </div>
          )}
        </section>
      )}
      </div>

      {/* Milestones you crossed since your last visit: the full-screen moment or a toast, once. */}
      {uncelebrated.length > 0 && <Celebration moments={uncelebrated} />}
      {uncelebrated.length === 0 && newSecrets.length > 0 && (
        <SecretToast names={newSecrets.map((c) => SECRETS[c]?.name ?? c)} />
      )}
    </div>
  );
}

// One of your goals: the big check-in button, the week at a glance, and the two
// smaller actions (yesterday, note).
function MyGoal({
  goal: g,
  rep,
  days,
  today,
  yesterday,
  yesterdayClosed,
}: {
  goal: Goal;
  rep?: RepGoal; // set for a count goal (100 pushups a day): drawn as the rep pill instead
  days: string[];
  today: string;
  yesterday: string;
  yesterdayClosed: boolean; // yesterday is in a month whose prize is already awarded
}) {
  const t = dayOf(g, today);
  const y = dayOf(g, yesterday);

  if (!t?.counts) {
    // Ended (or not started) but still inside the 7-day window: show it read-only.
    // (A goal that is paused right now isn't on the board at all.)
    return (
      <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-upcoming px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">{g.title}</p>
          <p className="text-sm text-muted">Not running today</p>
        </div>
        <DayDots goal={g} days={days} today={today} />
      </div>
    );
  }

  if (rep) {
    return (
      <RepGoalRow
        goal={rep}
        today={today}
        yesterday={yesterday}
        yesterdayOpen={!!y?.counts && !yesterdayClosed}
        dots={<DayDots goal={g} days={days} today={today} />}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <CheckRow
        action={t.done ? undoCheckin.bind(null, g.goal_id, today) : logCheckin.bind(null, g.goal_id, today)}
        done={t.done}
        title={g.title}
        detail={saysFrequency(g.title) ? "" : freqLabel(g.frequency_per_week)}
      />
      {t.done && t.note && (
        <p className="px-1 text-sm text-foreground/85 text-pretty">&ldquo;{t.note}&rdquo;</p>
      )}
      {t.done && t.cheered_by.length > 0 && (
        <p className="flex items-center gap-1.5 px-1 text-sm text-heart-ink">
          <HeartIcon filled className="h-4 w-4 shrink-0 text-heart" />
          {formatNames(t.cheered_by)} cheered this
        </p>
      )}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1 px-1">
        <DayDots goal={g} days={days} today={today} />
        <p className="pb-0.5 text-sm text-muted tabular-nums">{countLine(g, days)}</p>
      </div>
      <div className="flex flex-wrap items-start gap-x-3">
        {y?.counts && !yesterdayClosed && (
          <ActionButton
            action={y.done ? undoCheckin.bind(null, g.goal_id, yesterday) : logCheckin.bind(null, g.goal_id, yesterday)}
            label={y.done ? "Undo yesterday" : "Mark yesterday done"}
            pendingLabel="Saving…"
            variant="quiet"
            align="start"
          />
        )}
        {!t.done && (
          <details className="open:basis-full">
            <summary className={`${summaryClass} px-2`}>
              <ChevronIcon />
              Add a note
            </summary>
            <NoteCheckinForm action={logCheckin.bind(null, g.goal_id, today)} goalTitle={g.title} />
          </details>
        )}
      </div>
    </div>
  );
}

// This week (Sunday to Saturday) for one goal. Done = olive check. Missed = a faint dot.
// Today, not done yet = an open charcoal ring. Later this week = a light dashed ring. Not running = blank.
// compact = the family tiles: narrower columns and one-letter day labels, so seven fit beside the heart.
function DayDots({ goal, days, today, compact = false }: { goal: Goal; days: string[]; today: string; compact?: boolean }) {
  return (
    <ol className={`flex shrink-0 select-none ${compact ? "gap-0.5" : "gap-1"}`} aria-label={`${goal.title}, this week`}>
      {days.map((day) => {
        const cell = goal.days.find((d) => d.day === day);
        const isToday = day === today;
        const status = day > today
          ? "upcoming"
          : !cell?.counts
          ? "not running"
          : cell.done
            ? "done"
            : isToday
              ? "not done yet"
              : "missed";
        return (
          <li key={day} className={`flex flex-col items-center gap-1 ${compact ? "w-7" : "w-9"}`}>
            <span
              aria-hidden
              className={`text-xs ${isToday ? "font-semibold text-foreground" : "text-muted"}`}
            >
              {compact ? formatWeekday(day)[0] : isToday ? "Today" : formatWeekday(day)}
            </span>
            <span className="flex h-6 w-6 items-center justify-center" aria-hidden>
              {status === "done" ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success-600 text-white">
                  <CheckIcon className="h-3.5 w-3.5" />
                </span>
              ) : status === "not done yet" ? (
                <span className="h-6 w-6 rounded-full border-2 border-accent-700" />
              ) : status === "missed" ? (
                <span className="h-2 w-2 rounded-full bg-faint" />
              ) : status === "upcoming" ? (
                <span className="h-6 w-6 rounded-full border border-dashed border-upcoming" />
              ) : null}
            </span>
            <span className="sr-only">
              {formatDay(day)}: {status}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Most goal names already say how often ("Walk 5x per week"), so the check-in row only adds
// "5× a week" under names that don't.
function saysFrequency(title: string) {
  return /\d+\s*(x|×|times)\s*(a|per|\/)\s*week|every\s*day|daily/i.test(title);
}

function freqLabel(n: number) {
  return n === 7 ? "Every day" : `${n}× a week`;
}

// "3 of 4 this week" (Sunday to Saturday), or "goal met" once it's reached.
function countLine(g: Goal, days: string[]) {
  const done = g.days.filter((d) => days.includes(d.day) && d.done).length;
  const met = done >= g.frequency_per_week;
  return met ? `${done} this week, goal met` : `${done} of ${g.frequency_per_week} this week`;
}

// "4× a week · 3 of 4 this week"
function weekLine(g: Goal, days: string[]) {
  return `${freqLabel(g.frequency_per_week)} · ${countLine(g, days)}`;
}

// The newest check-in this week (today's if there is one): the one a Cheer applies to.
function latestDone(g: Goal, days: string[]) {
  return [...g.days].reverse().find((d) => days.includes(d.day) && d.done);
}

// Who cheered a check-in, with the logged-in person shown as "You" (the button handles that name).
function cheerNames(cell: TodayCell, myName: string) {
  const mine = myName.split(" ")[0];
  let swapped = false;
  return cell.cheered_by.map((n) => {
    if (cell.cheered_by_me && !swapped && n === mine) {
      swapped = true;
      return "You";
    }
    return n;
  });
}

function dayOf(g: Goal, day: string) {
  return g.days.find((d) => d.day === day);
}

// Rows arrive one per goal per day; fold them into one entry per goal.
function groupByGoal(cells: TodayCell[]) {
  const goals: Goal[] = [];
  for (const c of cells) {
    let g = goals.find((x) => x.goal_id === c.goal_id);
    if (!g) {
      g = { goal_id: c.goal_id, title: c.title, frequency_per_week: c.frequency_per_week, days: [] };
      goals.push(g);
    }
    g.days.push(c);
  }
  return goals;
}

// Your Strava: one line, with your recent activities tucked inside, and the Sync and
// Disconnect buttons. It sits on your own card because those controls are yours. The family
// shares workout details with each other (README, Strava rules): they see each workout on the
// Pulse, on the tile arrows, and on your page.
async function StravaPanel({ memberId, hasGoals }: { memberId: string; hasGoals: boolean }) {
  const status = await getStravaStatus(memberId);
  if (!status.connected) {
    return (
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
        <p className="max-w-md text-sm text-muted text-pretty">
          Connect Strava and your workouts check in matching goals for you. Your family sees them too.
        </p>
        {/* A plain link, not a form: the route redirects to strava.com. */}
        <a
          href="/strava/connect"
          className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold press ${
            hasGoals
              ? "bg-strava text-white hover:bg-strava-ink"
              : "border border-strava/50 text-strava-ink hover:bg-strava/10"
          }`}
        >
          Connect with Strava
        </a>
      </div>
    );
  }
  const activities = await getMyStravaActivities(memberId);
  return (
    <details className="mt-5 border-t border-divider pt-3">
      <summary className={`${summaryClass} w-full !text-foreground`}>
        <ChevronIcon />
        <span className="font-semibold text-strava-ink">Strava</span>
        <span className="font-normal text-muted">
          {status.last_synced ? `synced ${status.last_synced}` : "connected"}
        </span>
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        <p className="text-sm text-muted">Recent activities. Your family sees these too.</p>
        {activities.length === 0 ? (
          <p className="text-sm text-muted">No Strava activities this month yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-divider text-sm">
            {activities.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 first:pt-0">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium text-pretty break-words">{a.name}</span>
                  <span className="text-muted tabular-nums">
                    {formatDay(a.activity_date)}
                    {a.started && `, ${a.started}`} · {stravaTypeLabel(a.sport_type)}
                    {a.distance_km > 0 && ` · ${(a.distance_km / 1.609344).toFixed(1)} mi`} · {a.minutes} min
                    {a.climb_m !== null && a.climb_m >= 10 && ` · ${Math.round(a.climb_m * 3.28084).toLocaleString("en-US")} ft up`}
                    {a.heartrate !== null && ` · ${a.heartrate} bpm`}
                  </span>
                  <span className={`text-sm ${a.counted_for ? "text-success-700" : "text-muted"}`}>
                    {a.counted_for ? `Counted for ${a.counted_for}` : "Not linked to a goal"}
                  </span>
                </div>
                {a.route && <RouteSketch route={a.route} />}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <ActionButton action={syncStravaNow} label="Sync now" pendingLabel="Syncing…" showSuccess align="start" />
          <ActionButton
            action={disconnectStrava}
            label="Disconnect"
            pendingLabel="Disconnecting…"
            variant="quiet"
            align="start"
            confirm="Disconnect Strava? Check-ins it already made stay."
          />
        </div>
      </div>
    </details>
  );
}
