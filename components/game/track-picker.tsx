"use client";

import { useTransition } from "react";
import { chooseTrack } from "@/app/game-actions";

// Tracks you've unlocked, as chips under your track. Locked ones show their lap count, quiet.
export function TrackPicker({ tracks, current }: { tracks: { id: string; name: string; at: number; open: boolean }[]; current: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Tracks">
      {tracks.map((t) => (
        <button
          key={t.id}
          type="button"
          disabled={!t.open || pending}
          aria-pressed={t.id === current}
          onClick={() => start(async () => void (await chooseTrack(t.id)))}
          className={`press flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm ${
            t.id === current
              ? "border-accent-800 bg-accent-800 font-semibold text-white"
              : t.open
                ? "border-divider bg-surface hover:border-accent-500"
                : "border-dashed border-upcoming text-muted"
          }`}
        >
          {t.open ? (
            t.name
          ) : (
            <>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
                <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
                <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
              </svg>
              {t.name} · {t.at.toLocaleString("en-US")}
            </>
          )}
        </button>
      ))}
    </div>
  );
}
