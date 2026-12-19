"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { getCurrentMember } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { sql } from "@/lib/db";

// Writes for races and big days, personal milestones, and celebrations (sql/22). Same rules as
// app/actions.ts: who you are comes from the login session; every input is re-checked here, and
// every id from the browser is only accepted after SQL checks it is in your family.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SIGNED_OUT: ActionState = { ok: false, message: "Please sign in again." };
const READ_ONLY: ActionState = { ok: false, message: READ_ONLY_MESSAGE };
const KINDS = ["race", "hike", "ride", "walk", "trip", "other"];

function text(formData: FormData | undefined, key: string): string {
  const v = formData?.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function fail(err: unknown): ActionState {
  console.error(err);
  return { ok: false, message: "Something went wrong saving that. Please try again." };
}

function refresh() {
  revalidatePath("/", "layout");
}

// "1:52:30", "52:30", or "52" (minutes) -> seconds. null = not a time.
function parseDuration(s: string): number | null {
  const parts = s.split(":").map((p) => p.trim());
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  const secs =
    nums.length === 3 ? nums[0] * 3600 + nums[1] * 60 + nums[2] : nums.length === 2 ? nums[0] * 60 + nums[1] : nums[0] * 60;
  return secs > 0 && secs < 864000 ? secs : null;
}

// ------------------------------------------------------------
// Races and big days
// ------------------------------------------------------------
export async function addEvent(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const title = text(formData, "title");
  const kind = text(formData, "kind") || "race";
  const date = text(formData, "event_date");
  const time = text(formData, "start_time");
  const location = text(formData, "location");
  const distanceText = text(formData, "distance_mi");
  const link = text(formData, "link");
  const distance = distanceText ? Number(distanceText) : null;

  if (title.length < 2 || title.length > 80) return { ok: false, message: "Name it (2 to 80 characters)." };
  if (!KINDS.includes(kind)) return { ok: false, message: "Pick a kind from the list." };
  if (!DATE_RE.test(date)) return { ok: false, message: "Pick a date." };
  if (date < me.today) return { ok: false, message: "That date has passed." };
  if (time && !TIME_RE.test(time)) return { ok: false, message: "Pick a start time, or leave it empty." };
  if (location.length > 80) return { ok: false, message: "Keep the place under 80 characters." };
  if (distance !== null && (!Number.isFinite(distance) || distance <= 0 || distance >= 1000)) {
    return { ok: false, message: "Distance must be a number of miles under 1,000." };
  }
  if (link && (!/^https:\/\/\S+$/.test(link) || link.length > 300)) {
    return { ok: false, message: "The link must start with https://." };
  }

  try {
    await sql.begin(async (tx) => {
      const [ev] = await tx<{ id: string }[]>`
        INSERT INTO public.events (family_id, created_by, title, kind, event_date, start_time, location, distance_mi, link)
        VALUES (${me.family_id}, ${me.id}, ${title}, ${kind}, ${date}, ${time || null}, ${location || null},
                ${distance}, ${link || null})
        RETURNING id
      `;
      // Whoever adds it is in, unless they untick it.
      if (text(formData, "join") === "on") {
        await tx`INSERT INTO public.event_people (event_id, user_id) VALUES (${ev.id}, ${me.id})`;
      }
    });
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Added "${title}".` };
}

// Only the person who added it, or a family admin, can delete it.
export async function deleteEvent(eventId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(eventId)) return { ok: false, message: "Not found." };
  try {
    const rows = await sql`
      DELETE FROM public.events
      WHERE id = ${eventId} AND family_id = ${me.family_id}
        AND (created_by = ${me.id} OR ${me.role} = 'admin')
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "Only the person who added it (or an admin) can delete it." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Deleted." };
}

export async function joinEvent(eventId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(eventId)) return { ok: false, message: "Not found." };
  try {
    const rows = await sql`
      INSERT INTO public.event_people (event_id, user_id)
      SELECT e.id, ${me.id} FROM public.events e
      WHERE e.id = ${eventId} AND e.family_id = ${me.family_id}
      ON CONFLICT DO NOTHING
      RETURNING event_id
    `;
    if (rows.length === 0) {
      const [mine] = await sql`SELECT 1 FROM public.event_people WHERE event_id = ${eventId} AND user_id = ${me.id}`;
      if (!mine) return { ok: false, message: "Not found." };
    }
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "You're in." };
}

export async function leaveEvent(eventId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(eventId)) return { ok: false, message: "Not found." };
  try {
    await sql`DELETE FROM public.event_people WHERE event_id = ${eventId} AND user_id = ${me.id}`;
    // A finished race's milestone goes with it, so it can be earned again with a new time.
    await sql`DELETE FROM public.earned_milestones WHERE user_id = ${me.id} AND code = ${"race:" + eventId}`;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "You're out." };
}

