"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import type { ActionState } from "@/app/actions";
import { Alert, CheckIcon, buttonClass, inputClass, secondaryButtonClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

// Create an account: email and a new password. With an invite code, it rides along so setup can
// fill it in. When Supabase asks for email confirmation, the form is replaced by "check your email".
export function SignUpForm({ action, code }: { action: FormAction; code?: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.ok) return <Alert ok>{state.message}</Alert>;
  return (
    <form action={formAction} className="grid gap-4">
      {code && <input type="hidden" name="code" value={code} />}
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Email</span>
        <input type="email" name="email" required autoComplete="email" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Password</span>
        <input type="password" name="password" required minLength={8} autoComplete="new-password" className={inputClass} />
        <span className="text-muted">At least 8 characters.</span>
      </label>
      <button type="submit" disabled={pending} className={`${buttonClass} mt-1`}>
        {pending ? "Creating…" : "Create account"}
      </button>
      {state && !state.ok && <Alert ok={false}>{state.message}</Alert>}
    </form>
  );
}

// The browser's time zone (e.g. "America/Denver"), so "today" is right for people anywhere.
// Empty on the server; filled in after the page loads. The server falls back to Denver.
const noSubscribe = () => () => {};
function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return ""; // Very old browsers: the server's default is fine.
  }
}
function useTimeZone() {
  return useSyncExternalStore(noSubscribe, browserTimeZone, () => "");
}

function NameField() {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">Your name</span>
      <input name="full_name" required maxLength={60} autoComplete="name" placeholder="First and last name" className={inputClass} />
      <span className="text-muted">Your family sees this.</span>
    </label>
  );
}

// /setup: two big choices, Join (when there's a code, or you have one) and Start.
// The chosen one opens below; the other stays one tap away.
export function SetupForms({
  join,
  create,
  code,
  familyName,
}: {
  join: FormAction;
  create: FormAction;
  code?: string;
  familyName?: string;
}) {
  const [mode, setMode] = useState<"join" | "start">(code ? "join" : "start");
  const [joinState, joinAction, joining] = useActionState(join, null);
  const [startState, startAction, starting] = useActionState(create, null);
  const tz = useTimeZone();

  const choice = (value: "join" | "start", title: string, line: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      aria-pressed={mode === value}
      className={`press flex min-h-20 flex-col items-start justify-center rounded-2xl border-[1.5px] p-3.5 text-left transition-colors ${
        mode === value ? "border-accent-800 bg-accent-100" : "border-divider bg-surface hover:border-accent-500"
      }`}
    >
      <span className="font-semibold">{title}</span>
      <span className="text-sm text-muted">{line}</span>
    </button>
  );

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3">
        {choice("join", "Join a family", "With an invite link or code")}
        {choice("start", "Start a family", "You invite the others")}
      </div>

      {mode === "join" ? (
        <form key="join" action={joinAction} className="rise grid gap-4">
          <input type="hidden" name="timezone" value={tz} />
          {familyName && code ? (
            <p className="rounded-xl bg-success-100 px-3 py-2.5 text-sm text-success-700">
              Joining <span className="font-semibold">{familyName}</span>
            </p>
          ) : null}
          <label className={`grid gap-1.5 text-sm ${familyName && code ? "hidden" : ""}`}>
            <span className="font-medium">Invite code</span>
            <input
              name="code"
              required
              defaultValue={code}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="8 letters and numbers, or the whole link"
              className={inputClass}
            />
          </label>
          <NameField />
          <button type="submit" disabled={joining} className={buttonClass}>
            {joining ? "Joining…" : "Join the family"}
          </button>
          {joinState && !joinState.ok && <Alert ok={false}>{joinState.message}</Alert>}
        </form>
      ) : (
        <form key="start" action={startAction} className="rise grid gap-4">
          <input type="hidden" name="timezone" value={tz} />
          <NameField />
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Family name</span>
            <input name="family_name" maxLength={60} placeholder="The Hansen Family" className={inputClass} />
            <span className="text-muted">Shown at the top of every page. You can change it later.</span>
          </label>
          <button type="submit" disabled={starting} className={buttonClass}>
            {starting ? "Starting…" : "Start the family"}
          </button>
          {startState && !startState.ok && <Alert ok={false}>{startState.message}</Alert>}
        </form>
      )}
    </div>
  );
}

