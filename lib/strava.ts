import "server-only";
import type { CurrentMember } from "./auth";
import { sql } from "./db";

// Strava, in three steps:
//   1. Connect: the person approves the app on strava.com (OAuth). We store their tokens in
//      strava_connections (app/strava/connect and app/strava/callback).
//   2. Sync: when they open Today (at most every 10 minutes) or tap "Sync now", the server asks
//      Strava for this month's activities and saves new ones in strava_activities.
//   3. Auto check-in: each NEW activity that matches one of their goals' strava_sport_type becomes
//      a check-in for that goal on that day.
//   4. History (optional): "Import my past year" on the Volume page saves the activities from
//      before this month, for the distance totals. It never makes check-ins.
// Only the owner ever sees their activity details (name, date, each distance). The family sees
// the check-in, and on the Volume page each connected person's run, ride, swim, and walk TOTALS.
// (The family agreed to share totals. Strava's API terms are stricter: see README, Strava.)

export { STRAVA_SPORT_TYPES } from "./strava-types";

const STRAVA = "https://www.strava.com";
const SYNC_EVERY_MINUTES = 10;
// Every call to Strava gives up after this long, so a slow Strava can never hold a page or a
// button for the full minute Vercel allows. A timed-out call throws, and every caller already
// treats a Strava error as "skip it this time".
const STRAVA_TIMEOUT_MS = 10_000;
// One time limit for a call: the caller's own deadline when it has one, else the default.
// Pages that sync on open (Today, Journey) give Strava this long in total, then skip it.
export const PAGE_STRAVA_MS = 4_000;
const deadline = (signal?: AbortSignal) => signal ?? AbortSignal.timeout(STRAVA_TIMEOUT_MS);

export function stravaConfigured(): boolean {
  return Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET);
}

export function stravaAuthorizeUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    approval_prompt: "auto",
    scope: "activity:read_all",
    state,
  });
  return `${STRAVA}/oauth/authorize?${params}`;
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number; // seconds since 1970
  athlete?: { id: number };
};

async function tokenRequest(body: Record<string, string>, signal?: AbortSignal): Promise<TokenResponse> {
  const res = await fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...body,
    }),
    cache: "no-store",
    signal: deadline(signal),
  });
  if (!res.ok) throw new Error(`Strava token request failed (${res.status})`);
  return (await res.json()) as TokenResponse;
}

// Step 1: trade the one-time code from the callback for tokens, and save them.
export async function connectStrava(memberId: string, code: string): Promise<void> {
  const t = await tokenRequest({ code, grant_type: "authorization_code" });
  if (!t.athlete) throw new Error("Strava didn't say which athlete this is.");
  await sql`
    INSERT INTO public.strava_connections (profile_id, athlete_id, access_token, refresh_token, expires_at)
    VALUES (${memberId}, ${t.athlete.id}, ${t.access_token}, ${t.refresh_token}, to_timestamp(${t.expires_at}))
    ON CONFLICT (profile_id) DO UPDATE
    SET athlete_id     = EXCLUDED.athlete_id,
        access_token   = EXCLUDED.access_token,
        refresh_token  = EXCLUDED.refresh_token,
        expires_at     = EXCLUDED.expires_at,
        last_synced_at = NULL
  `;
}

type Connection = {
  access_token: string;
  refresh_token: string;
  expired: boolean;
  due: boolean; // last sync was long enough ago
};

async function getConnection(memberId: string): Promise<Connection | null> {
  const [row] = await sql<Connection[]>`
    SELECT access_token,
           refresh_token,
           expires_at < now() + INTERVAL '1 minute' AS expired,
           (last_synced_at IS NULL
            OR last_synced_at < now() - make_interval(mins => ${SYNC_EVERY_MINUTES})) AS due
    FROM public.strava_connections
    WHERE profile_id = ${memberId}
  `;
  return row ?? null;
}

// Access tokens last 6 hours. When one has expired, swap the refresh token for a new pair.
async function freshAccessToken(memberId: string, c: Connection, signal?: AbortSignal): Promise<string> {
  if (!c.expired) return c.access_token;
  const t = await tokenRequest({ refresh_token: c.refresh_token, grant_type: "refresh_token" }, signal);
  await sql`
    UPDATE public.strava_connections
    SET access_token = ${t.access_token},
        refresh_token = ${t.refresh_token},
        expires_at = to_timestamp(${t.expires_at})
    WHERE profile_id = ${memberId}
  `;
  return t.access_token;
}