// "How did it go?" Saves your finish time (and a note). Allowed from the event's day on.
export async function saveResult(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(eventId)) return { ok: false, message: "Not found." };
  const seconds = parseDuration(text(formData, "result"));
  const note = text(formData, "note");
  if (seconds === null) return { ok: false, message: "Enter your time like 1:52:30, or minutes like 45." };
  if (note.length > 280) return { ok: false, message: "Keep the note under 280 characters." };
  try {
    const rows = await sql`
      UPDATE public.event_people ep
      SET result_seconds = ${seconds}, result_note = ${note || null}
      FROM public.events e
      WHERE ep.event_id = e.id AND e.id = ${eventId} AND ep.user_id = ${me.id}
        AND e.family_id = ${me.family_id} AND e.event_date <= ${me.today}::date
      RETURNING ep.event_id
    `;
    if (rows.length === 0) return { ok: false, message: "You can add a result on the day or after, if you're in." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Saved. Nice work." };
}

// ------------------------------------------------------------
// Personal milestones
// ------------------------------------------------------------
export async function addPersonalMilestone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const metric = text(formData, "metric");
  const target = Number(text(formData, "target"));
  const sport = text(formData, "sport");
  const unit = text(formData, "unit").toLowerCase();
  const start = text(formData, "start_date") || me.month;
  const by = text(formData, "target_date");
  let title = text(formData, "title");

  if (metric !== "miles" && metric !== "reps") return { ok: false, message: "Pick miles or reps." };
  if (!Number.isFinite(target) || target <= 0 || target > 10_000_000) return { ok: false, message: "Enter a target number." };
  if (metric === "miles" && sport && !["Run", "Ride", "Walk"].includes(sport)) return { ok: false, message: "Pick a sport from the list." };
  if (metric === "reps" && (unit.length < 1 || unit.length > 20)) return { ok: false, message: "Say what you're counting (like pushups)." };
  if (!DATE_RE.test(start)) return { ok: false, message: "Pick a start date." };
  if (by && (!DATE_RE.test(by) || by < start)) return { ok: false, message: "The finish-by date must be after the start." };
  if (!title) {
    const what = metric === "miles" ? `${sport ? sport.toLowerCase() + " " : ""}miles` : unit;
    title = `${target.toLocaleString("en-US")} ${what}`;
  }
  if (title.length < 2 || title.length > 80) return { ok: false, message: "Keep the name 2 to 80 characters." };

  try {
    await sql`
      INSERT INTO public.personal_milestones (user_id, title, metric, sport, unit, target, start_date, target_date)
      VALUES (${me.id}, ${title}, ${metric}, ${metric === "miles" ? sport || null : null},
              ${metric === "reps" ? unit : null}, ${target}, ${start}, ${by || null})
    `;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Added "${title}".` };
}

export async function deletePersonalMilestone(id: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(id)) return { ok: false, message: "Not found." };
  try {
    await sql`DELETE FROM public.personal_milestones WHERE id = ${id} AND user_id = ${me.id}`;
    await sql`DELETE FROM public.earned_milestones WHERE user_id = ${me.id} AND code = ${"pm:" + id}`;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Removed." };
}

// ------------------------------------------------------------
// Celebrations: mark yours as seen once the moment has played
// ------------------------------------------------------------
export async function markCelebrated(codes: string[]): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const clean = codes.filter((c) => typeof c === "string" && c.length <= 80).slice(0, 50);
  if (clean.length === 0) return { ok: true, message: "" };
  try {
    await sql`
      UPDATE public.earned_milestones SET seen_at = now()
      WHERE user_id = ${me.id} AND seen_at IS NULL AND code IN ${sql(clean)}
    `;
  } catch (err) {
    return fail(err);
  }
  // No refresh: the overlay closes itself, and the next visit reads the seen rows.
  return { ok: true, message: "" };
}
