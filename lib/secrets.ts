import "server-only";
import { sql } from "./db";
import { RATES, gameReady, payOnce } from "./tokens";

// Easter eggs (sql/26, secrets_found). Each pays 25 tokens once and joins the Secrets shelf on
// Play, where the ones not found yet show as silhouettes with a hint. Kept out of
// earned_milestones on purpose: secrets are game, medallions are real.

export const SECRETS: Record<string, { name: string; hint: string; line: string }> = {
  "early-bird": { name: "Early bird", hint: "Before the sun", line: "A workout started before 6 AM." },
  "night-owl": { name: "Night owl", hint: "After dark", line: "A workout started after 9 PM." },
  "perfect-week": { name: "Perfect week", hint: "Sunday to Saturday", line: "Every goal, every day, for a whole week." },
  "checkins-100": { name: "100 check-ins", hint: "Keep showing up", line: "Your 100th check-in." },
  "checkins-500": { name: "500 check-ins", hint: "Keep showing up", line: "Your 500th check-in." },
  "checkins-1000": { name: "1,000 check-ins", hint: "Keep showing up", line: "Your 1,000th check-in." },
  "full-moon": { name: "Full moon run", hint: "Look up", line: "Out under a full moon." },
  birthday: { name: "Birthday", hint: "Once a year", line: "The app knew what day it was." },
  cannon: { name: "Confetti cannon", hint: "Seven is lucky", line: "Seven taps on the family name." },
  konami: { name: "Shades on", hint: "An old code, on a keyboard", line: "Up, up, down, down, left, right, left, right, B, A." },
};
export const SECRET_ORDER = Object.keys(SECRETS);
export const CLIENT_SECRETS = ["cannon", "konami"];

// How far through the moon's cycle a date is (0 = new, 0.5 = full). A known new moon plus the
// average synodic month; good to within a day, which is all an easter egg needs.
export function moonPhase(day: string): number {
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  const t = Date.parse(`${day}T22:00:00Z`);
  const synodic = 29.530588853;
  const age = (((t - ref) / 86400_000) % synodic + synodic) % synodic;
  return age / synodic;
}
export const isFullMoon = (day: string) => Math.abs(moonPhase(day) - 0.5) < 0.034; // about a day either side

export type FoundSecret = { code: string; found_at: string; seen: boolean };

// Look for secrets in the real data and save any new ones (paying 25 each). Cheap: a few
// aggregate queries. Runs when you open Today or Play.
export async function findServerSecrets(userId: string, today: string): Promise<string[]> {
  if (!(await gameReady())) return [];
  const [facts] = await sql<{
    early: boolean; owl: boolean; checkins: number; birthday: string | null; evening_days: string[]; perfect: boolean;
  }[]>`
    SELECT
      EXISTS (SELECT 1 FROM public.strava_activities WHERE profile_id = ${userId} AND start_time < '06:00' AND start_time >= '03:00') AS early,
      EXISTS (SELECT 1 FROM public.strava_activities WHERE profile_id = ${userId} AND start_time >= '21:00') AS owl,
      (SELECT count(*)::int FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id WHERE g.user_id = ${userId}) AS checkins,
      (SELECT birthday_md FROM public.profiles WHERE id = ${userId}) AS birthday,
      COALESCE((SELECT array_agg(DISTINCT activity_date::text) FROM public.strava_activities
                WHERE profile_id = ${userId} AND (start_time >= '18:00' OR start_time < '05:00')), '{}') AS evening_days,
      EXISTS (
        SELECT 1 FROM (
          SELECT date_trunc('week', d.day + 1)::date AS wk, count(*) AS n
          FROM (SELECT DISTINCT c.checkin_date AS day
                FROM public.checkins c JOIN public.goals g ON g.id = c.goal_id
                WHERE g.user_id = ${userId}) d
          WHERE NOT EXISTS (
            SELECT 1 FROM public.goals g
            WHERE g.user_id = ${userId} AND g.start_date <= d.day AND (g.end_date IS NULL OR g.end_date >= d.day)
              AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp WHERE gp.goal_id = g.id AND gp.paused_on <= d.day
                              AND (gp.resumed_on IS NULL OR gp.resumed_on > d.day))
              AND NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.goal_id = g.id AND c.checkin_date = d.day))
          GROUP BY 1
        ) w WHERE w.n = 7
      ) AS perfect
  `;
  const want: string[] = [];
  if (facts.early) want.push("early-bird");
  if (facts.owl) want.push("night-owl");
  if (facts.perfect) want.push("perfect-week");
  for (const n of [100, 500, 1000]) if (facts.checkins >= n) want.push(`checkins-${n}`);
  if (facts.evening_days.some(isFullMoon)) want.push("full-moon");
  if (facts.birthday && facts.birthday === today.slice(5)) want.push("birthday");
  if (want.length === 0) return [];

  return sql.begin(async (tx) => {
    const fresh = await tx<{ code: string }[]>`
      INSERT INTO public.secrets_found (user_id, code)
      SELECT ${userId}, code FROM unnest(${want}::text[]) AS t(code)
      ON CONFLICT DO NOTHING
      RETURNING code
    `;
    for (const f of fresh) {
      await payOnce(tx, { userId, delta: RATES.secret, source: "secret", ref: f.code, day: today, note: `Secret: ${SECRETS[f.code]?.name ?? f.code}` });
    }
    return fresh.map((f) => f.code);
  });
}

export async function getSecrets(userId: string): Promise<FoundSecret[]> {
  if (!(await gameReady())) return [];
  return sql<FoundSecret[]>`
    SELECT code, to_char(found_at, 'Mon FMDD, YYYY') AS found_at, seen_at IS NOT NULL AS seen
    FROM public.secrets_found WHERE user_id = ${userId}
  `;
}

export async function markSecretsSeen(userId: string): Promise<void> {
  if (!(await gameReady())) return;
  await sql`UPDATE public.secrets_found SET seen_at = now() WHERE user_id = ${userId} AND seen_at IS NULL`;
}
