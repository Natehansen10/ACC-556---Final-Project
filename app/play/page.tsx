import Link from "next/link";
import { Card, PageHeader, SectionTitle, SegmentedNav } from "@/components/ui";
import { Builder, type LockerItem } from "@/components/game/builder";
import { FamilyTrack } from "@/components/game/family-track";
import { SpinWheel } from "@/components/game/spin-wheel";
import { Store } from "@/components/game/store";
import { TrackGame } from "@/components/game/track-game";
import { Perks, type PerkRow } from "@/components/game/perks";
import { PERKS, SECOND_SLOT_AT, earnedPerksIn, streaksIn } from "@/lib/perks";
import { Upgrades, type UpgradeRow } from "@/components/game/upgrades";
import { Coin } from "@/components/game/art";
import { requireMember } from "@/lib/auth";
import {
  SLICES,
  TRACKS,
  UPGRADES,
  canSpinToday,
  getFamilyRunners,
  getRealLaps,
  BONUS_SPIN_STREAK,
  SLICE_CENTERS,
  getTodaySpins,
  tick,
  unlockedTracks,
  upgradeCost,
} from "@/lib/game";
import { SECRETS, SECRET_ORDER, findServerSecrets, getSecrets, markSecretsSeen } from "@/lib/secrets";
import { featured, getLook, getLooks, getStore, type Slot } from "@/lib/store";
import { getBalance, getLedger, settleQuietly } from "@/lib/tokens";
import { OPTIONAL_DB_MS, sql, withDeadline } from "@/lib/db";
import { TrackPicker } from "@/components/game/track-picker";

export const metadata = { title: "Play · Family Health Tracker" };

const TABS = [
  { id: "track", label: "Track" },
  { id: "store", label: "Store" },
  { id: "me", label: "Me" },
] as const;

