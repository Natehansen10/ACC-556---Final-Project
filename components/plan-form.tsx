"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actions";
import { Alert, buttonClass, inputClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

// The workouts people pick most come first, as big pills. The rest sit behind "More".
const MAIN = [
  { value: "walk", label: "Walk" },
  { value: "run", label: "Run" },
  { value: "ride", label: "Ride" },
  { value: "hike", label: "Hike" },
];
const MORE = [
  { value: "swim", label: "Swim" },
  { value: "lift", label: "Lift" },
  { value: "yoga", label: "Yoga" },
  { value: "other", label: "Something else" },
];

const pill = (on: boolean) =>
  `inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-medium press ${
    on ? "border-accent-800 bg-accent-800 text-white" : "border-divider bg-surface hover:bg-accent-100"
  }`;

// Today: plan a workout. Only the workout, the day, and the time are needed. "Who" is the whole
// family (anyone can join) or one person (only the two of you see it).
export function PlanForm({
  action,
  today,
  tomorrow,
  defaultTime,
  people,
}: {
  action: FormAction;
  today: string;
  tomorrow: string;
  defaultTime: string; // "HH:MM", the next half hour
  people: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const [sport, setSport] = useState("walk");
  const [day, setDay] = useState(today);
  // After a plan is saved: empty the form and go back to a walk today.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.ok) {
      setSport("walk");
      setDay(today);
    }
  }
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  const moreOn = MORE.some((m) => m.value === sport);

  return (
    <form ref={ref} action={formAction} className="mt-2 grid gap-4 sm:grid-cols-2">
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">Workout</legend>
        <div className="flex flex-wrap gap-2">
          {MAIN.map((s) => (
            <label key={s.value} className={pill(sport === s.value)}>
              <input type="radio" name="sport" value={s.value} checked={sport === s.value} onChange={() => setSport(s.value)} className="sr-only" />
              {s.label}
            </label>
          ))}
          <label className={`${pill(moreOn)} relative pr-3`}>
            <span className="sr-only">More workouts</span>
            <select
              value={moreOn ? sport : ""}
              onChange={(e) => e.target.value && setSport(e.target.value)}
              className="cursor-pointer appearance-none bg-transparent pr-4 outline-none"
            >
              <option value="" disabled>
                More
              </option>
              {MORE.map((m) => (
                <option key={m.value} value={m.value} className="text-foreground">
                  {m.label}
                </option>
              ))}
            </select>
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute right-3 h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path d="M5 7.5l5 5 5-5" />
            </svg>
          </label>
          {moreOn && <input type="hidden" name="sport" value={sport} />}
        </div>
      </fieldset>

      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">When</legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className={pill(day === today)}>
            <input type="radio" name="day_pick" checked={day === today} onChange={() => setDay(today)} className="sr-only" />
            Today
          </label>
          <label className={pill(day === tomorrow)}>
            <input type="radio" name="day_pick" checked={day === tomorrow} onChange={() => setDay(tomorrow)} className="sr-only" />
            Tomorrow
          </label>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-sm">
          <input
            name="plan_date"
            type="date"
            required
            min={today}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            aria-label="Day"
            className={inputClass}
          />
          <input
            name="start_time"
            type="time"
            required
            defaultValue={defaultTime}
            step={300}
            aria-label="Start time"
            className={inputClass}
          />
        </div>
      </fieldset>

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Who</span>
        <select name="who" defaultValue="" className={inputClass}>
          <option value="">Whole family (anyone can join)</option>
          <optgroup label="Just the two of you">
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Where <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="location" maxLength={80} placeholder="e.g. Kiwanis Park" className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">
          Note <span className="font-normal text-muted">(optional)</span>
        </span>
        <input name="note" maxLength={140} placeholder="e.g. Easy pace, strollers welcome" className={inputClass} />
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Planning…" : "Plan it"}
        </button>
        {state && <Alert ok={state.ok}>{state.message}</Alert>}
      </div>
    </form>
  );
}