type StravaActivity = {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string; // "2026-11-17T06:30:00Z" (local clock time, despite the Z)
  distance: number; // meters
  moving_time: number; // seconds
  total_elevation_gain?: number; // meters climbed
  average_heartrate?: number; // beats per minute, when a heart rate monitor was worn
  map?: { summary_polyline?: string | null }; // the route, encoded (empty for indoor activities)
  suffer_score?: number | null; // Strava's "Relative Effort" (needs heart rate)
  start_latlng?: [number, number] | []; // where it started (empty for indoor activities)
};

// One Strava activity -> one strava_activities row.
function toRow(a: StravaActivity, memberId: string) {
  return {
    id: a.id,
    profile_id: memberId,
    name: (a.name || a.sport_type).slice(0, 200),
    sport_type: a.sport_type,
    activity_date: a.start_date_local.slice(0, 10),
    distance_m: Math.max(0, Math.round((a.distance ?? 0) * 10) / 10),
    moving_time_s: Math.max(0, Math.round(a.moving_time ?? 0)),
    elevation_gain_m: a.total_elevation_gain != null ? Math.max(0, Math.round(a.total_elevation_gain * 10) / 10) : null,
    start_time: /^\d\d:\d\d:\d\d$/.test(a.start_date_local.slice(11, 19)) ? a.start_date_local.slice(11, 19) : null,
    average_heartrate: a.average_heartrate && a.average_heartrate > 0 ? Math.round(a.average_heartrate * 10) / 10 : null,
    summary_polyline: a.map?.summary_polyline || null,
    suffer_score: a.suffer_score != null && a.suffer_score >= 0 ? Math.round(a.suffer_score) : null,
    start_lat: a.start_latlng?.length === 2 ? Math.round(a.start_latlng[0] * 1e5) / 1e5 : null,
    start_lng: a.start_latlng?.length === 2 ? Math.round(a.start_latlng[1] * 1e5) / 1e5 : null,
  };
}

export type SyncResult = { imported: number; checkedIn: number } | null;

