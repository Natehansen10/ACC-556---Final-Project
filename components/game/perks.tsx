"use client";

import { useState, useTransition } from "react";
import { setPerk } from "@/app/game-actions";
import { buzz } from "@/components/social";

export type PerkRow = { id: "early" | "streak" | "cheer"; name: string; does: string; earn: string; earned: boolean; on: boolean };

// 24x24 line icons, the app's family: 1.75 stroke, round caps and joins.
const ICONS: Record<PerkRow["id"], string> = {
  early: "M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 7.5v2.2M5.5 10.8l1.5 1.5M18.5 10.8 17 12.3M9.5 4.5 12 2l2.5 2.5",
  streak: "M12 21.2c-3.8 0-6.4-2.6-6.4-6 0-3.7 3-5.6 3.7-9.2 2.2 1.6 3.4 3.6 3.4 5.5 1-.7 1.7-1.8 1.9-3.1 2 1.8 3.8 4.1 3.8 6.8 0 3.4-2.6 6-6.4 6z",
  cheer: "M4 10v4h3l7.5 4.2V5.8L7 10zM18 9.2a4 4 0 0 1 0 5.6M20.4 7a7 7 0 0 1 0 10",
};

// Perks (Play, Track tab). Earned, never bought: each row says how to earn it until you have,
// then a button puts it on or takes it off. One slot to start, two from 1,000 game laps.
export function Perks({ rows, slots, streak, secondSlotAt }: { rows: PerkRow[]; slots: number; streak: number; secondSlotAt: number }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const used = rows.filter((r) => r.on).length;

  const toggle = (r: PerkRow) => {
    setError(null);
    setBusy(r.id);
    start(async () => {
      const res = await setPerk(r.id, !r.on);
      if (!res.ok) setError(res.message);
      else buzz(8);
      setBusy(null);
    });
  };

  return (
    <div>
      <ul className="divide-y divide-divider">
        {rows.map((r) => {
          const full = !r.on && used >= slots;
          return (
            <li key={r.id} className="flex items-center gap-3 py-2.5">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  r.on ? "bg-accent-800 text-white" : r.earned ? "bg-accent-100 text-accent-800" : "border border-dashed border-upcoming text-muted"
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={ICONS[r.id]} />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${r.earned ? "" : "text-muted"}`}>{r.name}</span>
                <span className="block text-xs text-muted text-pretty">
                  {r.earned ? r.does : `To earn: ${r.earn.charAt(0).toLowerCase()}${r.earn.slice(1)}`}
                  {r.on && r.id === "streak" && ` Now +${Math.min(50, 10 * Math.floor(streak / 7))}% (${streak}-day streak).`}
                </span>
              </span>
              {r.earned && (
                <button
                  type="button"
                  disabled={pending || full}
                  onClick={() => toggle(r)}
                  className={`press flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold disabled:opacity-45 ${
                    r.on ? "border border-divider text-muted" : "bg-accent-800 text-white"
                  }`}
                >
                  {busy === r.id ? "…" : r.on ? "Take off" : "Wear"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {slots === 1 && (
        <p className="mt-2 text-xs text-muted">A second perk slot opens at {secondSlotAt.toLocaleString("en-US")} game laps.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
