"use server";

import { revalidatePath } from "next/cache";
import { payCheerleader } from "@/lib/perks";
import { settleQuietly } from "@/lib/tokens";
import type { TransactionSql } from "postgres";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentMember, getSessionUser } from "@/lib/auth";
import { READ_ONLY_MESSAGE, isDemoVisitor } from "@/lib/demo";
import { cleanInviteCode, familyForCode, newInviteCode } from "@/lib/family";
import { PG_UNDEFINED_COLUMN, PG_UNIQUE_VIOLATION, pgErrorCode, sql } from "@/lib/db";
import { PRIZE_PCT, formatNames } from "@/lib/format";
import { memberProgress } from "@/lib/queries";
import {
  STRAVA_SPORT_TYPES,
  disconnectStrava as forgetStrava,
  importStravaHistory,
  syncFamilyStrava,
  matchGoalToStrava,
  syncStrava,
} from "@/lib/strava";
import { createSupabase } from "@/lib/supabase";

// Every write in the app. Two rules hold for all of them:
//   1. Who you are comes from the login session, never from the form or URL.
//      A Server Action can be called with any arguments, so ids that arrive
//      from the browser are only accepted after SQL checks they're yours.
//   2. Inputs are re-checked here, not just in the form.

export type ActionState = { ok: boolean; message: string } | null;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-\d{2}-01$/;

const SIGNED_OUT: ActionState = { ok: false, message: "Please sign in again." };
const READ_ONLY: ActionState = { ok: false, message: READ_ONLY_MESSAGE };

// Thrown inside a transaction to roll it back with a message for the user.
class UserError extends Error {}

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function fail(err: unknown): ActionState {
  if (err instanceof UserError) return { ok: false, message: err.message };
  console.error(err);
  return { ok: false, message: "Something went wrong saving that. Please try again." };
}

function refresh() {
  revalidatePath("/", "layout");
}

// ------------------------------------------------------------
// Login
// ------------------------------------------------------------
export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = text(formData, "email");
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";
  if (!email || !password) return { ok: false, message: "Enter your email and password." };

  const supabase = await createSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: "Wrong email or password." };
  // Came from an invite link: finish joining (setup) instead of going to Today.
  const code = cleanInviteCode(text(formData, "code"));
  redirect(code ? `/join/${code}` : "/");
}

export async function signOut() {
  const supabase = await createSupabase();
  // The demo login is shared by every visitor: sign out this browser only, not all of them.
  const user = await getSessionUser();
  await supabase.auth.signOut(isDemoVisitor(user?.id) ? { scope: "local" } : undefined);
  redirect("/login");
}

// ------------------------------------------------------------
// Password reset, in two steps:
//   1. /forgot: Supabase emails a reset link. The answer is the same whether or not the email has
//      an account, so the form can't be used to find out who has one.
//   2. The link opens /auth/confirm, which signs the person in for this one purpose and sends them
//      to /reset, where they pick a new password (updatePassword below).
// The emails only reach family members once Supabase has a custom SMTP sender (README, Password reset).
// ------------------------------------------------------------
export async function requestPasswordReset(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = text(formData, "email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "Enter the email you sign in with." };

  // Where the email link comes back to: this same site (localhost, a preview, or production).
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const supabase = await createSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${proto}://${host}/auth/confirm?next=/reset`,
  });
  if (error) {
    // Rate limits and "email not authorized" (no custom SMTP yet) land here. Log the real reason,
    // but tell the person only what they can act on.
    console.error("Password reset email failed:", error.message);
    if (error.status === 429) return { ok: false, message: "Too many reset emails. Wait a few minutes and try again." };
  }
  return { ok: true, message: "If that email has an account, a reset link is on its way. Check your inbox (and spam)." };
}

export async function updatePassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";
  const confirm = typeof formData.get("confirm") === "string" ? String(formData.get("confirm")) : "";
  if (password.length < 8) return { ok: false, message: "Use at least 8 characters." };
  if (password !== confirm) return { ok: false, message: "The two passwords don't match." };

  const supabase = await createSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "That reset link has expired. Ask for a new one." };
  if (isDemoVisitor(user.id)) return READ_ONLY;
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { ok: false, message: "That's your current password. Pick a new one." };
    if (error.code === "weak_password") return { ok: false, message: "That password is too easy to guess. Try a longer one." };
    console.error("Password update failed:", error.message);
    return { ok: false, message: "Couldn't save the new password. Try again." };
  }
  redirect("/?password=updated");
}

// The address of this site (localhost, a preview, or production), for links in emails.
async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