// Steps 2 and 3. Skips quietly when not connected or synced recently (unless force).
// `signal`: an overall deadline for the Strava part (Today and Journey pass a short one, so a
// slow Strava is skipped instead of making the page wait). The database writes only start once
// Strava has answered, and the caller awaits the whole sync, so nothing overlaps other queries.
export async function syncStrava(me: CurrentMember, force = false, signal?: AbortSignal): Promise<SyncResult> {
  if (!stravaConfigured()) return null;
  const c = await getConnection(me.id);
  if (!c || (!c.due && !force)) return null;

  const token = await freshAccessToken(me.id, c, signal);

  // This month's activities (Strava counts as proof, so it can fill in missed days this month).
  const after = Math.floor(new Date(`${me.month}T00:00:00Z`).getTime() / 1000) - 14 * 3600;
  const res = await fetch(`${STRAVA}/api/v3/athlete/activities?after=${after}&per_page=100`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: deadline(signal),
  });
  if (!res.ok) throw new Error(`Strava activities request failed (${res.status})`);
  const activities = (await res.json()) as StravaActivity[];

  const rows = activities.map((a) => toRow(a, me.id)).filter((r) => r.activity_date >= me.month);

  let imported = 0;
  let checkedIn = 0;
  let newIds: string[] = [];
  await sql.begin(async (tx) => {
    // An activity imported before keeps its row: ON CONFLICT only fills in the detail
    // columns (so activities saved before those columns existed get them on the next sync).
    // is_new is true only for rows this statement inserted (xmax = 0 means "never updated"),
    // so an activity is only ever turned into a check-in once; undoing that check-in sticks.
    let inserted: { id: string }[] = [];
    if (rows.length > 0) {
      // tx(rows) expands to (id, profile_id, name, ...) VALUES (...), (...): one row per activity.
      const saved = await tx<{ id: string; is_new: boolean }[]>`
        INSERT INTO public.strava_activities ${tx(rows)}
        ON CONFLICT (id) DO UPDATE
        SET elevation_gain_m  = EXCLUDED.elevation_gain_m,
            start_time        = EXCLUDED.start_time,
            average_heartrate = EXCLUDED.average_heartrate,
            summary_polyline  = EXCLUDED.summary_polyline,
            suffer_score      = EXCLUDED.suffer_score,
            start_lat         = EXCLUDED.start_lat,
            start_lng         = EXCLUDED.start_lng
        RETURNING id, (xmax = 0) AS is_new
      `;
      inserted = saved.filter((r) => r.is_new);
    }
    imported = inserted.length;
    newIds = inserted.map((r) => r.id);

    if (inserted.length > 0) {
      const ids = inserted.map((r) => r.id);
      // Match each new activity to the owner's goals. 'Run' also matches TrailRun and VirtualRun,
      // 'Ride' matches VirtualRide, GravelRide, and so on (they end in the same word).
      // One activity checks in at most one goal (UNIQUE strava_activity_id), and one goal gets at
      // most one check-in per day (UNIQUE goal_id, checkin_date). ON CONFLICT DO NOTHING skips both.
      const created = await tx`
        INSERT INTO public.checkins (goal_id, checkin_date, strava_activity_id)
        SELECT DISTINCT ON (g.id, a.activity_date)
               g.id, a.activity_date, a.id
        FROM public.strava_activities a
        JOIN public.goals g ON g.user_id = a.profile_id
        WHERE a.id IN ${tx(ids)}
          AND g.strava_sport_type IS NOT NULL
          AND (g.strava_sport_type = 'Any' OR a.sport_type LIKE '%' || g.strava_sport_type)
          AND a.activity_date >= g.start_date
          AND (g.end_date IS NULL OR a.activity_date <= g.end_date)
          AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp   -- not while the goal was paused
                          WHERE gp.goal_id = g.id
                            AND gp.paused_on <= a.activity_date
                            AND (gp.resumed_on IS NULL OR gp.resumed_on > a.activity_date))
        ORDER BY g.id, a.activity_date, a.id
        ON CONFLICT DO NOTHING
        RETURNING id
      `;
      checkedIn = created.length;
    }

    await tx`
      UPDATE public.strava_connections SET last_synced_at = now() WHERE profile_id = ${me.id}
    `;
  });
  // New runs: read their fastest mile and 5K for the speed medallions (sql/24). Never fails the sync.
  if (newIds.length > 0) {
    await fetchBestEfforts(me.id, token, { ids: newIds, limit: 5 }).catch((err) =>
      console.error("Strava best efforts failed:", err),
    );
  }
  return { imported, checkedIn };
}

// ------------------------------------------------------------
// Best efforts: the fastest mile and 5K inside a run (sql/24)
// ------------------------------------------------------------
// Only Strava's single-activity endpoint has them, one request per run. New runs are read as they
// sync. Older runs are read a few per person each night (backfillBestEfforts), fastest pace first,
// so the runs most likely to hold a best mile are read on night one.
class RateLimited extends Error {}

async function fetchBestEfforts(
  memberId: string,
  token: string,
  { ids, limit }: { ids?: string[]; limit: number },
): Promise<number> {
  const runs = await sql<{ id: string }[]>`
    SELECT a.id::text AS id
    FROM public.strava_activities a
    WHERE a.profile_id = ${memberId}
      AND a.sport_type LIKE '%Run'
      AND a.distance_m >= 1600
      AND a.efforts_checked_at IS NULL
      AND (${ids ?? null}::bigint[] IS NULL OR a.id = ANY(${ids ?? null}::bigint[]))
    ORDER BY a.moving_time_s / NULLIF(a.distance_m, 0)
    LIMIT ${limit}
  `;
  let read = 0;
  for (const r of runs) {
    const res = await fetch(`${STRAVA}/api/v3/activities/${r.id}?include_all_efforts=false`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: deadline(),
    });
    if (res.status === 429) throw new RateLimited("Strava request limit reached");
    if (res.ok) {
      const detail = (await res.json()) as { best_efforts?: { name: string; elapsed_time: number }[] };
      const efforts = (detail.best_efforts ?? [])
        .filter((e) => e.name && e.elapsed_time > 0)
        .map((e) => ({ activity_id: r.id, name: e.name.slice(0, 40), elapsed_s: Math.round(e.elapsed_time) }));
      if (efforts.length > 0) {
        await sql`
          INSERT INTO public.strava_best_efforts ${sql(efforts)}
          ON CONFLICT (activity_id, name) DO UPDATE SET elapsed_s = EXCLUDED.elapsed_s
        `;
      }
    } else if (res.status !== 404) {
      // Anything else (a Strava outage, an expired token): try this run again another night.
      throw new Error(`Strava activity request failed (${res.status})`);
    }
    // Read (or gone on Strava): don't ask again.
    await sql`UPDATE public.strava_activities SET efforts_checked_at = now() WHERE id = ${r.id}`;
    read++;
  }
  return read;
}