// Play: the game layer (sql/26). Reached from the coin count in the header. Three tabs:
//   Track  your runner and its upgrades, the daily spin, and the family track
//   Store  this week's items and everything else, plus how you earned your tokens
//   Me     your character, your locker, and the Secrets shelf
// THE RULE: real numbers (in ink) and game numbers (in ochre, with a coin) never mix.
export default async function PlayPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMember();
  const asked = (await searchParams).tab;
  const tab = TABS.find((t) => t.id === asked)?.id ?? "track";

  await settleQuietly(me.id, me.timezone, me.today);
  const state = await tick(me.id, me.today).catch((err) => {
    console.error("Game tick failed:", err);
    return null;
  });

  if (!state) {
    return (
      <div className="grid gap-6">
        <PageHeader title="Play" />
        <Card>
          <p className="text-sm text-muted">The game isn&apos;t switched on yet. It starts once sql/26_game_layer.sql has run.</p>
        </Card>
      </div>
    );
  }
  await withDeadline(findServerSecrets(me.id, me.today), OPTIONAL_DB_MS, "Secrets").catch(() => []);

  const [balance, look] = await Promise.all([getBalance(me.id), getLook(me.id)]);
  const [birthday] = await sql<{ yes: boolean }[]>`
    SELECT birthday_md = ${me.today.slice(5)} AS yes FROM public.profiles WHERE id = ${me.id}
  `;
  const partyHat = birthday?.yes ?? false;
  const shades = state.shades_on === me.today;

  const nav = (
    <SegmentedNav
      label="Play"
      columns={3}
      items={TABS.map((t) => ({ href: `/play?tab=${t.id}`, label: t.label, active: tab === t.id }))}
    />
  );

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <PageHeader title="Play">Real miles stay real. Tokens and game laps are the game on top.</PageHeader>
      <p className="flex items-center gap-1.5 font-display text-2xl text-game tabular-nums">
        <Coin className="h-7 w-7" />
        {(balance ?? 0).toLocaleString("en-US")}
      </p>
    </div>
  );

  if (tab === "store") {
    const [items, ledger] = await Promise.all([getStore(me.id, me.today), getLedger(me.id, 30)]);
    return (
      <div className="grid gap-6">
        {header}
        {nav}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <Card className="rise">
            <Store featured={featured(items, me.today)} items={items} balance={balance ?? 0} />
          </Card>
          <Card className="rise [animation-delay:80ms]">
            <SectionTitle as="h2">How you earned it</SectionTitle>
            <ul className="divide-y divide-divider">
              {ledger.map((l, i) => (
                <li key={i} className="flex items-baseline gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{l.note ?? l.source}</span>
                    <span className="block text-xs text-muted">{l.day}</span>
                  </span>
                  <span className={`font-semibold tabular-nums ${l.delta > 0 ? "text-game" : "text-muted"}`}>
                    {l.delta > 0 ? "+" : "−"}
                    {Math.abs(l.delta).toLocaleString("en-US")}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted text-pretty">
              Check-ins 15 (up to 3 a day), every goal done +15, miles 5 on foot and 2 on a bike (60 a day), reps 1 per 10, cheers 2.
            </p>
          </Card>
        </div>
      </div>
    );
  }

  if (tab === "me") {
    const [owned, secrets, dayDone] = await Promise.all([
      sql<LockerItem[]>`
        SELECT si.id, si.slot, si.name FROM public.inventory i
        JOIN public.store_items si ON si.id = i.item_id
        WHERE i.user_id = ${me.id} AND si.slot IS NOT NULL AND i.qty > 0
        ORDER BY si.sort
      `,
      getSecrets(me.id),
      // Every goal done today (paid and not undone): the character holds the victory pose.
      sql`
        SELECT 1 FROM public.token_ledger d
        WHERE d.user_id = ${me.id} AND d.source = 'day_done' AND d.day = ${me.today}
          AND NOT EXISTS (SELECT 1 FROM public.token_ledger r WHERE r.user_id = d.user_id AND r.source = 'reversal' AND r.ref = d.id::text)
      `,
    ]);
    await markSecretsSeen(me.id);
    const found = new Map(secrets.map((s) => [s.code, s]));
    return (
      <div className="grid gap-6">
        {header}
        {nav}
        <Card className="rise">
          <Builder
            initial={look}
            locker={owned.map((o) => ({ ...o, slot: o.slot as Slot }))}
            shadesFound={found.has("konami")}
            partyHat={partyHat}
            firstName={me.full_name.split(" ")[0]}
            dayDone={dayDone.length > 0}
          />
        </Card>
        <Card className="rise [animation-delay:80ms]">
          <div id="secrets" className="scroll-mt-20" />
          <SectionTitle as="h2" hint={`${found.size} of ${SECRET_ORDER.length}`}>
            Secrets
          </SectionTitle>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {SECRET_ORDER.map((code) => {
              const s = SECRETS[code];
              const f = found.get(code);
              return (
                <li
                  key={code}
                  className={`rounded-xl p-3 text-sm ${f ? `bg-game-100 ${f.seen ? "" : "locker-drop"}` : "border border-dashed border-upcoming"}`}
                >
                  <p className={`font-semibold ${f ? "" : "text-muted"}`}>{f ? s.name : "???"}</p>
                  <p className="text-xs text-muted">{f ? `${s.line} ${f.found_at}.` : s.hint}</p>
                </li>
              );
            })}
          </ul>
        </Card>
        <p className="text-xs text-muted text-pretty">
          Credits: the runner&apos;s stride is adapted from{" "}
          <a className="underline underline-offset-2" href="https://www.figma.com/community/file/1116264905138698885/free-animated-running-character">
            Free Animated running character
          </a>{" "}
          by buzzvil and Maxence Mauduit (
          <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), changed for this
          app. Proportions after Kenney&apos;s Toon Characters (CC0).
        </p>
      </div>
    );
  }

  // Track tab.
  const [realLaps, spins, canSpin, runners, earned, streaks] = await Promise.all([
    getRealLaps(me.id),
    getTodaySpins(me.id, me.today),
    canSpinToday(me.id, me.today),
    getFamilyRunners(me.family_id, me.id),
    earnedPerksIn(sql, me.id, me.today),
    streaksIn(sql, me.id, me.today),
  ]);
  const perkSlots = state.bonus_laps >= SECOND_SLOT_AT ? 2 : 1;
  const perkRows: PerkRow[] = PERKS.map((p) => ({ ...p, earned: earned.has(p.id), on: state.perks.includes(p.id) }));
  const looks = await getLooks(runners.map((r) => r.id));
  const [boosters] = await sql<{ qty: number }[]>`
    SELECT COALESCE((SELECT qty FROM public.inventory WHERE user_id = ${me.id} AND item_id = 'boost-2x'), 0) AS qty
  `;
  const rows: UpgradeRow[] = UPGRADES.map((u) => {
    const level = state.levels[u.id] ?? 0;
    const next = level < u.max ? level + 1 : null;
    return {
      id: u.id,
      name: u.name,
      level,
      max: u.max,
      now: level > 0 ? u.effect(level) : "Not yet",
      next: next ? u.effect(next) : null,
      cost: next ? upgradeCost(u.base, next) : null,
    };
  });
  const unlocked = unlockedTracks(state.bonus_laps);
  const nextTrack = TRACKS.find((t) => t.at > state.bonus_laps);
  const boostedUntil = state.boosted && state.booster_until
    ? new Date(state.booster_until).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: me.timezone })
    : null;

  return (
    <div className="grid gap-6">
      {header}
      {nav}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="grid gap-6">
          {state.away_laps >= 0.5 && (
            <Card className="rise">
              <p className="flex items-center gap-3 text-sm">
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-success-600" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
                  <circle cx="12" cy="12" r="8.5" />
                  <path d="M12 7.5V12l3 2" />
                </svg>
                <span>
                  While you were gone, your runner did{" "}
                  <span className="font-semibold text-game">{state.away_laps.toFixed(1)} laps</span>.
                </span>
              </p>
            </Card>
          )}
          <Card className="rise [animation-delay:40ms]">
            <SectionTitle as="h2" hint={`${state.rate.toFixed(1)} laps an hour`}>
              {TRACKS.find((t) => t.id === state.track)?.name ?? "Your track"}
            </SectionTitle>
            <TrackGame
              track={state.track}
              look={look}
              bonusLaps={state.bonus_laps}
              realLaps={realLaps}
              rate={state.rate}
              tapsToday={state.taps_today}
              awayLaps={state.away_laps}
              boosted={state.boosted}
              shades={shades}
              partyHat={partyHat}
            />
            <TrackPicker
              tracks={TRACKS.map((t) => ({ id: t.id, name: t.name, at: t.at, open: unlocked.includes(t.id) }))}
              current={state.track}
            />
            {nextTrack && (
              <p className="mt-3 rounded-xl bg-success-100 px-3 py-2.5 text-sm text-success-700">
                {nextTrack.name} at {nextTrack.at.toLocaleString("en-US")} game laps.{" "}
                {(nextTrack.at - state.bonus_laps).toFixed(0)} to go.
              </p>
            )}
          </Card>
          <Card className="rise [animation-delay:80ms]">
            <SectionTitle as="h2" hint="Game laps">
              Family track
            </SectionTitle>
            <FamilyTrack runners={runners.map((r) => ({ ...r, look: looks.get(r.id)! }))} />
          </Card>
        </div>
        <div className="grid gap-6">
          <Card className="rise [animation-delay:60ms]">
            <SectionTitle as="h2">Daily spin</SectionTitle>
            <SpinWheel
              slices={SLICES.map((s, i) => ({ kind: s.kind, label: s.label, small: s.small, span: s.span, center: SLICE_CENTERS[i] }))}
              spins={spins}
              canSpin={canSpin}
              bonus={streaks.active >= BONUS_SPIN_STREAK}
            />
          </Card>
          <Card className="rise [animation-delay:100ms]">
            <SectionTitle as="h2" hint={<Link href="/play?tab=store" className="underline underline-offset-2">Store</Link>}>
              Upgrades
            </SectionTitle>
            <Upgrades rows={rows} balance={balance ?? 0} boosters={boosters?.qty ?? 0} boostedUntil={boostedUntil} />
          </Card>
          <Card className="rise [animation-delay:140ms]">
            <SectionTitle as="h2" hint={`${state.perks.length} of ${perkSlots} ${perkSlots === 1 ? "slot" : "slots"}`}>
              Perks
            </SectionTitle>
            <Perks rows={perkRows} slots={perkSlots} streak={state.streak} secondSlotAt={SECOND_SLOT_AT} />
          </Card>
        </div>
      </div>
    </div>
  );
}
