"use client";

import { useActionState } from "react";
import type { ActionState } from "@/app/actions";
import { formatNames } from "@/lib/format";
import { Alert, HeartIcon, quietButtonClass } from "./ui";
import { markCoinSource } from "./game/coin-chip";

type ButtonAction = (prev: ActionState) => Promise<ActionState>;

// A short buzz on phones that support it (Android; iPhones ignore it). Never throws.
export function buzz(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported: nothing to do.
  }
}

// Cheer someone's check-in: one tap on the heart, tap again to take it back. The heart fills
// the moment you tap (before the server answers), pops, and throws a burst of small hearts.
// The number beside it is how many people have cheered; their names are in the tooltip.
const BURST = [-70, -35, 0, 35, 70, -105, 105, 180];

export function CheerButton({
  action,
  cheered,
  label,
  names,
}: {
  action: ButtonAction; // cheer or uncheer, already bound to the check-in
  cheered: boolean;
  label: string; // for screen readers: "Cheer Katie"
  names: string[]; // everyone who cheered it so far (first names, "You" for yourself)
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const shown = pending ? !cheered : cheered;
  const touched = pending || state !== null;
  // While the tap is in flight, show the list as it will be: with or without "You".
  const others = names.filter((n) => n !== "You");
  const list = shown ? ["You", ...others] : others;
  const who = list.length > 0 ? `${formatNames(list)} cheered` : "";

  return (
    <form action={formAction} className="flex shrink-0 flex-col items-end">
      <button
        type="submit"
        disabled={pending}
        aria-pressed={shown}
        aria-label={shown ? `Cheered. ${who}. Tap to take it back.` : who ? `${label}. ${who}.` : label}
        title={who || label}
        onClick={(e) => {
          buzz(shown ? 8 : [10, 40, 14]);
          markCoinSource(e.currentTarget);
        }}
        className={`relative inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-2.5 text-sm font-semibold tabular-nums press ${
          shown
            ? "border-transparent bg-heart-100 text-heart-ink"
            : "border-divider bg-surface text-accent-700 hover:border-heart/50 hover:text-heart-ink"
        }`}
      >
        {/* The burst: small hearts fly out, once, right after you cheer. */}
        {touched && shown && (
          <span aria-hidden className="burst pointer-events-none absolute top-1/2 left-[1.1rem]">
            {BURST.map((a, i) => (
              <span
                key={a}
                className="absolute -mt-1.5 -ml-1.5 text-heart"
                style={{ "--a": `${a}deg`, "--d": `${26 + (i % 3) * 8}px`, animationDelay: `${(i % 3) * 40}ms` } as React.CSSProperties}
              >
                <HeartIcon filled className="h-3 w-3" />
              </span>
            ))}
          </span>
        )}
        <HeartIcon filled={shown} className={`h-5 w-5 ${touched && shown ? "heart-pop" : ""}`} />
        {list.length > 0 && <span>{list.length}</span>}
      </button>
      {state && !state.ok && (
        <div className="mt-1">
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