// The nightly part: a few older runs per connected person, stopping at Strava's request limit
// (100 reads per 15 minutes for the whole app) or when the time budget runs out.
export async function backfillBestEfforts(perPerson = 10, budgetMs = 30_000): Promise<number> {
  const started = Date.now();
  const people = await sql<{ id: string }[]>`
    SELECT sc.profile_id AS id
    FROM public.strava_connections sc
    WHERE EXISTS (SELECT 1 FROM public.strava_activities a
                  WHERE a.profile_id = sc.profile_id AND a.sport_type LIKE '%Run'
                    AND a.distance_m >= ${1600} AND a.efforts_checked_at IS NULL)
  `;
  let total = 0;
  for (const p of people) {
    if (Date.now() - started > budgetMs) break;
    try {
      const c = await getConnection(p.id);
      if (!c) continue;
      total += await fetchBestEfforts(p.id, await freshAccessToken(p.id, c), { limit: perPerson });
    } catch (err) {
      if (err instanceof RateLimited) break;
      console.error("Best efforts backfill failed for one person:", err);
    }
  }
  return total;
}

// Step 4: the past year, for the Volume page. Saves activities from the 12 months BEFORE this
// month (this month belongs to the normal sync, which also makes the check-ins).
// It only fills strava_activities: no check-ins, so past months on the Leaderboard never change.
// Strava returns up to 200 activities per page; we read pages until one comes back short.
const HISTORY_PAGE_SIZE = 200;
const HISTORY_MAX_PAGES = 15; // 3,000 activities: far more than a year of training

