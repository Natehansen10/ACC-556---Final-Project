"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions";
import { Alert, buttonClass, inputClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

// Leaderboard, family admins: name this month's prize (or next month's, near the end of a month).
export function PrizePlanForm({
  action,
  months,
  defaults,
}: {
  action: FormAction;
  months: { value: string; label: string }[]; // this month, and next month when offered
  defaults: { title: string; details: string };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-2 grid gap-3 sm:grid-cols-2">
      {months.length > 1 ? (
        <fieldset className="flex flex-wrap gap-2 text-sm sm:col-span-2">
          <legend className="mb-1.5 font-medium">For</legend>
          {months.map((m, i) => (
            <label key={m.value} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-divider px-3">
              <input type="radio" name="month" value={m.value} defaultChecked={i === 0} />
              {m.label}
            </label>
          ))}
        </fieldset>
      ) : (
        <input type="hidden" name="month" value={months[0].value} />
      )}
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">The prize</span>
        <input
          name="title"
          required
          minLength={2}
          maxLength={60}
          defaultValue={defaults.title}
          placeholder="e.g. Dinner out, winner picks"
          className={inputClass}
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Details (optional)</span>
        <input
          name="details"
          maxLength={280}
          defaultValue={defaults.details}
          placeholder="e.g. Any restaurant in Provo"
          className={inputClass}
        />
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : "Save prize"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}

// Journey page, family admins: a finish date and a reward for one journey. Both empty clears them.
export function JourneyFinishForm({
  action,
  minDate,
  defaults,
}: {
  action: FormAction;
  minDate: string;
  defaults: { end_date: string; reward: string };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-2 grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
      <FinishFields minDate={minDate} defaults={defaults} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save"}
      </button>
      {state && (
        <div className="sm:col-span-3">
          <Alert ok={state.ok}>{state.message}</Alert>
        </div>
      )}
    </form>
  );
}

// The two boxes, also used inside "Add journey" (components/journey-map.tsx).
export function FinishFields({
  minDate,
  defaults = { end_date: "", reward: "" },
}: {
  minDate?: string;
  defaults?: { end_date: string; reward: string };
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Finish by (optional)</span>
        <input type="date" name="end_date" min={minDate} defaultValue={defaults.end_date} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Reward (optional)</span>
        <input
          name="reward"
          minLength={2}
          maxLength={80}
          defaultValue={defaults.reward}
          placeholder="e.g. Pizza night and a movie"
          className={inputClass}
        />
      </label>
    </>
  );
}
