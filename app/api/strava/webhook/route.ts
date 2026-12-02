import { after, NextResponse, type NextRequest } from "next/server";
import { handleStravaEvent, stravaConfigured, type StravaWebhookEvent } from "@/lib/strava";

// Strava's webhook (README, Strava webhooks).
//   GET:  Strava checks the address once, when the subscription is created. We echo its
//         challenge back, but only if it knows our verify token.
//   POST: one event per change. Strava wants a 200 within 2 seconds, so we answer at once and
//         do the work right after the response (after()). A failed event is caught by the
//         nightly sync (app/api/cron/strava).
// Strava does not sign events. So an event is only a hint: the sync always reads the facts from
// Strava with the person's own token, and anything from a different subscription is ignored.

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const expected = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN;
  if (!expected || p.get("hub.mode") !== "subscribe" || p.get("hub.verify_token") !== expected) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ "hub.challenge": p.get("hub.challenge") });
}

export async function POST(request: NextRequest) {
  if (!stravaConfigured()) return NextResponse.json({ ok: true });
  let event: StravaWebhookEvent;
  try {
    event = (await request.json()) as StravaWebhookEvent;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const subscription = process.env.STRAVA_WEBHOOK_SUBSCRIPTION_ID;
  if (subscription && String(event.subscription_id) !== subscription) {
    return NextResponse.json({ ok: true }); // not ours; say OK so nobody retries
  }
  if (!Number.isSafeInteger(event.owner_id) || !Number.isSafeInteger(event.object_id)) {
    return NextResponse.json({ error: "bad event" }, { status: 400 });
  }

  after(async () => {
    try {
      const result = await handleStravaEvent(event);
      console.log(`Strava webhook ${event.object_type} ${event.aspect_type} ${event.object_id}: ${result}`);
    } catch (err) {
      console.error("Strava webhook failed:", err);
    }
  });
  return NextResponse.json({ ok: true });
}
