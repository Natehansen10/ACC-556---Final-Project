import { NextResponse, type NextRequest } from "next/server";
import { backfillBestEfforts, stravaConfigured, syncAllFamilies } from "@/lib/strava";

// Nightly safety sync (vercel.json runs it at 10:00 UTC = 3 AM in Utah). Webhooks bring workouts
// in as they happen; this catches any a webhook missed, for everyone not synced in 6 hours.
// Vercel sends "Authorization: Bearer <CRON_SECRET>", so nobody else can start it.

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!stravaConfigured()) return NextResponse.json({ skipped: "Strava not configured" });

  const families = await syncAllFamilies();
  // Then the speed medallions' history: older runs' fastest mile and 5K, a few per person (sql/24).
  const bestEfforts = await backfillBestEfforts().catch((err) => {
    console.error("Best efforts backfill failed:", err);
    return 0;
  });
  const summary = {
    families: families.length,
    people: families.reduce((n, f) => n + f.people, 0),
    skippedFresh: families.reduce((n, f) => n + f.fresh, 0),
    imported: families.reduce((n, f) => n + f.imported, 0),
    checkedIn: families.reduce((n, f) => n + f.checkedIn, 0),
    failed: families.flatMap((f) => f.failed),
    bestEfforts,
  };
  console.log("Nightly Strava sync:", JSON.stringify(summary));
  return NextResponse.json(summary);
}