export async function importStravaHistory(me: CurrentMember): Promise<number | null> {
  if (!stravaConfigured()) return null;
  const c = await getConnection(me.id);
  if (!c) return null;
  const token = await freshAccessToken(me.id, c);

  // Seconds since 1970, with 14 hours of slack either side for time zones (same as the sync).
  const monthStart = Math.floor(new Date(`${me.month}T00:00:00Z`).getTime() / 1000);
  const before = monthStart + 14 * 3600;
  const after = Math.floor(new Date(`${me.today}T00:00:00Z`).getTime() / 1000) - 366 * 86400 - 14 * 3600;

  let imported = 0;
  for (let page = 1; page <= HISTORY_MAX_PAGES; page++) {
    const res = await fetch(
      `${STRAVA}/api/v3/athlete/activities?after=${after}&before=${before}&per_page=${HISTORY_PAGE_SIZE}&page=${page}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: deadline() },
    );
    if (!res.ok) throw new Error(`Strava activities request failed (${res.status})`);
    const activities = (await res.json()) as StravaActivity[];

    const rows = activities.map((a) => toRow(a, me.id)).filter((r) => r.activity_date < me.month);
    if (rows.length > 0) {
      // Tapping the button twice is harmless: an activity saved before is not added again,
      // only its detail columns are filled in. Only new rows are counted.
      const saved = await sql<{ is_new: boolean }[]>`
        INSERT INTO public.strava_activities ${sql(rows)}
        ON CONFLICT (id) DO UPDATE
        SET elevation_gain_m  = EXCLUDED.elevation_gain_m,
            start_time        = EXCLUDED.start_time,
            average_heartrate = EXCLUDED.average_heartrate,
            summary_polyline  = EXCLUDED.summary_polyline,
            suffer_score      = EXCLUDED.suffer_score,
            start_lat         = EXCLUDED.start_lat,
            start_lng         = EXCLUDED.start_lng
        RETURNING (xmax = 0) AS is_new
      `;
      imported += saved.filter((r) => r.is_new).length;
    }
    if (activities.length < HISTORY_PAGE_SIZE) break; // last page
  }
  return imported;
}

// Admin only (the action checks the role): do steps 2 to 4 for every connected person in the
// family, so the Volume page is complete without each person opening the app themselves.
// It is exactly what each person's own "Sync now" and "Import my past year" would do, using
// the tokens they stored when they connected. One person failing (say they revoked access on
// strava.com) doesn't stop the others; their name comes back in "failed".
//
// history = false skips step 4 (the past year): the refresh button on the Family pulse only
// needs this month's activities and the check-ins they make, so it stays quick.
//
// cooldownSeconds leaves out anyone whose Strava was synced that recently (by this button, by
// their own "Sync now", or by opening the app), so tapping the button again and again doesn't
// spend the app's Strava request limit. They are counted in "fresh".
export type FamilySyncResult = { people: number; fresh: number; imported: number; checkedIn: number; failed: string[] };

export async function syncFamilyStrava(
  familyId: string,
  { history = true, cooldownSeconds = 0 }: { history?: boolean; cooldownSeconds?: number } = {},
): Promise<FamilySyncResult> {
  // Each connected person, with "today" and "this month" in their own time zone
  // (the same columns getCurrentMember returns for the logged-in person).
  const connected = await sql<(CurrentMember & { fresh: boolean })[]>`
    SELECT p.id,
           p.full_name,
           p.role,
           p.family_id,
           f.name AS family_name,
           p.timezone,
           (now() AT TIME ZONE p.timezone)::date::text                    AS today,
           ((now() AT TIME ZONE p.timezone)::date - 1)::text              AS yesterday,
           date_trunc('month', now() AT TIME ZONE p.timezone)::date::text AS month,
           COALESCE(sc.last_synced_at > now() - make_interval(secs => ${cooldownSeconds}), false) AS fresh
    FROM public.profiles p
    JOIN public.families f            ON f.id = p.family_id
    JOIN public.strava_connections sc ON sc.profile_id = p.id
    WHERE p.family_id = ${familyId}
    ORDER BY p.full_name
  `;
  const members = connected.filter((m) => !m.fresh);
  // All at once, not one after another, so seven people take a few seconds, not thirty.
  const results = await Promise.allSettled(
    members.map(async (m) => {
      const synced = await syncStrava(m, true);
      const past = history ? await importStravaHistory(m) : 0;
      return { imported: (synced?.imported ?? 0) + (past ?? 0), checkedIn: synced?.checkedIn ?? 0 };
    }),
  );
  const out: FamilySyncResult = {
    people: connected.length,
    fresh: connected.length - members.length,
    imported: 0,
    checkedIn: 0,
    failed: [],
  };
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      out.imported += r.value.imported;
      out.checkedIn += r.value.checkedIn;
    } else {
      console.error(`Strava sync failed for ${members[i].full_name}:`, r.reason);
      out.failed.push(members[i].full_name);
    }
  });
  return out;
}

// When a goal is linked to Strava (or created already linked), check it in for this month's
// activities that were imported earlier and haven't counted for anything yet.
// Same matching rules as the sync; NOT EXISTS skips activities that already made a check-in.
// "This month" is checked in the query: the Volume page's history import also saves older
// activities, and those must never check in a past month.
export async function matchGoalToStrava(memberId: string, goalId: string): Promise<number> {
  const created = await sql`
    INSERT INTO public.checkins (goal_id, checkin_date, strava_activity_id)
    SELECT DISTINCT ON (a.activity_date)
           g.id, a.activity_date, a.id
    FROM public.goals g
    JOIN public.profiles p ON p.id = g.user_id
    JOIN public.strava_activities a ON a.profile_id = g.user_id
    WHERE g.id = ${goalId}
      AND g.user_id = ${memberId}
      AND a.activity_date >= date_trunc('month', now() AT TIME ZONE p.timezone)::date
      AND g.strava_sport_type IS NOT NULL
      AND (g.strava_sport_type = 'Any' OR a.sport_type LIKE '%' || g.strava_sport_type)
      AND a.activity_date >= g.start_date
      AND (g.end_date IS NULL OR a.activity_date <= g.end_date)
      AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp   -- not while the goal was paused
                      WHERE gp.goal_id = g.id
                        AND gp.paused_on <= a.activity_date
                        AND (gp.resumed_on IS NULL OR gp.resumed_on > a.activity_date))
      AND NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.strava_activity_id = a.id)
    ORDER BY a.activity_date, a.id
    ON CONFLICT DO NOTHING
    RETURNING id
  `;
  return created.length;
}

// Disconnect: tell Strava to revoke access, then forget the tokens and imported activities.
// Check-ins made from Strava stay (their strava_activity_id becomes NULL via ON DELETE SET NULL).
export async function disconnectStrava(memberId: string): Promise<void> {
  const c = await getConnection(memberId);
  if (c) {
    await fetch(`${STRAVA}/oauth/deauthorize`, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.access_token}` },
      cache: "no-store",
      signal: deadline(),
    }).catch(() => undefined); // already revoked on Strava's side is fine
  }
  await sql.begin(async (tx) => {
    await tx`DELETE FROM public.strava_activities WHERE profile_id = ${memberId}`;
    await tx`DELETE FROM public.strava_connections WHERE profile_id = ${memberId}`;
  });
}

