import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// Planned workouts (sql/25): "Walk, Sat 8:00 AM, Kiwanis Park. Tap to join."
// In-app only for now: nothing is emailed or pushed. People see a plan when they open Today.

export const PLAN_SPORTS = ["walk", "run", "ride", "hike", "swim", "lift", "yoga", "other"] as const;
export type PlanSport = (typeof PLAN_SPORTS)[number];

export const SPORT_LABEL: Record<PlanSport, string> = {
  walk: "Walk",
  run: "Run",
  ride: "Ride",
  hike: "Hike",
  swim: "Swim",
  lift: "Lift",
  yoga: "Yoga",
  other: "Workout",
};

export type PlanPerson = { id: string; full_name: string; avatar_url: string | null };

export type WorkoutPlan = {
  id: string;
  sport: PlanSport;
  plan_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  location: string | null;
  note: string | null;
  created_by: string;
  planner_name: string;
  invitee_id: string | null;
  invitee_name: string | null;
  days_away: number; // 0 = today
  going: PlanPerson[]; // planner first, then in the order they joined
  not_going: { id: string; first_name: string }[];
  my_answer: boolean | null; // true = in, false = can't make it, null = not answered
};

// Plans you can see, from now through the next two weeks, soonest first. A family plan shows to
// everyone; a one-on-one plan only to the planner and the person invited. A plan drops off three
// hours after its start time, in the viewer's own timezone.
export async function getUpcomingPlans(familyId: string, meId: string, timezone: string): Promise<WorkoutPlan[]> {
  await connection();
  return sql<WorkoutPlan[]>`
    WITH local AS (SELECT (now() AT TIME ZONE ${timezone}) AS now_local)
    SELECT w.id, w.sport, w.plan_date::text, to_char(w.start_time, 'HH24:MI') AS start_time,
           w.location, w.note, w.created_by, planner.full_name AS planner_name,
           w.invitee_id, invitee.full_name AS invitee_name,
           (w.plan_date - local.now_local::date)::int AS days_away,
           COALESCE((SELECT json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url)
                                     ORDER BY (p.id = w.created_by) DESC, wp.answered_at)
                     FROM public.workout_plan_people wp JOIN public.profiles p ON p.id = wp.user_id
                     WHERE wp.plan_id = w.id AND wp.going), '[]') AS going,
           COALESCE((SELECT json_agg(json_build_object('id', p.id, 'first_name', split_part(p.full_name, ' ', 1))
                                     ORDER BY wp.answered_at)
                     FROM public.workout_plan_people wp JOIN public.profiles p ON p.id = wp.user_id
                     WHERE wp.plan_id = w.id AND NOT wp.going), '[]') AS not_going,
           (SELECT wp.going FROM public.workout_plan_people wp WHERE wp.plan_id = w.id AND wp.user_id = ${meId}) AS my_answer
    FROM public.workout_plans w
    CROSS JOIN local
    JOIN public.profiles planner ON planner.id = w.created_by
    LEFT JOIN public.profiles invitee ON invitee.id = w.invitee_id
    WHERE w.family_id = ${familyId}
      AND (w.invitee_id IS NULL OR w.created_by = ${meId} OR w.invitee_id = ${meId})
      AND w.plan_date BETWEEN local.now_local::date - 1 AND local.now_local::date + 14
      AND (w.plan_date + w.start_time) + INTERVAL '3 hours' > local.now_local
    ORDER BY w.plan_date, w.start_time
  `;
}
