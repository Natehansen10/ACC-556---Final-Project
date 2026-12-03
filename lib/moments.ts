import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// Races and big days, milestones, and earned celebrations (sql/22).
//
// How a milestone gets earned: every time someone opens Today, earnMilestones() reads the family's
// totals (lifetime miles, longest run, reps, streaks, race results, personal milestones), compares
// them with the lines below, and inserts any newly crossed ones. Nothing runs in the background.
// The celebration then plays for that person the next time they open Today (seen_at IS NULL).

// The distance sports, the same rule as Volume and the Journey: runs, rides, walks, and hikes.
const DISTANCE = `(a.sport_type LIKE '%Run' OR a.sport_type LIKE '%Ride' OR a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike')`;
const M_PER_MI = 1609.344;
const n = (x: number) => Math.round(x).toLocaleString("en-US");

// ------------------------------------------------------------
// The built-in lines
// ------------------------------------------------------------
// tier: small = a toast; big = the full-screen moment. Too many big ones make them cheap.
type Line = { at: number; tier: "small" | "big" };
const LIFETIME_MILES: Line[] = [
  { at: 100, tier: "small" },
  { at: 250, tier: "small" },
  { at: 500, tier: "big" },
  { at: 1000, tier: "big" },
  { at: 2500, tier: "big" },
  { at: 5000, tier: "big" },
  { at: 10000, tier: "big" },
];
const LONGEST_RUN: { at: number; label: string; detail: string }[] = [
  { at: 10, label: "First 10-mile run", detail: "Double digits." },
  { at: 13.1, label: "Half marathon distance", detail: "13.1 miles in one go." },
  { at: 26.2, label: "Marathon distance", detail: "26.2 miles. Legend." },
];
const REPS: Line[] = [
  { at: 1000, tier: "small" },
  { at: 10000, tier: "big" },
  { at: 100000, tier: "big" },
];
const STREAK: Line[] = [
  { at: 7, tier: "small" },
  { at: 30, tier: "big" },
  { at: 100, tier: "big" },
];

// A fun line for a mileage number, using places the family knows.
function milesLine(mi: number): string {
  if (mi >= 2800) return `That's coast to coast, ${(mi / 2800).toFixed(1).replace(/\.0$/, "")} times over.`;
  if (mi >= 690) return `That's farther than Provo to Los Angeles (690 miles), ${(mi / 690).toFixed(1).replace(/\.0$/, "")} times.`;
  if (mi >= 90) return `That's Provo to Salt Lake and back, ${Math.floor(mi / 90)} times.`;
  return `That's Provo to Salt Lake, ${Math.floor(mi / 45)} times.`;
}

type Earned = { user_id: string; code: string; label: string; detail: string | null; tier: "small" | "big"; value: number };