// ------------------------------------------------------------
// Webhooks: Strava tells us when something changes, so new workouts arrive (and check in their
// goals) within seconds, even if nobody opens the app. Set up once with
// scripts/strava-webhook.mjs (README, Strava webhooks). The route is app/api/strava/webhook.
// ------------------------------------------------------------

// The family member behind a Strava athlete id, with "today" and "this month" in their time zone
// (the same columns getCurrentMember returns). recent = synced in the last 20 seconds, so a burst
// of events for one upload (create, then a title edit) costs one Strava call, not three.
async function memberForAthlete(athleteId: number) {
  const [row] = await sql<(CurrentMember & { recent: boolean })[]>`
    SELECT p.id,
           p.full_name,
           p.role,
           p.family_id,
           f.name AS family_name,
           p.timezone,
           (now() AT TIME ZONE p.timezone)::date::text                    AS today,
           ((now() AT TIME ZONE p.timezone)::date - 1)::text              AS yesterday,
           date_trunc('month', now() AT TIME ZONE p.timezone)::date::text AS month,
           COALESCE(sc.last_synced_at > now() - INTERVAL '20 seconds', false) AS recent
    FROM public.strava_connections sc
    JOIN public.profiles p ON p.id = sc.profile_id
    JOIN public.families f ON f.id = p.family_id
    WHERE sc.athlete_id = ${athleteId}
  `;
  return row ?? null;
}

// One event, as Strava sends it:
// { object_type: "activity" | "athlete", object_id, aspect_type: "create" | "update" | "delete",
//   owner_id (athlete id), subscription_id, event_time, updates: { title?, type?, private?, authorized? } }
export type StravaWebhookEvent = {
  object_type: string;
  object_id: number;
  aspect_type: string;
  owner_id: number;
  subscription_id: number;
  event_time: number;
  updates?: Record<string, string>;
};

export async function handleStravaEvent(e: StravaWebhookEvent): Promise<string> {
  const member = await memberForAthlete(e.owner_id);
  if (!member) return "unknown athlete";

  // The person removed the app on strava.com: forget their tokens and activities, as
  // Disconnect does. Their check-ins stay.
  if (e.object_type === "athlete" && e.updates?.authorized === "false") {
    await sql.begin(async (tx) => {
      await tx`DELETE FROM public.strava_activities WHERE profile_id = ${member.id}`;
      await tx`DELETE FROM public.strava_connections WHERE profile_id = ${member.id}`;
    });
    return "deauthorized";
  }
  if (e.object_type !== "activity") return "ignored";

  // Deleted on Strava: delete it here too. A check-in it made stays (strava_activity_id becomes
  // NULL), the same as Disconnect, so the month's record doesn't change behind anyone's back.
  if (e.aspect_type === "delete") {
    await sql`DELETE FROM public.strava_activities WHERE id = ${e.object_id} AND profile_id = ${member.id}`;
    return "deleted";
  }

  // Created or edited: run the normal sync for this person. It reads this month's activities in
  // one call, saves the new ones, and checks in matching goals (same rules as opening Today).
  if (member.recent) return "recent";
  const r = await syncStrava(member, true);
  return `synced ${r?.imported ?? 0} new, ${r?.checkedIn ?? 0} check-ins`;
}

// Every connected person in every family, for the nightly safety sync (app/api/cron/strava).
// It catches anything a webhook missed. Anyone synced in the last 6 hours is skipped.
export async function syncAllFamilies(): Promise<FamilySyncResult[]> {
  const families = await sql<{ family_id: string }[]>`
    SELECT DISTINCT p.family_id
    FROM public.strava_connections sc
    JOIN public.profiles p ON p.id = sc.profile_id
    WHERE (p.family_id IS NOT NULL) = ${true}
  `;
  const out: FamilySyncResult[] = [];
  for (const f of families) {
    out.push(await syncFamilyStrava(f.family_id, { history: false, cooldownSeconds: 6 * 3600 }));
  }
  return out;
}
