"use client";

import Link from "next/link";
import { useState } from "react";
import { markCelebrated } from "@/app/moment-actions";
import { Medallion } from "./medallion";

type Medal = { code: string; label: string; value: number | null };
const SHOWN = 8;

// Today: medallions found in your history (sql/24). One quiet card instead of a celebration per
// medallion. "Nice" marks them seen, so the card doesn't come back until more history turns up.
export function MedalHistory({ medals, profileHref }: { medals: Medal[]; profileHref: string }) {
  const [open, setOpen] = useState(true);
  if (!open || medals.length === 0) return null;
  // One per ladder (the best one), so the row shows variety: the half marathon, not also the 1-mile,
  // 5K, and 10K behind it. The server sends the newest first, and gold before silver on a tie.
  const seen = new Set<string>();
  const best = medals.filter((m) => {
    const ladder = m.code.split(":").slice(0, -1).join(":");
    if (seen.has(ladder)) return false;
    seen.add(ladder);
    return true;
  });
  const shown = best.slice(0, SHOWN);
  const more = medals.length - shown.length;
  const close = () => {
    setOpen(false);
    void markCelebrated(medals.map((m) => m.code));
  };
  return (
    <section
      aria-labelledby="medal-history-title"
      className="rise rounded-[24px] border border-divider bg-surface px-4 py-4 [animation-delay:60ms]"
    >
      <h2 id="medal-history-title" className="font-display text-lg leading-6 text-balance">
        {medals.length === 1 ? "You earned a medallion from your history" : `You earned ${medals.length} medallions from your history`}
      </h2>
      <p className="mt-0.5 text-sm text-muted text-pretty">
        Found in your past workouts. New ones are earned automatically from here on.
      </p>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {shown.map((m) => (
          <li key={m.code} title={m.label}>
            <Medallion code={m.code} value={m.value} size={56} label={m.label} />
          </li>
        ))}
        {more > 0 && (
          <li className="flex h-14 min-w-14 items-center justify-center rounded-full bg-accent-100 px-3 text-sm font-semibold text-muted tabular-nums">
            +{more}
          </li>
        )}
      </ul>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={close}
          className="press min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background"
        >
          Nice
        </button>
        <Link
          href={profileHref}
          onClick={close}
          className="flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-muted hover:bg-accent-100 hover:text-foreground"
        >
          See them all
        </Link>
      </div>
    </section>
  );
}