// ------------------------------------------------------------
// Earning: check everyone in the family, insert what's new
// ------------------------------------------------------------
export async function earnMilestones(familyId: string): Promise<void> {
  const [people, miles, reps, streaks, races, personal, inits] = await Promise.all([
    sql<{ id: string }[]>`SELECT id FROM public.profiles WHERE family_id = ${familyId}`,
    sql<{ user_id: string; miles: number; longest_run: number }[]>`
      SELECT a.profile_id AS user_id,
             (COALESCE(SUM(a.distance_m) FILTER (WHERE ${sql.unsafe(DISTANCE)}), 0) / ${M_PER_MI})::float8 AS miles,
             (COALESCE(MAX(a.distance_m) FILTER (WHERE a.sport_type LIKE '%Run'), 0) / ${M_PER_MI})::float8 AS longest_run
      FROM public.strava_activities a
      JOIN public.profiles p ON p.id = a.profile_id
      WHERE p.family_id = ${familyId}
      GROUP BY a.profile_id
    `,
    // Lifetime reps per unit ("pushups"), across all of a person's count goals with that unit.
    sql<{ user_id: string; unit: string; total: number }[]>`
      SELECT g.user_id, lower(COALESCE(NULLIF(g.unit, ''), 'reps')) AS unit, SUM(s.amount)::float8 AS total
      FROM public.goal_sets s
      JOIN public.goals g    ON g.id = s.goal_id
      JOIN public.profiles p ON p.id = g.user_id
      WHERE p.family_id = ${familyId}
      GROUP BY g.user_id, 2
    `,
    // Longest streak ever on any one goal: days in a row with a check-in. Gaps and islands:
    // checkin_date minus its row number is the same for every day of one unbroken run.
    sql<{ user_id: string; best: number }[]>`
      SELECT user_id, MAX(len)::int AS best
      FROM (
          SELECT g.user_id, COUNT(*) AS len
          FROM (SELECT c.goal_id, c.checkin_date,
                       c.checkin_date - (ROW_NUMBER() OVER (PARTITION BY c.goal_id ORDER BY c.checkin_date))::int AS island
                FROM public.checkins c) x
          JOIN public.goals g    ON g.id = x.goal_id
          JOIN public.profiles p ON p.id = g.user_id
          WHERE p.family_id = ${familyId}
          GROUP BY g.user_id, x.goal_id, x.island
      ) runs
      GROUP BY user_id
    `,
    sql<{ user_id: string; event_id: string; title: string; result_seconds: number }[]>`
      SELECT ep.user_id, e.id AS event_id, e.title, ep.result_seconds
      FROM public.event_people ep
      JOIN public.events e ON e.id = ep.event_id
      WHERE e.family_id = ${familyId} AND ep.result_seconds IS NOT NULL
    `,
    getPersonalMilestoneRows(familyId),
    sql<{ user_id: string }[]>`
      SELECT em.user_id FROM public.earned_milestones em
      JOIN public.profiles p ON p.id = em.user_id
      WHERE p.family_id = ${familyId} AND em.code = '_init'
    `,
  ]);

  const met: Earned[] = [];
  for (const m of miles) {
    for (const l of LIFETIME_MILES) {
      if (m.miles >= l.at) {
        met.push({ user_id: m.user_id, code: `miles:${l.at}`, label: `${n(l.at)} miles`, detail: milesLine(l.at), tier: l.tier, value: m.miles });
      }
    }
    for (const l of LONGEST_RUN) {
      if (m.longest_run >= l.at) {
        met.push({ user_id: m.user_id, code: `run:${l.at}`, label: l.label, detail: l.detail, tier: "big", value: m.longest_run });
      }
    }
  }
  for (const r of reps) {
    for (const l of REPS) {
      if (r.total >= l.at) {
        met.push({ user_id: r.user_id, code: `reps:${r.unit}:${l.at}`, label: `${n(l.at)} ${r.unit}`, detail: "Every single one counted.", tier: l.tier, value: r.total });
      }
    }
  }
  for (const s of streaks) {
    for (const l of STREAK) {
      if (s.best >= l.at) {
        met.push({ user_id: s.user_id, code: `streak:${l.at}`, label: `${l.at} days in a row`, detail: l.at >= 30 ? "A habit now." : "A full week, no gaps.", tier: l.tier, value: s.best });
      }
    }
  }
  for (const r of races) {
    met.push({ user_id: r.user_id, code: `race:${r.event_id}`, label: `Finished ${r.title}`, detail: `Time: ${formatSeconds(r.result_seconds)}`, tier: "big", value: r.result_seconds });
  }
  for (const p of personal) {
    if (p.progress >= Number(p.target)) {
      met.push({ user_id: p.user_id, code: `pm:${p.id}`, label: p.title, detail: `${n(Number(p.target))} ${p.metric === "miles" ? "miles" : p.unit}. Done.`, tier: "big", value: p.progress });
    }
  }

  // The first check for a person marks everything they had ALREADY earned as backfill and seen,
  // so day one doesn't fire a dozen celebrations. '_init' remembers that it happened.
  const initialized = new Set(inits.map((r) => r.user_id));
  const fresh = people.filter((p) => !initialized.has(p.id)).map((p) => p.id);
  const rows = [
    ...met.map((m) => ({ ...m, backfill: !initialized.has(m.user_id) })),
    ...fresh.map((id) => ({ user_id: id, code: "_init", label: "init", detail: null, tier: "small" as const, value: 0, backfill: true })),
  ];
  if (rows.length === 0) return;
  await sql`
    INSERT INTO public.earned_milestones (user_id, code, label, detail, tier, value, backfill, seen_at)
    SELECT x.user_id, x.code, x.label, x.detail, x.tier, x.value, x.backfill,
           CASE WHEN x.backfill THEN now() END
    FROM json_to_recordset(${sql.json(rows)}::json)
         AS x(user_id uuid, code text, label text, detail text, tier text, value numeric, backfill boolean)
    ON CONFLICT (user_id, code) DO NOTHING
  `;
}

export function formatSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

// ------------------------------------------------------------
// Celebrations and the trophy case
// ------------------------------------------------------------
export type EarnedMilestone = {
  user_id: string;
  first_name: string;
  code: string;
  label: string;
  detail: string | null;
  tier: "small" | "big";
  earned_at: string; // "Dec 2"
};

