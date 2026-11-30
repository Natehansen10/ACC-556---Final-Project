"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions";
import { formatNames } from "@/lib/format";
import { Alert, HeartIcon, quietButtonClass } from "./ui";

type ButtonAction = (prev: ActionState) => Promise<ActionState>;

// A short buzz on phones that support it (Android; iPhones ignore it). Never throws.
export function buzz(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported: nothing to do.
  }
}

// Cheer someone's check-in: one tap, tap again to take it back. The heart fills the moment
// you tap (before the server answers) and lands with a small pop.
export function CheerButton({
  action,
  cheered,
  label,
  names,
}: {
  action: ButtonAction; // cheer or uncheer, already bound to the check-in
  cheered: boolean;
  label: string; // "Cheer" or "Cheer Tue"
  names: string[]; // everyone who cheered it so far (first names)
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const shown = pending ? !cheered : cheered;
  const touched = pending || state !== null;
  // While the tap is in flight, show the list as it will be: with or without "You".
  const others = names.filter((n) => n !== "You");
  const list = shown ? ["You", ...others] : others;

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="submit"
        disabled={pending}
        aria-pressed={shown}
        onClick={() => buzz(shown ? 8 : [10, 40, 14])}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium press ${
          shown
            ? "border-transparent bg-heart-100 text-heart-ink"
            : "border-divider bg-surface text-accent-700 hover:border-heart/50 hover:text-heart-ink"
        }`}
      >
        <HeartIcon filled={shown} className={`h-4 w-4 ${touched && shown ? "check-pop" : ""}`} />
        {shown ? "Cheered" : label}
      </button>
      {list.length > 0 && (
        <span className="text-sm text-muted text-pretty">
          {formatNames(list)} cheered
        </span>
      )}
      {state && !state.ok && (
        <div className="basis-full">
          <Alert ok={false}>{state.message}</Alert>
        </div>
      )}
    </form>
  );
}

// "Thanks": clears the new-cheers banner on your card.
export function ThanksButton({ action }: { action: ButtonAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="shrink-0">
      <button type="submit" disabled={pending} onClick={() => buzz()} className={`${quietButtonClass} !text-heart-ink hover:!bg-heart/10`}>
        {pending ? "…" : "Thanks"}
      </button>
      {state && !state.ok && <Alert ok={false}>{state.message}</Alert>}
    </form>
  );
}
