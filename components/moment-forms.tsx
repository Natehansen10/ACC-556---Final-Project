"use client";

import { useActionState, useEffect, useRef, useState } from "react";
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

// Goals page: add a race or a big day. Only the name and the date are required.
export function EventForm({ action, today }: { action: FormAction; today: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">What is it?</span>
        <input name="title" required minLength={2} maxLength={80} placeholder="e.g. Provo Half Marathon" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Kind</span>
        <select name="kind" defaultValue="race" className={inputClass}>
          <option value="race">Race</option>
          <option value="hike">Hike</option>
          <option value="ride">Ride</option>
          <option value="walk">Walk</option>
          <option value="trip">Trip</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Date</span>
        <input name="event_date" type="date" required min={today} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Start time <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="start_time" type="time" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Distance, miles <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="distance_mi" type="number" inputMode="decimal" step="0.1" min="0.1" max="999" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Where <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="location" maxLength={80} placeholder="e.g. Provo Canyon" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Link <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="link" type="url" maxLength={300} placeholder="https://" className={inputClass} />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
        <input name="join" type="checkbox" defaultChecked className="h-5 w-5" />
        I&apos;m in
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add it"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}

// Goals page: a personal milestone. Miles (from Strava) or reps (from your counted goals).
export function MilestoneForm({ action, monthStart, units }: { action: FormAction; monthStart: string; units: string[] }) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  const [metric, setMetric] = useState<"miles" | "reps">("miles");
  const yearStart = `${monthStart.slice(0, 4)}-01-01`;
  const yearEnd = `${monthStart.slice(0, 4)}-12-31`;
  return (
    <form ref={ref} action={formAction} className="grid gap-4 sm:grid-cols-2">
      <fieldset className="grid gap-1.5 text-sm sm:col-span-2">
        <legend className="mb-1.5 font-medium">Count</legend>
        <div className="flex gap-2">
          {(["miles", "reps"] as const).map((m) => (
            <label
              key={m}
              className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 font-medium ${
                metric === m ? "border-accent-700 bg-accent-700 text-white" : "border-divider bg-surface"
              }`}
            >
              <input type="radio" name="metric" value={m} checked={metric === m} onChange={() => setMetric(m)} className="sr-only" />
              {m === "miles" ? "Miles (Strava)" : "Reps"}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Target</span>
        <input
          name="target"
          type="number"
          inputMode="decimal"
          required
          min="1"
          step="any"
          defaultValue={metric === "miles" ? 1000 : 10000}
          key={metric}
          className={inputClass}
        />
      </label>
      {metric === "miles" ? (
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Which miles</span>
          <select name="sport" defaultValue="" className={inputClass}>
            <option value="">Run, ride, walk, and hike</option>
            <option value="Run">Runs only</option>
            <option value="Ride">Rides only</option>
            <option value="Walk">Walks and hikes</option>
          </select>
        </label>
      ) : (
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Counting</span>
          <input name="unit" required maxLength={20} defaultValue={units[0] ?? "pushups"} list="milestone-units" className={inputClass} />
          <datalist id="milestone-units">
            {units.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </label>
      )}
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Counting from</span>
        <input name="start_date" type="date" required defaultValue={yearStart} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Finish by <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="target_date" type="date" defaultValue={yearEnd} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">
          Name <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="title" maxLength={80} placeholder={metric === "miles" ? "e.g. 1,000 miles in 2026" : "e.g. 10,000 pushups"} className={inputClass} />
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding…" : "Add milestone"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}