// Yours, not celebrated yet, biggest first.
export async function getMyUncelebrated(meId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    SELECT em.user_id, split_part(p.full_name, ' ', 1) AS first_name, em.code, em.label, em.detail, em.tier,
           to_char(em.earned_at AT TIME ZONE p.timezone, 'Mon FMDD') AS earned_at
    FROM public.earned_milestones em
    JOIN public.profiles p ON p.id = em.user_id
    WHERE em.user_id = ${meId} AND em.seen_at IS NULL AND em.code <> '_init'
    ORDER BY (em.tier = 'big') DESC, em.value DESC
  `;
}

// The family's new milestones (last 3 days), for the "Mom hit 1,000 miles" line on Today.
export async function getFamilyMoments(familyId: string, meId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    SELECT em.user_id, split_part(p.full_name, ' ', 1) AS first_name, em.code, em.label, em.detail, em.tier,
           to_char(em.earned_at AT TIME ZONE p.timezone, 'Mon FMDD') AS earned_at
    FROM public.earned_milestones em
    JOIN public.profiles p ON p.id = em.user_id
    WHERE p.family_id = ${familyId}
      AND em.user_id <> ${meId}
      AND NOT em.backfill
      AND em.code <> '_init'
      AND em.earned_at > now() - INTERVAL '3 days'
    ORDER BY em.earned_at DESC
    LIMIT 5
  `;
}

export async function getTrophies(userId: string, familyId: string): Promise<EarnedMilestone[]> {
  await connection();
  return sql<EarnedMilestone[]>`
    SELECT em.user_id, split_part(p.full_name, ' ', 1) AS first_name, em.code, em.label, em.detail, em.tier,
           to_char(em.earned_at AT TIME ZONE p.timezone, 'Mon FMDD, YYYY') AS earned_at
    FROM public.earned_milestones em
    JOIN public.profiles p ON p.id = em.user_id
    WHERE em.user_id = ${userId} AND p.family_id = ${familyId} AND em.code <> '_init'
    ORDER BY (em.tier = 'big') DESC, em.earned_at DESC, em.value DESC
  `;
}

// ------------------------------------------------------------
// Personal milestones ("1,000 miles this year")
// ------------------------------------------------------------
export type PersonalMilestone = {
  id: string;
  user_id: string;
  title: string;
  metric: "miles" | "reps";
  sport: string | null;
  unit: string | null;
  target: number;
  start_date: string;
  target_date: string | null;
  progress: number;
  done: boolean;
  days_in: number; // days since start, at least 1
};

async function getPersonalMilestoneRows(familyId: string, userId?: string) {
  return sql<PersonalMilestone[]>`
    SELECT pm.id, pm.user_id, pm.title, pm.metric, pm.sport, pm.unit, pm.target::float8 AS target,
           pm.start_date::text, pm.target_date::text,
           (CASE WHEN pm.metric = 'miles' THEN
                (SELECT COALESCE(SUM(a.distance_m), 0) / ${M_PER_MI}
                 FROM public.strava_activities a
                 WHERE a.profile_id = pm.user_id
                   AND a.activity_date >= pm.start_date
                   AND (CASE pm.sport WHEN 'Run'  THEN a.sport_type LIKE '%Run'
                                      WHEN 'Ride' THEN a.sport_type LIKE '%Ride'
                                      WHEN 'Walk' THEN a.sport_type LIKE '%Walk' OR a.sport_type = 'Hike'
                                      ELSE ${sql.unsafe(DISTANCE)} END))
            ELSE
                (SELECT COALESCE(SUM(s.amount), 0)
                 FROM public.goal_sets s JOIN public.goals g ON g.id = s.goal_id
                 WHERE g.user_id = pm.user_id
                   AND lower(COALESCE(NULLIF(g.unit, ''), 'reps')) = lower(pm.unit)
                   AND s.set_date >= pm.start_date)
            END)::float8 AS progress,
           EXISTS (SELECT 1 FROM public.earned_milestones em
                   WHERE em.user_id = pm.user_id AND em.code = 'pm:' || pm.id) AS done,
           GREATEST(CURRENT_DATE - pm.start_date + 1, 1)::int AS days_in
    FROM public.personal_milestones pm
    JOIN public.profiles p ON p.id = pm.user_id
    WHERE p.family_id = ${familyId}
      AND (${userId ?? null}::uuid IS NULL OR pm.user_id = ${userId ?? null}::uuid)
    ORDER BY pm.created_at
  `;
}