// ------------------------------------------------------------
// Accounts: sign up, then start a family or join one with an invite code.
// Sign-up only makes a login. The profile (name, family) is made on /setup, so a login that never
// finishes setup sees nothing. One family per person: setup refuses if you already have one.
// ------------------------------------------------------------
export async function signUp(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = text(formData, "email");
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";
  const code = cleanInviteCode(text(formData, "code"));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "Enter a valid email." };
  if (password.length < 8) return { ok: false, message: "Use a password of at least 8 characters." };

  const next = code ? `/setup?code=${code}` : "/setup";
  const supabase = await createSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteOrigin()}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    if (error.code === "user_already_exists") return { ok: false, message: "That email already has an account. Sign in instead." };
    if (error.code === "weak_password") return { ok: false, message: "That password is too easy to guess. Try a longer one." };
    if (error.code === "signup_disabled") return { ok: false, message: "New accounts are turned off right now. Ask your family admin." };
    console.error("Sign-up failed:", error.code, error.message);
    return { ok: false, message: "Couldn't create the account. Try again in a minute." };
  }
  // Email confirmation on (Supabase setting): no session yet, the email link finishes sign-up.
  if (!data.session) {
    return { ok: true, message: `Almost done. We sent a link to ${email}. Open it on this phone to finish.` };
  }
  redirect(next);
}

// Shared by createFamily and joinFamily: the name and time zone from the setup form.
function setupFields(formData: FormData): { name: string; timezone: string } | string {
  const name = text(formData, "full_name").replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) return "Enter your name (60 characters at most).";
  const tz = text(formData, "timezone");
  return { name, timezone: /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+$/.test(tz) ? tz : "America/Denver" };
}

// The profile row for a new person, or an existing login that has no family yet. Refuses to move
// someone who already belongs to a family. The time zone is checked against Postgres' own list.
async function joinAs(
  tx: TransactionSql,
  userId: string,
  name: string,
  timezone: string,
  familyId: string,
  role: "admin" | "member",
) {
  const rows = await tx`
    INSERT INTO public.profiles (id, full_name, family_id, role, timezone)
    VALUES (${userId}, ${name}, ${familyId}, ${role},
            COALESCE((SELECT name FROM pg_timezone_names WHERE name = ${timezone}), 'America/Denver'))
    ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        family_id = EXCLUDED.family_id,
        role      = EXCLUDED.role,
        timezone  = EXCLUDED.timezone
    WHERE public.profiles.family_id IS NULL
    RETURNING id
  `;
  if (rows.length === 0) throw new UserError("You're already in a family.");
}

export async function createFamily(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return SIGNED_OUT;
  if (isDemoVisitor(user.id)) return READ_ONLY;
  const fields = setupFields(formData);
  if (typeof fields === "string") return { ok: false, message: fields };
  let familyName = text(formData, "family_name").replace(/\s+/g, " ");
  if (!familyName) familyName = `The ${fields.name.split(" ").pop()} Family`;
  if (familyName.length > 60) return { ok: false, message: "Keep the family name to 60 characters." };
  try {
    await sql.begin(async (tx) => {
      const [f] = await tx<{ id: string }[]>`
        INSERT INTO public.families (name, created_by, invite_code)
        VALUES (${familyName}, ${user.id}, ${newInviteCode()})
        RETURNING id
      `;
      await joinAs(tx, user.id, fields.name, fields.timezone, f.id, "admin");
    });
  } catch (err) {
    return fail(err);
  }
  refresh();
  redirect("/family?welcome=1");
}

export async function joinFamily(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return SIGNED_OUT;
  if (isDemoVisitor(user.id)) return READ_ONLY;
  const fields = setupFields(formData);
  if (typeof fields === "string") return { ok: false, message: fields };
  const code = cleanInviteCode(text(formData, "code"));
  const family = code ? await familyForCode(code) : null;
  if (!family) return { ok: false, message: "That invite code doesn't match a family. Check it, or ask for a new link." };
  try {
    await sql.begin((tx) => joinAs(tx, user.id, fields.name, fields.timezone, family.id, "member"));
  } catch (err) {
    return fail(err);
  }
  refresh();
  redirect("/?joined=1");
}

// ------------------------------------------------------------
// Profile (/profile): photo, name, a short bio, three prompts, birthday.
// ------------------------------------------------------------
const MAX_PHOTO_BYTES = 400_000; // the browser makes a 512 x 512 JPEG, usually 40 to 80 KB

