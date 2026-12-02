"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { buzz } from "./social";
import { Alert, CheckIcon, inputClass, quietButtonClass } from "./ui";

type ButtonAction = (prev: ActionState) => Promise<ActionState>;
type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const SPECKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const STEPS = [10, 25, 50] as const;
const R = 17;
const C = 2 * Math.PI * R;

// Today: a count goal ("Pushups, 100 a day") as one big pill.
//   * One tap logs the rest of the day's number (100 the first time) and the ring fills.
//   * Reaching the number turns the pill olive, pops the check, and throws a small burst, once.
//   * Tap a finished pill to take back the last set.
//   * The round + beside it opens the stepper for partial sets: +10, +25, +50, or any number.
//   * Each set shows as a segment in the thin bar under the name, so a day of 4 x 25 looks like it.
// Everything moves the moment you tap; the server's answer only corrects it if something failed.
export function RepButton({
  title,
  unit,
  target,
  sets,
  logRest,
  logStep,
  logTyped,
  undoLast,
}: {
  title: string;
  unit: string;
  target: number;
  sets: number[]; // today's sets, oldest first
  logRest: ButtonAction;
  logStep: Record<(typeof STEPS)[number], ButtonAction>;
  logTyped: FormAction;
  undoLast: ButtonAction;
}) {
  const [shown, change] = useOptimistic(sets, (cur: number[], d: number | "undo") =>
    d === "undo" ? cur.slice(0, -1) : [...cur, d],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const total = shown.reduce((a, b) => a + b, 0);
  const done = total >= target;
  const rest = done ? target : target - total;

  // The burst plays only when this tap crosses the line, never on page load.
  const wasDone = useRef(done);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (done && !wasDone.current) {
      setCelebrate(true);
      buzz([14, 50, 14, 50, 36]);
      const t = setTimeout(() => setCelebrate(false), 1000);
      wasDone.current = done;
      return () => clearTimeout(t);
    }
    wasDone.current = done;
  }, [done]);

  function run(action: ButtonAction, delta: number | "undo") {
    setError(null);
    start(async () => {
      change(delta);
      const res = await action(null);
      if (res && !res.ok) setError(res.message);
    });
  }

  const n = (x: number) => x.toLocaleString("en-US");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={pending}
          aria-pressed={done}
          aria-label={
            done
              ? `${title} completed: ${n(total)} ${unit} today. Tap to take back the last set.`
              : `${title}: ${n(total)} of ${n(target)} today. Tap to log ${n(rest)}.`
          }
          onClick={() => {
            buzz(done ? 8 : 16);
            if (done) run(undoLast, "undo");
            else run(logRest, rest);
          }}
          className={`group relative flex min-h-16 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-xl border-[1.5px] py-2.5 pr-3.5 pl-2 text-left press-lg ${
            done
              ? "border-transparent bg-success-100"
              : "border-divider bg-background hover:border-accent-500 hover:bg-accent-100"
          }`}
        >
          {/* The fill: a soft wash that slides across the pill as the day's number is reached. */}
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              done ? "bg-success-100" : "bg-accent-100"
            }`}
            style={{ width: `${Math.min(100, (100 * total) / target)}%` }}
          />
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden>
            {celebrate && (
              <>
                <span className="ring-glow absolute inset-1 rounded-full bg-success-500" />
                <span className="burst absolute inset-0">
                  {SPECKS.map((a, i) => (
                    <span
                      key={a}
                      className={`absolute top-1/2 left-1/2 -mt-1 -ml-1 h-2 w-2 rounded-full ${
                        i % 3 === 0 ? "bg-heart" : i % 3 === 1 ? "bg-success-600" : "bg-[var(--viz-1)]"
                      }`}
                      style={{ "--a": `${a}deg`, "--d": `${32 + (i % 3) * 9}px` } as React.CSSProperties}
                    />
                  ))}
                </span>
              </>
            )}
            <svg viewBox="0 0 40 40" className="absolute inset-0 h-11 w-11 -rotate-90">
              <circle cx="20" cy="20" r={R} fill="none" strokeWidth="4" className="stroke-accent-200" />
              <circle
                cx="20"
                cy="20"
                r={R}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - Math.min(1, total / target))}
                className={`transition-[stroke-dashoffset,stroke] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  done ? "stroke-success-600" : "stroke-accent-700"
                }`}
              />
            </svg>
            <span
              className={`relative flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-200 ${
                done ? "bg-success-600 text-white" : "text-transparent"
              }`}
            >
              <CheckIcon className={`h-4 w-4 ${done && celebrate ? "check-pop" : ""}`} />
            </span>
          </span>
          <span className="relative min-w-0 flex-1">
            <span className={`block font-semibold text-pretty break-words ${done ? "text-success-700" : ""}`}>
              {done ? `${title} completed` : title}
            </span>
            <span className="block text-sm text-muted tabular-nums">
              {done
                ? total > target
                  ? `${n(total)} today, ${n(total - target)} extra`
                  : `${n(total)} today`
                : total > 0
                  ? `${n(total)} of ${n(target)} so far`
                  : `${n(target)} ${unit} a day`}
            </span>
            {/* Each set as a segment, so 4 x 25 reads as four pieces of the bar. */}
            {shown.length > 0 && (
              <span aria-hidden className="mt-1.5 flex h-1.5 w-full max-w-48 gap-[2px] overflow-hidden rounded-full bg-accent-200">
                {shown.map((s, i) => (
                  <span
                    key={i}
                    className={`h-full shrink-0 rounded-[2px] ${done ? "bg-success-600" : "bg-accent-700"} ${
                      i === shown.length - 1 && pending ? "opacity-60" : ""
                    }`}
                    style={{ width: `${Math.min(100, (100 * s) / Math.max(target, total))}%` }}
                  />
                ))}
              </span>
            )}
          </span>
          <span className="relative shrink-0 text-right">
            <span className={`block font-display text-2xl leading-none tabular-nums ${done ? "text-success-700" : "text-foreground"}`}>
              {n(done ? total : rest)}
            </span>
            <span className="block text-xs text-muted">{done ? "done" : total > 0 ? "to go" : unit}</span>
          </span>
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Close the set picker" : `Log part of your ${title.toLowerCase()}`}
          onClick={() => setOpen((o) => !o)}
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[1.5px] text-2xl leading-none press ${
            open ? "border-accent-700 bg-accent-700 text-white" : "border-divider bg-background text-accent-700 hover:border-accent-500"
          }`}
        >
          <span aria-hidden className={`transition-transform duration-200 ${open ? "rotate-45" : ""}`}>
            +
          </span>
        </button>
      </div>

      {open && (
        <div className="rise flex flex-wrap items-center gap-2 px-1">
          {STEPS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={pending}
              onClick={() => {
                buzz(10);
                run(logStep[s], s);
              }}
              className="inline-flex min-h-11 min-w-14 items-center justify-center rounded-full border border-divider bg-surface px-3 text-sm font-semibold tabular-nums text-accent-700 press hover:border-accent-500"
            >
              +{s}
            </button>
          ))}
          <form
            className="flex items-center gap-1.5"
            action={(fd) => {
              const v = Number(fd.get("amount"));
              if (!Number.isInteger(v) || v < 1) return;
              setError(null);
              start(async () => {
                change(v);
                const res = await logTyped(null, fd);
                if (res && !res.ok) setError(res.message);
              });
            }}
          >
            <label className="sr-only" htmlFor={`reps-${title}`}>
              How many {unit}
            </label>
            <input
              id={`reps-${title}`}
              name="amount"
              type="number"
              inputMode="numeric"
              min={1}
              max={10000}
              placeholder="Other"
              className={`${inputClass} !min-h-11 w-24`}
            />
            <button type="submit" disabled={pending} className={quietButtonClass}>
              Add
            </button>
          </form>
          {shown.length > 0 && (
            <button type="button" disabled={pending} onClick={() => run(undoLast, "undo")} className={quietButtonClass}>
              Undo last set ({shown[shown.length - 1]})
            </button>
          )}
        </div>
      )}

      {error && <Alert ok={false}>{error}</Alert>}
    </div>
  );
}
