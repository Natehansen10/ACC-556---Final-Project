"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { getCurrentMember } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { sql } from "@/lib/db";

// Writes for the named monthly prize and a journey's finish date and reward (sql/23).
// Family admins only. Same rules as app/actions.ts: who you are comes from the login session,
// every input is re-checked here, and every id from the browser is checked against your family.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-\d{2}-01$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SIGNED_OUT: ActionState = { ok: false, message: "Please sign in again." };
const READ_ONLY: ActionState = { ok: false, message: READ_ONLY_MESSAGE };
const ADMINS_ONLY: ActionState = { ok: false, message: "Only a family admin can do that." };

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

// The first of next month, as YYYY-MM-01.
function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

// Leaderboard: name this month's (or next month's) prize. Saving again replaces it.
// Not after the month is awarded: by then the prize is history.
export async function setPrizePlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const month = text(formData, "month");
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  if (!MONTH_RE.test(month) || month < me.month || month > nextMonth(me.month)) {
    return { ok: false, message: "You can name the prize for this month or next month." };
  }
  const title = text(formData, "title");
  const details = text(formData, "details");
  if (title.length < 2 || title.length > 60) return { ok: false, message: "Name the prize in 2 to 60 characters." };
  if (details.length > 280) return { ok: false, message: "Keep the details under 280 characters." };
  try {
    const [awarded] = await sql`
      SELECT 1 FROM public.monthly_prizes WHERE family_id = ${me.family_id} AND month = ${month}
    `;
    if (awarded) return { ok: false, message: "That month's prize was already awarded." };
    await sql`
      INSERT INTO public.monthly_prize_plans (family_id, month, title, details, set_by)
      VALUES (${me.family_id}, ${month}, ${title}, ${details || null}, ${me.id})
      ON CONFLICT (family_id, month)
      DO UPDATE SET title = EXCLUDED.title, details = EXCLUDED.details,
                    set_by = EXCLUDED.set_by, updated_at = now()
    `;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Prize set: ${title}.` };
}

export async function clearPrizePlan(month: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  if (!MONTH_RE.test(month)) return { ok: false, message: "Unknown month." };
  try {
    await sql`
      DELETE FROM public.monthly_prize_plans
      WHERE family_id = ${me.family_id} AND month = ${month}
        AND NOT EXISTS (SELECT 1 FROM public.monthly_prizes pr
                        WHERE pr.family_id = ${me.family_id} AND pr.month = ${month})
    `;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Prize removed." };
}

// Journey page: give a journey a finish date and a reward, change them, or clear them
// (both boxes empty). The finish date can't be before the journey's own start date.
export async function setJourneyFinish(journeyId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  if (!UUID_RE.test(journeyId)) return { ok: false, message: "Journey not found." };
  const parsed = finishFields(formData);
  if (typeof parsed === "string") return { ok: false, message: parsed };
  try {
    const rows = await sql<{ start_date: string }[]>`
      UPDATE public.family_journeys
      SET end_date = ${parsed.endDate}, reward = ${parsed.reward}
      WHERE id = ${journeyId} AND family_id = ${me.family_id}
        AND (${parsed.endDate}::date IS NULL OR ${parsed.endDate}::date >= start_date)
      RETURNING start_date::text
    `;
    if (rows.length === 0) {
      return { ok: false, message: "Pick a finish date on or after the day the journey started counting." };
    }
  } catch (err) {
    return fail(err);
  }
  refresh();
  return {
    ok: true,
    message: parsed.endDate || parsed.reward ? "Finish line saved." : "Finish date and reward cleared.",
  };
}

// The same two boxes as "Add journey" (setJourney in app/actions.ts), with the same limits.
// Returns an error message, or the two values (NULL when left empty).
function finishFields(formData: FormData): { endDate: string | null; reward: string | null } | string {
  const endDate = text(formData, "end_date");
  const reward = text(formData, "reward");
  if (endDate && !DATE_RE.test(endDate)) return "Pick a finish date.";
  if (reward && (reward.length < 2 || reward.length > 80)) return "Keep the reward to 2 to 80 characters.";
  return { endDate: endDate || null, reward: reward || null };
}