export async function savePhoto(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const file = formData.get("photo");
  if (!(file instanceof Blob) || file.size === 0) return { ok: false, message: "Pick a photo first." };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, message: "That photo is too large. Try another one." };
  const bytes = Buffer.from(await file.arrayBuffer());
  // A JPEG starts with FF D8 FF. Anything else didn't come from the photo picker.
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return { ok: false, message: "That file isn't a photo the app can use." };
  }
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO public.profile_photos (profile_id, image)
      VALUES (${me.id}, ${bytes})
      ON CONFLICT (profile_id) DO UPDATE SET image = EXCLUDED.image, updated_at = now()
    `;
    await tx`
      UPDATE public.profiles
      SET avatar_url = '/api/photo/' || id::text || '?v=' || floor(extract(epoch FROM now()))::bigint::text
      WHERE id = ${me.id}
    `;
  });
  refresh();
  return { ok: true, message: "Photo saved." };
}

export async function removePhoto(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  await sql.begin(async (tx) => {
    await tx`DELETE FROM public.profile_photos WHERE profile_id = ${me.id}`;
    await tx`UPDATE public.profiles SET avatar_url = NULL WHERE id = ${me.id}`;
  });
  refresh();
  return { ok: true, message: "Photo removed." };
}

// Optional text: trimmed, inner runs of spaces collapsed, empty becomes NULL.
function optional(formData: FormData, key: string, max: number): string | null | UserError {
  const v = text(formData, key).replace(/\s+/g, " ");
  if (v.length > max) return new UserError(`Keep that to ${max} characters.`);
  return v || null;
}

export async function saveProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const name = text(formData, "full_name").replace(/\s+/g, " ");
  if (!name || name.length > 60) return { ok: false, message: "Enter your name (60 characters at most)." };
  const fields = {
    bio: optional(formData, "bio", 160),
    training_for: optional(formData, "training_for", 80),
    favorite_workout: optional(formData, "favorite_workout", 80),
    fun_fact: optional(formData, "fun_fact", 120),
  };
  for (const v of Object.values(fields)) if (v instanceof UserError) return { ok: false, message: v.message };
  // Birthday: a month and a day from two selects, or neither.
  const month = text(formData, "birthday_month");
  const day = text(formData, "birthday_day");
  let birthday: string | null = null;
  if (month || day) {
    const m = Number(month), d = Number(day);
    const daysIn = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1 || d > daysIn[m - 1]) {
      return { ok: false, message: "Pick both a month and a day for your birthday, or neither." };
    }
    birthday = `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  await sql`
    UPDATE public.profiles
    SET full_name        = ${name},
        bio              = ${fields.bio as string | null},
        training_for     = ${fields.training_for as string | null},
        favorite_workout = ${fields.favorite_workout as string | null},
        fun_fact         = ${fields.fun_fact as string | null},
        birthday_md      = ${birthday}
    WHERE id = ${me.id}
  `;
  refresh();
  return { ok: true, message: "Saved." };
}

// ------------------------------------------------------------
// Family page (/family). Admins manage; anyone can leave.
// ------------------------------------------------------------
const ADMINS_ONLY: ActionState = { ok: false, message: "Only a family admin can do that." };

export async function renameFamily(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  const name = text(formData, "family_name").replace(/\s+/g, " ");
  if (!name || name.length > 60) return { ok: false, message: "Enter a family name (60 characters at most)." };
  await sql`UPDATE public.families SET name = ${name} WHERE id = ${me.family_id}`;
  refresh();
  return { ok: true, message: "Renamed." };
}

// A new link. The old one stops working at once, for anyone who hasn't joined yet.
export async function resetInviteCode(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  await sql`UPDATE public.families SET invite_code = ${newInviteCode()} WHERE id = ${me.family_id}`;
  refresh();
  return { ok: true, message: "New link made. The old one no longer works." };
}

