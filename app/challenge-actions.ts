"use server";

import { revalidatePath } from "next/cache";
import { settleQuietly } from "@/lib/tokens";
import type postgres from "postgres";
import type { ActionState } from "@/app/actions";
import { getCurrentMember } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { PG_UNIQUE_VIOLATION, pgErrorCode, sql } from "@/lib/db";

// Writes for count goals (reps a day) and family challenges (sql/21). Same two rules as
// app/actions.ts: who you are comes from the login session, and every input is re-checked here.
//
// How a count goal's day works:
//   * Each tap logs a SET (goal_sets): "+25", or "the rest" to reach the day's target.
//   * When the day's sets add up to daily_target, a normal check-in is written with the total in
//     checkins.amount. Going over updates the amount. An undo that drops under the target removes
//     the check-in again. So a check-in still means "the day is done", for every kind of goal.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SIGNED_OUT: ActionState = { ok: false, message: "Please sign in again." };
const READ_ONLY: ActionState = { ok: false, message: READ_ONLY_MESSAGE };

class UserError extends Error {}

function fail(err: unknown): ActionState {
  if (err instanceof UserError) return { ok: false, message: err.message };
  console.error(err);
  return { ok: false, message: "Something went wrong saving that. Please try again." };
}

function text(formData: FormData | undefined, key: string): string {
  const v = formData?.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function refresh() {
  revalidatePath("/", "layout");
}

// The same day rules as a habit check-in (app/actions.ts, checkDay): your own goal, today or
// yesterday, not paused, inside the goal's dates, and not in a month whose prize was awarded.
// Run inside the transaction, with the goal row locked, so two quick taps can't race.
type Tx = postgres.TransactionSql;

async function lockCountGoal(tx: Tx, memberId: string, goalId: string, date: string) {
  const [goal] = await tx<
    { daily_target: number; start_date: string; end_date: string | null; paused: boolean; awarded: boolean; today: string; yesterday: string }[]
  >`
    SELECT g.daily_target,
           g.start_date::text,
           g.end_date::text,
           EXISTS (SELECT 1 FROM public.goal_pauses gp
                   WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL) AS paused,
           EXISTS (SELECT 1 FROM public.monthly_prizes pr
                   WHERE pr.family_id = p.family_id
                     AND pr.month = date_trunc('month', ${date}::date)::date) AS awarded,
           (now() AT TIME ZONE p.timezone)::date::text       AS today,
           ((now() AT TIME ZONE p.timezone)::date - 1)::text AS yesterday
    FROM public.goals g
    JOIN public.profiles p ON p.id = g.user_id
    WHERE g.id = ${goalId} AND g.user_id = ${memberId} AND g.kind = 'count'
    FOR UPDATE OF g
  `;
  if (!goal) throw new UserError("That isn't one of your rep goals.");
  if (goal.paused) throw new UserError("That goal is paused. Resume it on the Goals page first.");
  if (date !== goal.today && date !== goal.yesterday) throw new UserError("You can only log today or yesterday.");
  if (goal.awarded) throw new UserError("That month's prize has been awarded, so it can't be changed.");
  if (date < goal.start_date) throw new UserError(`That goal starts on ${goal.start_date}.`);
  if (goal.end_date !== null && date > goal.end_date) throw new UserError("That goal has ended.");
  return goal;
}

async function dayTotal(tx: Tx, goalId: string, date: string) {
  const [row] = await tx<{ total: number }[]>`
    SELECT COALESCE(SUM(amount), 0)::int AS total
    FROM public.goal_sets WHERE goal_id = ${goalId} AND set_date = ${date}
  `;
  return row.total;
}

// After any change to a day's sets: write, update, or remove that day's check-in.
async function settleDay(tx: Tx, goalId: string, date: string, target: number) {
  const total = await dayTotal(tx, goalId, date);
  if (total >= target) {
    await tx`
      INSERT INTO public.checkins (goal_id, checkin_date, amount)
      VALUES (${goalId}, ${date}, ${total})
      ON CONFLICT (goal_id, checkin_date) DO UPDATE SET amount = EXCLUDED.amount
    `;
  } else {
    await tx`DELETE FROM public.checkins WHERE goal_id = ${goalId} AND checkin_date = ${date}`;
  }
  return total;
}

// Log a set. amount = null means "the rest": whatever is left to reach the day's target, or a
// full target's worth if the day is already done. A form can send its own number as "amount".
export async function logReps(
  goalId: string,
  date: string,
  amount: number | null,
  _prev: ActionState,
  formData?: FormData,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId) || !DATE_RE.test(date)) return { ok: false, message: "Goal not found." };
  const typed = text(formData, "amount");
  const asked = typed ? Number(typed) : amount;
  if (asked !== null && (!Number.isInteger(asked) || asked < 1 || asked > 10000)) {
    return { ok: false, message: "Enter a whole number from 1 to 10,000." };
  }

  let total = 0;
  let target = 0;
  try {
    await sql.begin(async (tx) => {
      const goal = await lockCountGoal(tx, me.id, goalId, date);
      target = goal.daily_target;
      const before = await dayTotal(tx, goalId, date);
      const add = asked ?? (before < target ? target - before : target);
      if (before + add > 20000) throw new UserError("That's more than 20,000 in one day. Check the number?");
      await tx`INSERT INTO public.goal_sets (goal_id, set_date, amount) VALUES (${goalId}, ${date}, ${add})`;
      total = await settleDay(tx, goalId, date, target);
    });
  } catch (err) {
    return fail(err);
  }
  await settleQuietly(me.id, me.timezone, me.today); // the game (sql/26): reps pay tokens
  refresh();
  return { ok: true, message: total >= target ? `Done: ${total.toLocaleString("en-US")}.` : `${total} of ${target}.` };
}

