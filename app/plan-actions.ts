"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { getCurrentMember } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { sql } from "@/lib/db";
import { PLAN_SPORTS, SPORT_LABEL, type PlanSport } from "@/lib/plans";

// Writes for planned workouts (sql/25). Same rules as app/actions.ts: who you are comes from the
// login session; every input is re-checked here, and every id from the browser is only accepted
// after SQL checks it is in your family.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SIGNED_OUT: ActionState = { ok: false, message: "Please sign in again." };
const READ_ONLY: ActionState = { ok: false, message: READ_ONLY_MESSAGE };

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

export async function addPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const sport = text(formData, "sport") as PlanSport;
  const date = text(formData, "plan_date");
  const time = text(formData, "start_time");
  const who = text(formData, "who"); // "" = the whole family, or one person's id
  const location = text(formData, "location");
  const note = text(formData, "note");

  if (!PLAN_SPORTS.includes(sport)) return { ok: false, message: "Pick a workout from the list." };
  if (!DATE_RE.test(date)) return { ok: false, message: "Pick a day." };
  if (date < me.today) return { ok: false, message: "That day has passed." };
  if (!TIME_RE.test(time)) return { ok: false, message: "Pick a start time." };
  if (who && (!UUID_RE.test(who) || who === me.id)) return { ok: false, message: "Pick someone from the list." };
  if (location.length > 80) return { ok: false, message: "Keep the place under 80 characters." };
  if (note.length > 140) return { ok: false, message: "Keep the note under 140 characters." };

  try {
    // The person you invite must be in your family.
    let inviteeName: string | null = null;
    if (who) {
      const [inv] = await sql<{ full_name: string }[]>`
        SELECT full_name FROM public.profiles WHERE id = ${who} AND family_id = ${me.family_id}
      `;
      if (!inv) return { ok: false, message: "Pick someone from the list." };
      inviteeName = inv.full_name;
    }
    // The day and time are checked against the clock in your timezone (a few minutes of grace,
    // for "starting now"). Too late inserts nothing.
    const made = await sql.begin(async (tx) => {
      const [plan] = await tx<{ id: string }[]>`
        INSERT INTO public.workout_plans (family_id, created_by, invitee_id, sport, plan_date, start_time, location, note)
        SELECT ${me.family_id}, ${me.id}, ${who || null}, ${sport}, ${date}, ${time}, ${location || null}, ${note || null}
        WHERE (${date}::date + ${time}::time) > (now() AT TIME ZONE ${me.timezone}) - INTERVAL '30 minutes'
        RETURNING id
      `;
      if (!plan) return false;
      await tx`INSERT INTO public.workout_plan_people (plan_id, user_id, going) VALUES (${plan.id}, ${me.id}, true)`;
      return true;
    });
    if (!made) return { ok: false, message: "That time has passed. Pick a later one." };
    const what = SPORT_LABEL[sport].toLowerCase();
    return refreshed({
      ok: true,
      message: inviteeName
        ? `Planned. ${inviteeName.split(" ")[0]} will see your ${what} invite on Today.`
        : `Planned. Your family will see the ${what} on Today.`,
    });
  } catch (err) {
    return fail(err);
  }
}

function refreshed(state: ActionState): ActionState {
  refresh();
  return state;
}

// "I'm in" (going = true) or "Can't make it" (false). Tapping again changes your answer.
// You can only answer a plan you can see: a family plan, or a one-on-one you're part of.
export async function answerPlan(planId: string, going: boolean, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(planId)) return { ok: false, message: "Not found." };
  try {
    const rows = await sql`
      INSERT INTO public.workout_plan_people (plan_id, user_id, going)
      SELECT w.id, ${me.id}, ${going} FROM public.workout_plans w
      WHERE w.id = ${planId} AND w.family_id = ${me.family_id}
        AND (w.invitee_id IS NULL OR w.invitee_id = ${me.id} OR w.created_by = ${me.id})
      ON CONFLICT (plan_id, user_id) DO UPDATE SET going = EXCLUDED.going, answered_at = now()
      RETURNING plan_id
    `;
    if (rows.length === 0) return { ok: false, message: "Not found." };
  } catch (err) {
    return fail(err);
  }
  return refreshed({ ok: true, message: going ? "You're in." : "Got it." });
}

// Only the person who planned it can call it off.
export async function cancelPlan(planId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(planId)) return { ok: false, message: "Not found." };
  try {
    const rows = await sql`
      DELETE FROM public.workout_plans
      WHERE id = ${planId} AND family_id = ${me.family_id}
        AND created_by = ${me.id}
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "Only the person who planned it can call it off." };
  } catch (err) {
    return fail(err);
  }
  return refreshed({ ok: true, message: "Called off." });
}