export async function getPersonalMilestones(familyId: string, userId?: string): Promise<PersonalMilestone[]> {
  await connection();
  return getPersonalMilestoneRows(familyId, userId);
}

// "At your pace, about Feb 14": the average per day since the start, carried forward.
// Needs a week of history first, so one big day doesn't promise a silly date.
export function projectedDate(m: PersonalMilestone, today: string): string | null {
  if (m.progress <= 0 || m.progress >= m.target || m.days_in < 7) return null;
  const perDay = m.progress / m.days_in;
  const days = Math.ceil((m.target - m.progress) / perDay);
  if (days > 3650) return null;
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

// ------------------------------------------------------------
// Races and big days
// ------------------------------------------------------------
export type FamilyEvent = {
  id: string;
  title: string;
  kind: string;
  event_date: string;
  start_time: string | null; // "07:00"
  location: string | null;
  distance_mi: number | null;
  link: string | null;
  created_by: string | null;
  days_away: number; // negative once it's past
  people: { id: string; full_name: string; avatar_url: string | null; result_seconds: number | null; result_note: string | null }[];
  in: boolean; // the viewer is in
  my_result: number | null;
};

const EVENT_SELECT = (meId: string, today: string) => sql`
  SELECT e.id, e.title, e.kind, e.event_date::text, to_char(e.start_time, 'HH24:MI') AS start_time,
         e.location, e.distance_mi::float8 AS distance_mi, e.link, e.created_by,
         (e.event_date - ${today}::date)::int AS days_away,
         COALESCE((SELECT json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
                                                     'result_seconds', ep.result_seconds, 'result_note', ep.result_note)
                                   ORDER BY ep.result_seconds NULLS LAST, ep.joined_at)
                   FROM public.event_people ep JOIN public.profiles p ON p.id = ep.user_id
                   WHERE ep.event_id = e.id), '[]') AS people,
         EXISTS (SELECT 1 FROM public.event_people ep WHERE ep.event_id = e.id AND ep.user_id = ${meId}) AS "in",
         (SELECT ep.result_seconds FROM public.event_people ep WHERE ep.event_id = e.id AND ep.user_id = ${meId}) AS my_result
  FROM public.events e
`;

// Upcoming big days, plus the last 60 days (for results), soonest first.
export async function getFamilyEvents(familyId: string, meId: string, today: string): Promise<FamilyEvent[]> {
  await connection();
  return sql<FamilyEvent[]>`
    ${EVENT_SELECT(meId, today)}
    WHERE e.family_id = ${familyId} AND e.event_date >= ${today}::date - 60
    ORDER BY (e.event_date < ${today}::date), CASE WHEN e.event_date >= ${today}::date THEN e.event_date END,
             e.event_date DESC
  `;
}

// The countdown on Today: your next big day, or one from the last 3 days that still needs your
// result ("How did it go?").
// starts_at_ms = when it starts (its start time, or 8 AM) on the viewer's clock, as epoch ms,
// so the phone can tick down the last 24 hours without knowing about timezones.
export async function getMyNextEvent(
  familyId: string,
  meId: string,
  today: string,
  timezone: string,
): Promise<(FamilyEvent & { starts_at_ms: number }) | null> {
  await connection();
  const [row] = await sql<(FamilyEvent & { starts_at_ms: number })[]>`
    SELECT x.*,
           (EXTRACT(EPOCH FROM ((x.event_date::date + COALESCE(x.start_time::time, '08:00'::time))
                                AT TIME ZONE ${timezone})) * 1000)::float8 AS starts_at_ms
    FROM (
      ${EVENT_SELECT(meId, today)}
      JOIN public.event_people mine ON mine.event_id = e.id AND mine.user_id = ${meId}
      WHERE e.family_id = ${familyId}
        AND (e.event_date >= ${today}::date
             OR (e.event_date >= ${today}::date - 3 AND mine.result_seconds IS NULL))
      ORDER BY e.event_date
      LIMIT 1
    ) x
  `;
  return row ?? null;
}

// The training line under a countdown: your Strava miles this week (Sunday through today).
export async function getMyMilesThisWeek(meId: string, sunday: string, today: string): Promise<number> {
  await connection();
  const [row] = await sql<{ miles: number }[]>`
    SELECT (COALESCE(SUM(a.distance_m), 0) / ${M_PER_MI})::float8 AS miles
    FROM public.strava_activities a
    WHERE a.profile_id = ${meId} AND a.activity_date BETWEEN ${sunday}::date AND ${today}::date
      AND ${sql.unsafe(DISTANCE)}
  `;
  return row?.miles ?? 0;
}