// How many admins the family has, besides `exceptId`. A family always keeps at least one.
async function otherAdmins(familyId: string, exceptId: string): Promise<number> {
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM public.profiles
    WHERE family_id = ${familyId} AND role = 'admin' AND id <> ${exceptId}
  `;
  return n;
}

export async function setMemberRole(
  memberId: string,
  role: "admin" | "member",
  _prev: ActionState,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  if (!UUID_RE.test(memberId) || (role !== "admin" && role !== "member")) return { ok: false, message: "Person not found." };
  if (role === "member" && (await otherAdmins(me.family_id, memberId)) === 0) {
    return { ok: false, message: "The family needs at least one admin. Make someone else an admin first." };
  }
  const rows = await sql`
    UPDATE public.profiles SET role = ${role}
    WHERE id = ${memberId} AND family_id = ${me.family_id}
    RETURNING id
  `;
  if (rows.length === 0) return { ok: false, message: "Person not found." };
  refresh();
  return { ok: true, message: role === "admin" ? "Now an admin." : "No longer an admin." };
}

// Removing someone (or leaving) only unlinks them from the family: their login, goals, and
// check-ins stay with them, and they see /setup next time, where they can join or start a family.
// Past prizes they won stay on the record.
export async function removeMember(memberId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return ADMINS_ONLY;
  if (!UUID_RE.test(memberId) || memberId === me.id) return { ok: false, message: "Use Leave the family to remove yourself." };
  const rows = await sql`
    UPDATE public.profiles SET family_id = NULL, role = 'member'
    WHERE id = ${memberId} AND family_id = ${me.family_id}
    RETURNING id
  `;
  if (rows.length === 0) return { ok: false, message: "Person not found." };
  refresh();
  return { ok: true, message: "Removed from the family." };
}

export async function leaveFamily(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  const [{ others }] = await sql<{ others: number }[]>`
    SELECT count(*)::int AS others FROM public.profiles WHERE family_id = ${me.family_id} AND id <> ${me.id}
  `;
  if (me.role === "admin" && others > 0 && (await otherAdmins(me.family_id, me.id)) === 0) {
    return { ok: false, message: "You're the only admin. Make someone else an admin before you leave." };
  }
  await sql`UPDATE public.profiles SET family_id = NULL, role = 'member' WHERE id = ${me.id}`;
  refresh();
  redirect("/setup");
}

// ------------------------------------------------------------
// Check-ins (Today page). Rule: only today or yesterday, only your own goals, and never in a
// month whose prize has already been awarded.
// ------------------------------------------------------------
async function checkDay(memberId: string, goalId: string, date: string) {
  const [goal] = await sql<
    { start_date: string; end_date: string | null; paused: boolean; awarded: boolean; today: string; yesterday: string }[]
  >`
    SELECT g.start_date::text,
           g.end_date::text,
           EXISTS (SELECT 1 FROM public.goal_pauses gp
                   WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL) AS paused,
           -- Has the prize for this date's month already been awarded? Then the month is closed.
           EXISTS (SELECT 1 FROM public.monthly_prizes pr
                   WHERE pr.family_id = p.family_id
                     AND pr.month = date_trunc('month', ${date}::date)::date) AS awarded,
           (now() AT TIME ZONE p.timezone)::date::text       AS today,
           ((now() AT TIME ZONE p.timezone)::date - 1)::text AS yesterday
    FROM public.goals g
    JOIN public.profiles p ON p.id = g.user_id
    WHERE g.id = ${goalId} AND g.user_id = ${memberId}
  `;
  if (!goal) return "That isn't one of your goals.";
  if (goal.paused) return "That goal is paused. Resume it on the Goals page first.";
  if (date !== goal.today && date !== goal.yesterday) {
    return "You can only check in for today or yesterday.";
  }
  // On the 1st, "yesterday" is last month. Once that month's prize is awarded it can't change,
  // so the saved winners always match the board.
  if (goal.awarded) return "That month's prize has been awarded, so it can't be changed.";
  if (date < goal.start_date) return `That goal starts on ${goal.start_date}.`;
  if (goal.end_date !== null && date > goal.end_date) return "That goal has ended.";
  return null;
}

export async function logCheckin(
  goalId: string,
  date: string,
  _prev: ActionState,
  formData?: FormData,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  const note = formData ? text(formData, "note") : "";
  if (note.length > 280) return { ok: false, message: "Keep the note under 280 characters." };

  try {
    const problem = await checkDay(me.id, goalId, date);
    if (problem) return { ok: false, message: problem };
    await sql`
      INSERT INTO public.checkins (goal_id, checkin_date, note)
      VALUES (${goalId}, ${date}, ${note || null})
    `;
  } catch (err) {
    if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
      return { ok: false, message: "Already checked in for that day." };
    }
    return fail(err);
  }
  // The game (sql/26): pay or take back tokens now, so the coins fly while you watch.
  await settleQuietly(me.id, me.timezone, me.today);
  refresh();
  return { ok: true, message: "Checked in." };
}

export async function undoCheckin(
  goalId: string,
  date: string,
  _prev: ActionState,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };

  try {
    const problem = await checkDay(me.id, goalId, date);
    if (problem) return { ok: false, message: problem };
    await sql`
      DELETE FROM public.checkins
      WHERE goal_id = ${goalId} AND checkin_date = ${date}
    `;
  } catch (err) {
    return fail(err);
  }
  // The game (sql/26): pay or take back tokens now, so the coins fly while you watch.
  await settleQuietly(me.id, me.timezone, me.today);
  refresh();
  return { ok: true, message: "Check-in removed." };
}

// ------------------------------------------------------------
// Cheers (Today page). You cheer someone else's check-in, once.
// ------------------------------------------------------------
// The INSERT ... SELECT only finds the check-in when it belongs to someone ELSE in YOUR family,
// so a made-up id, your own check-in, or another family's check-in inserts nothing.
// ON CONFLICT DO NOTHING: tapping twice is harmless (the primary key allows one cheer each).
export async function cheer(checkinId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(checkinId)) return { ok: false, message: "Check-in not found." };
  try {
    const rows = await sql`
      INSERT INTO public.cheers (checkin_id, from_user_id)
      SELECT c.id, ${me.id}
      FROM public.checkins c
      JOIN public.goals g    ON g.id = c.goal_id
      JOIN public.profiles p ON p.id = g.user_id
      WHERE c.id = ${checkinId}
        AND p.family_id = ${me.family_id}
        AND g.user_id <> ${me.id}
      ON CONFLICT DO NOTHING
      RETURNING checkin_id
    `;
    if (rows.length === 0) {
      // Either already cheered (fine) or not cheerable. Tell the two apart.
      const [mine] = await sql`
        SELECT 1 FROM public.cheers WHERE checkin_id = ${checkinId} AND from_user_id = ${me.id}
      `;
      if (!mine) return { ok: false, message: "That check-in was undone." };
    } else {
      // The game's Cheerleader perk (sql/27): 0.5 game laps to the person cheered. Never blocks a cheer.
      await payCheerleader(me.id, checkinId).catch(() => {});
    }
  } catch (err) {
    return fail(err);
  }
  // The game (sql/26): pay or take back tokens now, so the coins fly while you watch.
  await settleQuietly(me.id, me.timezone, me.today);
  refresh();
  return { ok: true, message: "Cheered." };
}

export async function uncheer(checkinId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(checkinId)) return { ok: false, message: "Check-in not found." };
  try {
    await sql`
      DELETE FROM public.cheers WHERE checkin_id = ${checkinId} AND from_user_id = ${me.id}
    `;
  } catch (err) {
    return fail(err);
  }
  // The game (sql/26): pay or take back tokens now, so the coins fly while you watch.
  await settleQuietly(me.id, me.timezone, me.today);
  refresh();
  return { ok: true, message: "Cheer removed." };
}

// "Thanks": marks every cheer on your own check-ins as seen, so the banner goes away.
export async function thankCheers(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  try {
    await sql`
      UPDATE public.cheers ch
      SET seen_at = now()
      FROM public.checkins c
      JOIN public.goals g ON g.id = c.goal_id
      WHERE c.id = ch.checkin_id
        AND g.user_id = ${me.id}
        AND ch.seen_at IS NULL
    `;
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Seen." };
}

// ------------------------------------------------------------
// Goals (Goals page). Only your own.
// ------------------------------------------------------------
export async function createGoal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;

  const title = text(formData, "title");
  const category = text(formData, "category");
  const unit = text(formData, "unit");
  const frequency = Number(text(formData, "frequency_per_week"));
  const strava = stravaType(text(formData, "strava_sport_type"));

  if (title.length < 2 || title.length > 80) {
    return { ok: false, message: "Give the goal a name (2 to 80 characters)." };
  }
  if (category.length > 40 || unit.length > 30) {
    return { ok: false, message: "Category or unit is too long." };
  }
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 7) {
    return { ok: false, message: "Times per week must be 1 to 7." };
  }
  if (strava === undefined) return { ok: false, message: "Pick a Strava activity type from the list." };

  let matched = 0;
  try {
    // A goal counts the full month it starts in (the target is a full month), so it starts on
    // the 1st of this month in your timezone. Hand check-ins are still today or yesterday only.
    const [goal] = await sql<{ id: string }[]>`
      INSERT INTO public.goals (user_id, title, category, frequency_per_week, unit, start_date, strava_sport_type)
      VALUES (${me.id}, ${title}, ${category || null}, ${frequency}, ${unit || null}, ${me.month}, ${strava})
      RETURNING id
    `;
    if (strava) matched = await matchGoalToStrava(me.id, goal.id);
  } catch (err) {
    return fail(err);
  }
  refresh();
  return {
    ok: true,
    message: matched > 0 ? `Added "${title}" with ${matched} check-in${matched === 1 ? "" : "s"} from Strava.` : `Added "${title}".`,
  };
}

// Renaming changes only the goal's title. Its check-ins, target, and history stay exactly as
// they are, because everything else points at the goal's id, not its name.
export async function renameGoal(
  goalId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  const title = text(formData, "title");
  if (title.length < 2 || title.length > 80) {
    return { ok: false, message: "Give the goal a name (2 to 80 characters)." };
  }
  try {
    const rows = await sql`
      UPDATE public.goals
      SET title = ${title}
      WHERE id = ${goalId} AND user_id = ${me.id}
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "Goal not found." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Renamed." };
}

