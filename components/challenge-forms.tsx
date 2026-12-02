"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/app/actions";
import { Alert, buttonClass, inputClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function useResetOnSuccess(state: ActionState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

// Goals page: a goal you count instead of tick ("100 pushups a day").
export function CountGoalForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">What are you counting?</span>
        <input name="title" required minLength={2} maxLength={80} placeholder="e.g. Pushups" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">How many a day</span>
        <input name="daily_target" type="number" inputMode="numeric" required min={1} max={10000} defaultValue={100} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Unit</span>
        <input name="unit" maxLength={20} defaultValue="pushups" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Days per week</span>
        <select name="frequency_per_week" defaultValue="7" className={inputClass}>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n}>
              {n === 7 ? "7 (every day)" : n}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add counted goal"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}

// Goals page: start a family challenge. Defaults to "<Month> Pushups, 100 a day, through the end
// of the month", so the common case is one tap.
export function ChallengeForm({
  action,
  defaultTitle,
  today,
  monthEnd,
}: {
  action: FormAction;
  defaultTitle: string;
  today: string;
  monthEnd: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">Name</span>
        <input name="title" required minLength={2} maxLength={60} defaultValue={defaultTitle} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">How many a day</span>
        <input name="daily_target" type="number" inputMode="numeric" required min={1} max={10000} defaultValue={100} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Unit</span>
        <input name="unit" maxLength={20} defaultValue="pushups" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Starts</span>
        <input name="starts_on" type="date" required min={today} defaultValue={today} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Ends</span>
        <input name="ends_on" type="date" required min={today} defaultValue={monthEnd} className={inputClass} />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
        <input name="join" type="checkbox" defaultChecked className="h-5 w-5 accent-[var(--color-accent-700)]" />
        Join it myself
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Starting…" : "Start the challenge"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}