// The invite link with two buttons: Share (the phone's share sheet: Messages, email, and so on)
// and Copy. Share only shows where the browser has one (phones, Safari on a Mac).
export function InviteLink({ url, familyName }: { url: string; familyName: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => false,
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand.
    }
  }
  async function share() {
    try {
      await navigator.share({ title: `Join ${familyName}`, text: `Join ${familyName} on Family Health Tracker:`, url });
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }

  return (
    <div className="grid gap-3">
      <p className="rounded-xl border border-divider bg-background px-3 py-2.5 font-mono text-sm break-all select-all">{url}</p>
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <button type="button" onClick={share} className={buttonClass}>
            Share invite
          </button>
        )}
        <button type="button" onClick={copy} className={canShare ? secondaryButtonClass : buttonClass}>
          {copied ? (
            <>
              <CheckIcon /> Copied
            </>
          ) : (
            "Copy link"
          )}
        </button>
      </div>
    </div>
  );
}

// Rename the family (admins). One field and a Save button on one row.
export function FamilyNameForm({ action, name }: { action: FormAction; name: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="grid gap-2">
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Family name</span>
        <span className="flex gap-2">
          <input name="family_name" required maxLength={60} defaultValue={name} className={inputClass} />
          <button type="submit" disabled={pending} className={secondaryButtonClass}>
            {pending ? "Saving…" : "Save"}
          </button>
        </span>
      </label>
      {state && <Alert ok={state.ok}>{state.message}</Alert>}
    </form>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// A text field with a live "12 / 160" count, so the limit is never a surprise.
function CountedField({
  name,
  label,
  hint,
  max,
  value,
  multiline = false,
  placeholder,
}: {
  name: string;
  label: string;
  hint?: string;
  max: number;
  value: string;
  multiline?: boolean;
  placeholder?: string;
}) {
  const [n, setN] = useState(value.length);
  const props = {
    name,
    maxLength: max,
    defaultValue: value,
    placeholder,
    onChange: (e: { target: { value: string } }) => setN(e.target.value.length),
  };
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className={`tabular-nums text-xs ${n > max - 10 ? "text-foreground" : "text-muted"}`}>
          {n} / {max}
        </span>
      </span>
      {multiline ? <textarea {...props} rows={3} className={`${inputClass} py-2.5`} /> : <input {...props} className={inputClass} />}
      {hint && <span className="text-muted">{hint}</span>}
    </label>
  );
}

export function ProfileForm({
  action,
  values,
}: {
  action: FormAction;
  values: {
    full_name: string;
    bio: string;
    training_for: string;
    favorite_workout: string;
    fun_fact: string;
    birthday_md: string;
  };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [bm, bd] = values.birthday_md ? values.birthday_md.split("-").map(Number) : [0, 0];
  return (
    <form action={formAction} className="grid gap-4">
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Name</span>
        <input name="full_name" required maxLength={60} defaultValue={values.full_name} autoComplete="name" className={inputClass} />
      </label>
      <CountedField name="bio" label="Bio" max={160} value={values.bio} multiline placeholder="A line or two about you." />
      <CountedField name="training_for" label="Training for" max={80} value={values.training_for} placeholder="My first half marathon" />
      <CountedField name="favorite_workout" label="Favorite workout" max={80} value={values.favorite_workout} placeholder="Early morning trail runs" />
      <CountedField name="fun_fact" label="Fun fact" max={120} value={values.fun_fact} placeholder="I've hiked every peak over 13,000 ft in Utah" />
      <fieldset className="grid gap-1.5 text-sm">
        <legend className="mb-1.5 font-medium">Birthday (optional)</legend>
        <span className="grid grid-cols-[2fr_1fr] gap-2">
          <select name="birthday_month" defaultValue={bm || ""} aria-label="Birthday month" className={inputClass}>
            <option value="">Month</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select name="birthday_day" defaultValue={bd || ""} aria-label="Birthday day" className={inputClass}>
            <option value="">Day</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </span>
        <span className="text-muted">Month and day only. Something fun happens on the day.</span>
      </fieldset>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save"}
      </button>
      {state && <Alert ok={state.ok}>{state.message}</Alert>}
    </form>
  );
}