// Ending a goal sets end_date to today. It still counts for this month and
// every earlier month, so history stays the same. Ending is permanent
// (pausing is the one you can undo): to change a goal, end it and add a new one.
export async function endGoal(goalId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  try {
    const rows = await sql`
      UPDATE public.goals
      SET end_date = GREATEST(${me.today}::date, start_date)
      WHERE id = ${goalId}
        AND user_id = ${me.id}
        AND end_date IS NULL
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "That goal has already ended." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Goal ended." };
}

// Pausing adds a goal_pauses row starting today. Check-ins are kept. From today the goal is off
// the Today board, Strava stops checking it in, and paused days come out of the month's target
// (the view does that math). Earlier days and months are untouched.
export async function pauseGoal(goalId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  try {
    const rows = await sql`
      INSERT INTO public.goal_pauses (goal_id, paused_on)
      SELECT g.id, GREATEST(${me.today}::date, g.start_date)
      FROM public.goals g
      WHERE g.id = ${goalId}
        AND g.user_id = ${me.id}
        AND g.end_date IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.goal_pauses gp
                        WHERE gp.goal_id = g.id AND gp.resumed_on IS NULL)
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "That goal is already paused or has ended." };
  } catch (err) {
    if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
      return { ok: false, message: "That goal is already paused." };
    }
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Goal paused." };
}