// Take back the newest set of a day (the "oops" button).
export async function undoLastSet(goalId: string, date: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId) || !DATE_RE.test(date)) return { ok: false, message: "Goal not found." };
  try {
    await sql.begin(async (tx) => {
      const goal = await lockCountGoal(tx, me.id, goalId, date);
      const gone = await tx`
        DELETE FROM public.goal_sets
        WHERE id = (SELECT id FROM public.goal_sets
                    WHERE goal_id = ${goalId} AND set_date = ${date}
                    ORDER BY created_at DESC LIMIT 1)
        RETURNING id
      `;
      if (gone.length === 0) throw new UserError("Nothing logged that day.");
      await settleDay(tx, goalId, date, goal.daily_target);
    });
  } catch (err) {
    return fail(err);
  }
  await settleQuietly(me.id, me.timezone, me.today); // the game (sql/26): reps pay tokens
  refresh();
  return { ok: true, message: "Last set removed." };
}

// Clear a whole day (every set and its check-in). Used by "Undo yesterday".
export async function clearRepDay(goalId: string, date: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId) || !DATE_RE.test(date)) return { ok: false, message: "Goal not found." };
  try {
    await sql.begin(async (tx) => {
      const goal = await lockCountGoal(tx, me.id, goalId, date);
      await tx`DELETE FROM public.goal_sets WHERE goal_id = ${goalId} AND set_date = ${date}`;
      await settleDay(tx, goalId, date, goal.daily_target);
    });
  } catch (err) {
    return fail(err);
  }
  await settleQuietly(me.id, me.timezone, me.today); // the game (sql/26): reps pay tokens
  refresh();
  return { ok: true, message: "Day cleared." };
}

