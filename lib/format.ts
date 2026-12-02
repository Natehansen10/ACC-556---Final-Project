// Display helpers. Inputs are plain YYYY-MM-DD strings from the database,
// formatted in UTC so the server's own timezone can never shift a date.

const monthFmt = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortMonthFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dayFmt = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function utc(date: string): Date {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`);
}

export function formatMonth(month: string): string {
  return monthFmt.format(utc(month));
}

export function formatShortMonth(month: string): string {
  return shortMonthFmt.format(utc(month));
}

// "Nov 28, 2025": for dates that may be in another year.
const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
export function formatDate(date: string): string {
  return dateFmt.format(utc(date));
}

export function formatDay(date: string): string {
  return dayFmt.format(utc(date));
}

export function pct(value: number | null): string {
  return value === null ? "–" : `${value.toFixed(1)}%`;
}

const weekdayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

export function formatWeekday(date: string): string {
  return weekdayFmt.format(utc(date));
}

// The n days ending on `today` (oldest first), as YYYY-MM-DD strings.
// Pure date arithmetic in UTC, so the server's timezone can't shift it.
export function lastDays(today: string, n: number): string[] {
  const end = utc(today).getTime();
  return Array.from({ length: n }, (_, i) =>
    new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

// This week, Sunday through Saturday, as YYYY-MM-DD strings. Includes days after `today`.
export function weekDays(today: string): string[] {
  const t = utc(today);
  const sunday = t.getTime() - t.getUTCDay() * 86_400_000;
  return Array.from({ length: 7 }, (_, i) =>
    new Date(sunday + i * 86_400_000).toISOString().slice(0, 10),
  );
}

// The prize rule: finish the month with a completion rate ABOVE this percent and you win.
// Everyone above it wins, however many people that is. Used by the award (app/actions.ts)
// and by the Leaderboard page, so the rule lives in one place.
export const PRIZE_PCT = 90;

// "Ann", "Ann and Bo", "Ann, Bo, and Cy".
const listFmt = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });
export function formatNames(names: string[]): string {
  return listFmt.format(names);
}

// Volume page. Strava stores meters and seconds; these turn them into reading units.
// 1 mile = 1,609.344 meters. 1 yard = 0.9144 meters (swims are shown in yards).
export function miles(meters: number): string {
  const mi = meters / 1609.344;
  return `${mi.toLocaleString("en-US", { maximumFractionDigits: mi < 100 ? 1 : 0 })} mi`;
}
export function yards(meters: number): string {
  return `${Math.round(meters / 0.9144).toLocaleString("en-US")} yd`;
}
// 22,500 seconds -> "6h 15m"
// Rounds to the minute first, so 3,599 seconds is "1h 0m", never "0h 60m".
export function hoursMinutes(seconds: number): string {
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// "Nov 9" and "Nov": short labels for chart axes.
const monthDayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthOnlyFmt = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
export function formatMonthDay(date: string): string {
  return monthDayFmt.format(utc(date));
}
export function formatMonthOnly(date: string): string {
  return monthOnlyFmt.format(utc(date));
}

// A number of days as a length of time people say out loud:
// "less than a day", "12 days", "about 4 months", "about 3.2 years".
// Under two months it stays in days; under two years, in months (a month = 30.44 days).
export function howLong(days: number): string {
  if (!Number.isFinite(days)) return "a very long time";
  if (days < 1) return "less than a day";
  if (days < 60) {
    const d = Math.round(days);
    return `${d} day${d === 1 ? "" : "s"}`;
  }
  if (days < 730) return `about ${Math.round(days / 30.44)} months`;
  const years = days / 365.25;
  return `about ${years >= 100 ? Math.round(years).toLocaleString("en-US") : years.toFixed(1)} years`;
}

// ------------------------------------------------------------
// Workouts: one Strava activity's numbers, in reading units.
// ------------------------------------------------------------
// "TrailRun" -> "Trail run", "WeightTraining" -> "Weight training".
export function sportName(sportType: string): string {
  const spaced = sportType.replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.charAt(0) + spaced.slice(1).toLowerCase();
}

// Swims read in yards, everything else in miles. "" when the activity has no distance.
export function workoutDistance(sportType: string, meters: number | null): string {
  if (!meters || meters <= 0) return "";
  return sportType.endsWith("Swim") ? yards(meters) : miles(meters);
}

// Runners, walkers, and hikers think in minutes per mile; swimmers in time per 100 yards;
// everyone else in miles per hour. NULL when there is no distance to divide by.
export function paceOrSpeed(
  sportType: string,
  meters: number | null,
  seconds: number | null,
): { label: "Pace" | "Speed"; value: string } | null {
  if (!meters || !seconds || meters <= 0 || seconds <= 0) return null;
  const clock = (s: number) => {
    const total = Math.round(s);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  };
  if (sportType.endsWith("Swim")) return { label: "Pace", value: `${clock(seconds / (meters / 91.44))} /100 yd` };
  if (sportType.endsWith("Run") || sportType === "Walk" || sportType === "Hike") {
    return { label: "Pace", value: `${clock(seconds / (meters / 1609.344))} /mi` };
  }
  return { label: "Speed", value: `${(meters / 1609.344 / (seconds / 3600)).toFixed(1)} mph` };
}

export function feet(meters: number): string {
  return `${Math.round(meters * 3.28084).toLocaleString("en-US")} ft`;
}