// Resuming closes the open pause: the goal counts again from today. Resuming on the same day
// it was paused removes the pause, as if it never happened.
export async function resumeGoal(goalId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  try {
    const resumed = await sql.begin(async (tx) => {
      const sameDay = await tx`
        DELETE FROM public.goal_pauses gp
        USING public.goals g
        WHERE g.id = gp.goal_id
          AND g.id = ${goalId}
          AND g.user_id = ${me.id}
          AND gp.resumed_on IS NULL
          AND gp.paused_on >= ${me.today}::date
        RETURNING gp.id
      `;
      if (sameDay.length > 0) return true;
      const rows = await tx`
        UPDATE public.goal_pauses gp
        SET resumed_on = ${me.today}::date
        FROM public.goals g
        WHERE g.id = gp.goal_id
          AND g.id = ${goalId}
          AND g.user_id = ${me.id}
          AND gp.resumed_on IS NULL
        RETURNING gp.id
      `;
      return rows.length > 0;
    });
    if (!resumed) return { ok: false, message: "That goal isn't paused." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Goal resumed." };
}

// Deleting removes the goal and everything that hangs off it: its check-ins and pauses go with
// it (ON DELETE CASCADE). It can't be undone, and past months are recalculated without it.
// Prizes already awarded stay. To stop a goal but keep its history, pause or end it instead.
export async function deleteGoal(goalId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  try {
    const rows = await sql`
      DELETE FROM public.goals g
      WHERE g.id = ${goalId}
        AND g.user_id = ${me.id}
      RETURNING g.id
    `;
    if (rows.length === 0) return { ok: false, message: "Goal not found." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Goal deleted." };
}

// ------------------------------------------------------------
// Strava. Connecting happens in app/strava/connect and app/strava/callback.
// ------------------------------------------------------------
// "" = manual only (NULL); otherwise must be one of the allowed types; undefined = invalid.
function stravaType(value: string): string | null | undefined {
  if (value === "") return null;
  return (STRAVA_SPORT_TYPES as readonly string[]).includes(value) ? value : undefined;
}

// Which Strava activities count for one of your goals. Changing it only affects activities
// imported from now on; earlier check-ins stay as they are.
export async function setGoalStrava(
  goalId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (!UUID_RE.test(goalId)) return { ok: false, message: "Goal not found." };
  const strava = stravaType(text(formData, "strava_sport_type"));
  if (strava === undefined) return { ok: false, message: "Pick a Strava activity type from the list." };
  let matched = 0;
  try {
    const rows = await sql`
      UPDATE public.goals
      SET strava_sport_type = ${strava}
      WHERE id = ${goalId} AND user_id = ${me.id}
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "Goal not found." };
    // Count this month's already-imported activities for this goal right away.
    matched = strava ? await matchGoalToStrava(me.id, goalId) : 0;
  } catch (err) {
    return fail(err);
  }
  refresh();
  if (!strava) return { ok: true, message: "Manual check-ins only." };
  return {
    ok: true,
    message:
      matched > 0
        ? `Saved. ${matched} check-in${matched === 1 ? "" : "s"} added from Strava.`
        : "Saved. New matching activities will check in.",
  };
}

export async function syncStravaNow(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  try {
    const result = await syncStrava(me, true);
    refresh();
    if (!result) return { ok: false, message: "Strava isn't connected." };
    return {
      ok: true,
      message:
        result.imported === 0
          ? "Up to date."
          : `${result.imported} new ${result.imported === 1 ? "activity" : "activities"}, ${result.checkedIn} check-in${result.checkedIn === 1 ? "" : "s"}.`,
    };
  } catch (err) {
    console.error(err);
    return { ok: false, message: "Couldn't reach Strava. Try again in a minute." };
  }
}

// Volume page: save the past year of your own Strava activities (totals only are shown).
export async function importMyStravaHistory(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  try {
    const imported = await importStravaHistory(me);
    refresh();
    if (imported === null) return { ok: false, message: "Strava isn't connected." };
    return {
      ok: true,
      message:
        imported === 0
          ? "Your past year is already here."
          : `Imported ${imported} ${imported === 1 ? "activity" : "activities"} from the past year.`,
    };
  } catch (err) {
    console.error(err);
    return { ok: false, message: "Couldn't reach Strava. Try again in a minute." };
  }
}

// Volume page, family admin only: sync and import the past year for everyone who connected Strava.
export async function syncEveryoneStrava(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return { ok: false, message: "Only a family admin can sync everyone." };
  try {
    const r = await syncFamilyStrava(me.family_id);
    refresh();
    if (r.people === 0) return { ok: false, message: "No one has connected Strava yet." };
    const done = r.people - r.failed.length;
    const added = `${r.imported} new ${r.imported === 1 ? "activity" : "activities"}`;
    if (r.failed.length > 0) {
      return {
        ok: false,
        message: `Synced ${done} of ${r.people} people (${added}). Couldn't reach Strava for ${formatNames(r.failed)}. They may need to connect again.`,
      };
    }
    return { ok: true, message: `Synced ${done} ${done === 1 ? "person" : "people"}: ${added}.` };
  } catch (err) {
    console.error(err);
    return { ok: false, message: "Couldn't sync. Try again in a minute." };
  }
}

// Today, the refresh button on the Family pulse (anyone in the family): pull this month's Strava
// activities for everyone who connected, so their check-ins show on the pulse without each
// person opening the app. Skips the past-year import that "Sync everyone" on Volume does.
// Cooldown: anyone synced in the last 30 seconds is left out, so spamming the button does nothing.
const PULSE_COOLDOWN_SECONDS = 30;

export async function refreshFamilyPulse(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  try {
    const r = await syncFamilyStrava(me.family_id, { history: false, cooldownSeconds: PULSE_COOLDOWN_SECONDS });
    refresh();
    if (r.people === 0) return { ok: false, message: "No one has connected Strava yet." };
    if (r.fresh === r.people) return { ok: true, message: "Just refreshed. Try again in a few seconds." };
    if (r.failed.length > 0) {
      return {
        ok: false,
        message: `Couldn't reach Strava for ${formatNames(r.failed)}. They may need to connect again.`,
      };
    }
    return {
      ok: true,
      message:
        r.checkedIn === 0
          ? "Up to date. No new check-ins from Strava."
          : `${r.checkedIn} new check-in${r.checkedIn === 1 ? "" : "s"} from Strava.`,
    };
  } catch (err) {
    console.error(err);
    return { ok: false, message: "Couldn't reach Strava. Try again in a minute." };
  }
}

// Journey page, family admin only: add a family journey (a shared distance goal).
// The family can track several at once (up to 8); each counts miles from its own start date.
export async function setJourney(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return { ok: false, message: "Only a family admin can set the journey." };
  const title = text(formData, "title");
  const target = Number(text(formData, "target_miles"));
  const start = text(formData, "start_date");
  if (title.length < 2 || title.length > 60) {
    return { ok: false, message: "Give the journey a name (2 to 60 characters)." };
  }
  if (!Number.isInteger(target) || target < 1 || target > 100000) {
    return { ok: false, message: "Miles must be a whole number from 1 to 100,000." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start > me.today) {
    return { ok: false, message: "Pick a start date that is today or earlier." };
  }
  // Optional (sql/23): a finish date and a reward for making it in time.
  const endDate = text(formData, "end_date") || null;
  const reward = text(formData, "reward") || null;
  if (endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < start)) {
    return { ok: false, message: "Pick a finish date on or after the start date." };
  }
  if (reward && (reward.length < 2 || reward.length > 80)) {
    return { ok: false, message: "Keep the reward to 2 to 80 characters." };
  }
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM public.family_journeys WHERE family_id = ${me.family_id}
  `;
  if (n >= 8) return { ok: false, message: "That's 8 journeys already. Delete one to add another." };

  // From the map (optional): where it starts and ends, and the road between them.
  // All four coordinates or none; anything off the globe is ignored rather than saved.
  const coord = (key: string, max: number) => {
    const raw = text(formData, key);
    const v = Number(raw);
    return raw !== "" && Number.isFinite(v) && Math.abs(v) <= max ? Math.round(v * 1e5) / 1e5 : null;
  };
  const startLat = coord("start_lat", 90);
  const startLng = coord("start_lng", 180);
  const endLat = coord("end_lat", 90);
  const endLng = coord("end_lng", 180);
  const onMap = startLat !== null && startLng !== null && endLat !== null && endLng !== null;
  const routeRaw = text(formData, "route_polyline");
  // An encoded polyline is plain printable text. Anything else, or anything huge, is dropped.
  const route = onMap && routeRaw.length > 0 && routeRaw.length <= 20000 && /^[\x3f-\x7e]+$/.test(routeRaw) ? routeRaw : null;

  try {
    let rows: { id: string }[];
    if (onMap) {
      try {
        rows = await sql<{ id: string }[]>`
          INSERT INTO public.family_journeys
            (family_id, title, target_miles, start_date, created_by, start_lat, start_lng, end_lat, end_lng, route_polyline)
          VALUES (${me.family_id}, ${title}, ${target}, ${start}, ${me.id},
                  ${startLat}, ${startLng}, ${endLat}, ${endLng}, ${route})
          RETURNING id
        `;
      } catch (err) {
        // sql/13_journey_map.sql hasn't been run yet: save the journey without its map.
        if (pgErrorCode(err) !== PG_UNDEFINED_COLUMN) throw err;
        rows = await sql<{ id: string }[]>`
          INSERT INTO public.family_journeys (family_id, title, target_miles, start_date, created_by)
          VALUES (${me.family_id}, ${title}, ${target}, ${start}, ${me.id})
          RETURNING id
        `;
      }
    } else {
      rows = await sql<{ id: string }[]>`
        INSERT INTO public.family_journeys (family_id, title, target_miles, start_date, created_by)
        VALUES (${me.family_id}, ${title}, ${target}, ${start}, ${me.id})
        RETURNING id
      `;
    }
    if (endDate || reward) {
      await sql`
        UPDATE public.family_journeys SET end_date = ${endDate}, reward = ${reward}
        WHERE id = ${rows[0].id}
      `;
    }
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: `Journey set: ${title}.` };
}

// Journey page, family admin only: stop tracking one journey.
// Nobody's Strava activities or check-ins are touched: a journey is only a name, a distance,
// a start date, and its route. The family_id check means an id from another family deletes nothing.
export async function deleteJourney(journeyId: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return { ok: false, message: "Only a family admin can delete a journey." };
  if (!UUID_RE.test(journeyId)) return { ok: false, message: "Journey not found." };
  try {
    const rows = await sql`
      DELETE FROM public.family_journeys
      WHERE id = ${journeyId} AND family_id = ${me.family_id}
      RETURNING id
    `;
    if (rows.length === 0) return { ok: false, message: "That journey was already deleted." };
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Journey deleted." };
}

export async function disconnectStrava(_prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  try {
    await forgetStrava(me.id);
  } catch (err) {
    return fail(err);
  }
  refresh();
  return { ok: true, message: "Strava disconnected." };
}

// ------------------------------------------------------------
// Monthly prize (Leaderboard page). Family admins only.
// ------------------------------------------------------------
// Rule: everyone whose completion rate for the month is ABOVE 90% (PRIZE_PCT) wins.
// That can be several people (one winner row each) or no one. If no one is above 90%,
// the prize is still saved as awarded, with no winner rows, so the month is closed.
// Runs in one transaction, so a prize is never saved without its winners.
export async function awardPrize(month: string, _prev: ActionState): Promise<ActionState> {
  const me = await getCurrentMember();
  if (!me) return SIGNED_OUT;
  if (isDemoVisitor(me.id)) return READ_ONLY;
  if (me.role !== "admin") return { ok: false, message: "Only a family admin can award the prize." };
  if (!MONTH_RE.test(month)) return { ok: false, message: "Unknown month." };
  const familyId = me.family_id;

  let winners: string[] = [];
  try {
    await sql.begin(async (tx) => {
      const [check] = await tx<{ ended: boolean }[]>`
        SELECT (${month}::date + INTERVAL '1 month') <= ${me.today}::date AS ended
      `;
      if (!check.ended) throw new UserError("The month isn't over yet.");

      const [prize] = await tx<{ id: string }[]>`
        INSERT INTO public.monthly_prizes (family_id, month)
        VALUES (${familyId}, ${month})
        ON CONFLICT (family_id, month) DO NOTHING
        RETURNING id
      `;
      if (!prize) throw new UserError("This prize was already awarded.");

      const rows = await tx<{ full_name: string }[]>`
        WITH member_progress AS (${memberProgress(tx, familyId, month)}),
        qualified AS (
            SELECT id, full_name
            FROM member_progress
            WHERE target > 0   -- no goals that month = no rate, so no prize
              AND 100.0 * checkins / target > ${PRIZE_PCT}::numeric   -- above 90%, not equal to it
        ),
        inserted AS (
            INSERT INTO public.monthly_prize_winners (prize_id, user_id)
            SELECT ${prize.id}, id FROM qualified
            RETURNING user_id
        )
        SELECT q.full_name
        FROM inserted i
        JOIN qualified q ON q.id = i.user_id
        ORDER BY q.full_name
      `;
      winners = rows.map((r) => r.full_name);
    });
  } catch (err) {
    return fail(err);
  }
  refresh();
  return {
    ok: true,
    message:
      winners.length > 0
        ? `Awarded to ${formatNames(winners)}.`
        : `No one finished above ${PRIZE_PCT}%, so no prize this month.`,
  };
}