// ------------------------------------------------------------
// Your own count goal (not part of a challenge), from the Goals page
// ------------------------------------------------------------
export async function createCountGoal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const title = text(formData, "title");
  const unit = text(formData, "unit") || "reps";
  const perDay = Number(text(formData, "daily_target"));
  const frequency = Number(text(formData, "frequency_per_week") || "7");
  if (title.length < 2 || title.length > 80) return { ok: false, message: "Give the goal a name (2 to 80 characters)." };
  if (unit.length > 20) return { ok: false, message: "Keep the unit under 20 characters." };
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > 10000) {
    return { ok: false, message: "Reps a day must be a whole number from 1 to 10,000." };
  }
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 7) {
    return { ok: false, message: "Days per week must be 1 to 7." };
  }
  try {
    // Starts on the 1st of this month, the same rule as every other goal (app/actions.ts, createGoal).
    await sql`
      INSERT INTO public.goals (user_id, title, category, frequency_per_week, unit, start_date, kind, daily_target)
      VALUES (${me.id}, ${title}, 'Fitness', ${frequency}, ${unit}, ${me.month}, 'count', ${perDay})
    `;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Added "${title}": ${perDay.toLocaleString("en-US")} ${unit} a day.` };
}

// ------------------------------------------------------------
// Family challenges
// ------------------------------------------------------------
// Anyone in the family can start one. It runs from today (or a later start date) to its end date.
export async function startChallenge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const title = text(formData, "title");
  const unit = text(formData, "unit") || "reps";
  const perDay = Number(text(formData, "daily_target"));
  const startsOn = text(formData, "starts_on") || me.today;
  const endsOn = text(formData, "ends_on");
  const join = text(formData, "join") === "on";

  if (title.length < 2 || title.length > 60) return { ok: false, message: "Name it (2 to 60 characters)." };
  if (unit.length > 20) return { ok: false, message: "Keep the unit under 20 characters." };
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > 10000) {
    return { ok: false, message: "The daily number must be from 1 to 10,000." };
  }
  if (!DATE_RE.test(startsOn) || !DATE_RE.test(endsOn)) return { ok: false, message: "Pick a start and an end date." };
  if (startsOn < me.today) return { ok: false, message: "It can't start in the past." };
  if (endsOn < startsOn) return { ok: false, message: "The end date is before the start date." };

  try {
    await sql.begin(async (tx) => {
      const [ch] = await tx<{ id: string; days: number }[]>`
        INSERT INTO public.challenges (family_id, title, unit, daily_target, starts_on, ends_on, created_by)
        VALUES (${me.family_id}, ${title}, ${unit}, ${perDay}, ${startsOn}, ${endsOn}, ${me.id})
        RETURNING id, (ends_on - starts_on + 1) AS days
      `;
      if (ch.days > 366) throw new UserError("Keep a challenge to a year or less.");
      if (join) await joinIn(tx, me.id, me.month, ch.id);
    });
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Started "${title}".${join ? " You're in." : ""}` };
}

// Joining makes a count goal for you, tied to the challenge, every day through the challenge's
// last day. Like every goal, it starts on the 1st of a month (the month you join, or the
// challenge's first month if that is later), because a goal's monthly target is a full month.
// It counts toward the monthly prize like any other goal. The challenge standings only count
// days inside the challenge's own dates.
async function joinIn(tx: Tx, memberId: string, month: string, challengeId: string) {
  const rows = await tx`
    INSERT INTO public.goals (user_id, title, category, frequency_per_week, unit, start_date, end_date,
                              kind, daily_target, challenge_id)
    SELECT ${memberId}, ch.title, 'Fitness', 7, ch.unit, GREATEST(${month}::date, date_trunc('month', ch.starts_on)::date), ch.ends_on,
           'count', ch.daily_target, ch.id
    FROM public.challenges ch
    JOIN public.profiles p ON p.family_id = ch.family_id AND p.id = ${memberId}
    WHERE ch.id = ${challengeId}
    RETURNING id
  `;
  if (rows.length === 0) throw new UserError("That challenge isn't in your family.");
}

export async function joinChallenge(challengeId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(challengeId)) return { ok: false, message: "Challenge not found." };
  try {
    await sql.begin(async (tx) => {
      const [ch] = await tx<{ ended: boolean }[]>`
        SELECT ends_on < ${me.today}::date AS ended FROM public.challenges
        WHERE id = ${challengeId} AND family_id = ${me.family_id}
      `;
      if (!ch) throw new UserError("Challenge not found.");
      if (ch.ended) throw new UserError("That challenge is over.");
      await joinIn(tx, me.id, me.month, challengeId);
    });
  } catch (err) {
    if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) return { ok: true, message: "You're already in." };
    return fail(err);
  }
  refresh();
  return { ok: true, message: "You're in." };
}
