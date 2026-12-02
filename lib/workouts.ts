import "server-only";
import { connection } from "next/server";
import { sql } from "./db";

// What each person's workout actually was.
//
// A "workout" is a check-in. When Strava made the check-in (checkins.strava_activity_id is set),
// the activity's details ride along from strava_activities. A check-in made by hand has no
// activity: its workout is the goal's title and the note. A Strava activity that did not become
// a check-in (a second run on the same day, or a sport no goal counts) is listed too, so the day
// is complete.
//
// WHO CAN SEE IT: the family agreed to share workouts with each other (README, Strava rules).
// So the only fence is the family: the query joins profiles and filters on the VIEWER's
// family_id, which comes from their login. Another family finds no rows.
//
// The start point (start_lat, start_lng) is never selected. The route line is returned only
// when asked for (one day, on a person's page: the day its workout card is showing). The page unpacks it on the server and cuts off
// everything near its start and finish before the map gets it (components/workout.tsx), so the packed route and the
// places a workout started and ended never reach the browser.

export type Workout = {
  member_id: string;
  day: string; // YYYY-MM-DD
  checkin_id: string | null; // NULL = a Strava activity that is not a check-in
  goal: string | null; // the goal's title, when it is a check-in
  note: string | null;
  at: string | null; // "6:30 AM": the activity's start, or when a hand check-in was saved
  from_strava: boolean;
  name: string | null; // everything below is NULL for a hand check-in
  sport_type: string | null;
  distance_m: number | null;
  moving_time_s: number | null;
  climb_m: number | null;
  heartrate: number | null; // average bpm; NULL when no monitor was worn
  suffer_score: number | null; // Strava's Relative Effort
  route: string | null; // encoded route line, only for routeDay
};

// One read for every screen that shows workouts:
//   Today page   the whole family, today only          (personId = null, from = to = today)
//   Person page  one person, the grid's 26 weeks       (routeDay = the day the workout card shows)
//
//   UNION ALL        check-ins first, then the Strava activities no check-in points at.
//   LEFT JOIN a      keeps hand check-ins (no activity) with NULL activity columns.
//   p.family_id      the viewer's family: the privacy rule. Never from the URL.
//   at               an activity uses its own start time (the clock on the watch). A hand
//                    check-in uses when it was saved, in the viewer's timezone, but only if it
//                    was saved on that same day ("Mark yesterday done" has no real time).
//   ORDER BY         newest day first, and within a day the latest start first.
export async function getWorkouts(
  familyId: string,
  opts: { personId?: string | null; from: string; to: string; timezone: string; routeDay?: string | null },
): Promise<Workout[]> {
  await connection();
  const personId = opts.personId ?? null;
  const routeDay = opts.routeDay ?? null;
  const tz = opts.timezone;
  return sql<Workout[]>`
    SELECT w.member_id,
           w.day::text                                AS day,
           w.checkin_id,
           w.goal,
           w.note,
           COALESCE(to_char(a.start_time, 'FMHH12:MI AM'),
                    CASE WHEN (w.saved_at AT TIME ZONE ${tz})::date = w.day
                         THEN to_char(w.saved_at AT TIME ZONE ${tz}, 'FMHH12:MI AM') END) AS at,
           (a.id IS NOT NULL)                         AS from_strava,
           a.name,
           a.sport_type,
           a.distance_m::float8                       AS distance_m,
           a.moving_time_s,
           a.elevation_gain_m::float8                 AS climb_m,
           ROUND(a.average_heartrate)::int            AS heartrate,
           a.suffer_score,
           CASE WHEN w.day = ${routeDay}::date THEN a.summary_polyline END AS route
    FROM (
        SELECT g.user_id            AS member_id,
               c.checkin_date       AS day,
               c.id                 AS checkin_id,
               g.title              AS goal,
               c.note,
               c.created_at         AS saved_at,
               c.strava_activity_id AS activity_id
        FROM public.checkins c
        JOIN public.goals g ON g.id = c.goal_id
        UNION ALL
        SELECT sa.profile_id, sa.activity_date, NULL, NULL, NULL, sa.imported_at, sa.id
        FROM public.strava_activities sa
        WHERE NOT EXISTS (SELECT 1 FROM public.checkins c WHERE c.strava_activity_id = sa.id)
    ) w
    JOIN public.profiles p ON p.id = w.member_id
    LEFT JOIN public.strava_activities a ON a.id = w.activity_id
    WHERE p.family_id = ${familyId}
      AND (${personId}::uuid IS NULL OR p.id = ${personId}::uuid)
      AND w.day BETWEEN ${opts.from}::date AND ${opts.to}::date
    ORDER BY w.day DESC,
             COALESCE(a.start_time, (w.saved_at AT TIME ZONE ${tz})::time) DESC,
             w.saved_at DESC
  `;
}

// The workout whose heart rate drives the heartbeat line when a day has several: the hardest.
// Same rule as the deep dive's "Hardest workout": Strava's Relative Effort first; without one,
// average heart rate x moving time. Only workouts with a recorded heart rate can be picked,
// so a number is never invented. NULL = nobody wore a monitor that day.
export function hardestWithHeartRate(workouts: Workout[]): Workout | null {
  const withHr = workouts.filter((w) => w.heartrate !== null);
  if (withHr.length === 0) return null;
  const load = (w: Workout) => (w.heartrate ?? 0) * (w.moving_time_s ?? 0);
  return [...withHr].sort(
    (a, b) => (b.suffer_score ?? -1) - (a.suffer_score ?? -1) || load(b) - load(a),
  )[0];
}
