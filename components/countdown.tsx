"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import type { ActionState } from "@/app/actions";
import { Alert, ChevronIcon, buttonClass, inputClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const R = 26;
const C = 2 * Math.PI * R;

// Today: the countdown to your next big day.
//   * More than a day out: a big number of days that flips like an airport board when it changes
//     (it remembers the last number this phone saw), the event's name, and a ring that fills as the
//     day gets closer (over the last 60 days).
//   * Inside 7 days the card turns gold.
//   * Inside 24 hours it switches to hours, minutes, and seconds, ticking live.
//   * On the day, once the start time passes: "Race day" with a beating heart.
//   * After it: "How did it go?" and a box for your time, which goes in your trophy case.
export function Countdown({
  id,
  title,
  dateLabel,
  daysAway,
  startsAtMs,
  training,
  saveResult,
}: {
  id: string;
  title: string;
  dateLabel: string; // "Sat, Mar 14, 7:00 AM · Provo"
  daysAway: number;
  startsAtMs: number; // when it starts (the event's start time, or 8 AM), in epoch ms
  training: string | null; // "Weeks left: 6. Miles this week: 14."
  saveResult: FormAction;
}) {
  const [now, setNow] = useState<number | null>(null);
  const [flipFrom, setFlipFrom] = useState<number | null>(null);
  const msLeft = now === null ? null : startsAtMs - now;
  const live = msLeft !== null && msLeft > 0 && msLeft < 86_400_000;

  useEffect(() => {
    // After the first paint (the server can't know the phone's clock): start the clock, and flip
    // the number only when it changed since this phone last saw it.
    const frame = requestAnimationFrame(() => {
      setNow(Date.now());
      try {
        const key = `countdown:${id}`;
        const seen = Number(localStorage.getItem(key));
        if (seen && seen !== daysAway) setFlipFrom(seen);
        localStorage.setItem(key, String(daysAway));
      } catch {
        // Private browsing: no flip, nothing breaks.
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [id, daysAway]);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  const after = daysAway < 0 || (daysAway === 0 && msLeft !== null && msLeft <= -3 * 3_600_000);
  const raceDay = !after && daysAway === 0 && msLeft !== null && msLeft <= 0;
  const close = daysAway <= 7;

  if (after) return <HowDidItGo title={title} saveResult={saveResult} />;

  const fill = Math.max(0.04, Math.min(1, 1 - daysAway / 60));
  return (
    <Link
      href="/goals#events"
      className={`rise group flex items-center gap-4 rounded-[24px] border px-4 py-3.5 [animation-delay:40ms] ${
        close ? "border-transparent bg-[var(--viz-track)]" : "border-divider bg-surface"
      }`}
    >
      <span className="relative flex h-16 w-16 shrink-0 items-center justify-center">
        <svg viewBox="0 0 60 60" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="30" cy="30" r={R} fill="none" strokeWidth="4" className={close ? "stroke-[#efe0c2]" : "stroke-accent-200"} />
          <circle
            cx="30"
            cy="30"
            r={R}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - (raceDay || live ? 1 : fill))}
            className="transition-[stroke-dashoffset] duration-700"
            style={{ stroke: close ? "var(--viz-1)" : "var(--color-accent-700)" }}
          />
        </svg>
        {raceDay ? (
          <span className="race-day-pulse text-2xl" aria-hidden>
            <svg viewBox="0 0 24 24" className="h-7 w-7" style={{ fill: "var(--heart)" }}>
              <path d="M12 21s-7.5-4.6-9.6-9.1C.8 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.4 2.6.8-1.4 2.3-2.6 4.4-2.6 3.7 0 5.9 3.9 4.3 7.4C19.5 16.4 12 21 12 21z" />
            </svg>
          </span>
        ) : live ? (
          <span className="text-center text-[0.7rem] leading-tight font-semibold text-muted">soon</span>
        ) : (
          <span className="relative text-center">
            <span key={daysAway} className={`block font-display text-2xl leading-none tabular-nums ${flipFrom !== null ? "flip-in" : ""}`}>
              {daysAway}
            </span>
            <span className="block text-[0.65rem] font-medium text-muted">{daysAway === 1 ? "day" : "days"}</span>
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted">
          {raceDay ? "Today's the day" : live ? "Starts in" : daysAway === 1 ? "Tomorrow" : "Counting down to"}
        </span>
        {live && msLeft !== null ? (
          <span className="block font-display text-2xl leading-tight tabular-nums" aria-live="off">
            {clock(msLeft)}
          </span>
        ) : null}
        <span className={`block font-semibold text-pretty break-words ${raceDay ? "text-lg" : ""}`}>
          {raceDay ? `Race day: ${title}` : title}
        </span>
        <span className="block text-sm text-muted text-pretty">{dateLabel}</span>
        {training && !live && !raceDay && <span className="mt-0.5 block text-sm tabular-nums">{training}</span>}
      </span>
      <ChevronIcon className="h-4 w-4 shrink-0 text-muted group-hover:text-foreground" />
    </Link>
  );
}

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function HowDidItGo({ title, saveResult }: { title: string; saveResult: FormAction }) {
  const [state, formAction, pending] = useActionState(saveResult, null);
  return (
    <section aria-label={`${title}: how did it go?`} className="rise flex flex-col gap-3 rounded-[24px] bg-[var(--viz-track)] p-4">
      <div>
        <p className="text-sm text-muted">{title}</p>
        <h2 className="font-display text-xl">How did it go?</h2>
      </div>
      <form action={formAction} className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
        <label className="sr-only" htmlFor="result-time">
          Your time
        </label>
        <input
          id="result-time"
          name="result"
          required
          inputMode="numeric"
          placeholder="1:52:30"
          pattern="[0-9:]+"
          className={inputClass}
        />
        <label className="sr-only" htmlFor="result-note">
          A note
        </label>
        <input id="result-note" name="note" maxLength={280} placeholder="A note (optional)" className={inputClass} />
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : "Save my time"}
        </button>
      </form>
      {state && !state.ok && <Alert ok={false}>{state.message}</Alert>}
    </section>
  );
}
