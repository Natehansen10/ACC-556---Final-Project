"use client";

import { useState, useTransition } from "react";
import { buyUpgrade, startBooster } from "@/app/game-actions";
import { buzz } from "@/components/social";
import { Coin } from "./art";
import { markCoinSource } from "./coin-chip";

export type UpgradeRow = { id: string; name: string; now: string; next: string | null; cost: number | null; level: number; max: number };

// Level pips: 1-5 stone, 6-8 bronze, 9-10 gold. Empty pips are outlines.
const PIP = (n: number) => (n <= 5 ? "#8f8a84" : n <= 8 ? "#a8693a" : "#b8893f");
function Pips({ level, max }: { level: number; max: number }) {
  return (
    <span className="mt-1 flex gap-1" aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full"
          style={i < level ? { background: PIP(i + 1) } : { boxShadow: `inset 0 0 0 1px ${PIP(i + 1)}`, opacity: 0.55 }}
        />
      ))}
    </span>
  );
}

// Lap upgrades (Play, Track tab). Each row is one button: tap to buy the next level. Rows you
// can't afford say how many more tokens it takes, and stay quiet.
export function Upgrades({ rows, balance, boosters, boostedUntil }: { rows: UpgradeRow[]; balance: number; boosters: number; boostedUntil: string | null }) {
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buy = (id: string, el: HTMLElement) => {
    setError(null);
    setBusyId(id);
    markCoinSource(el);
    start(async () => {
      const res = id === "boost" ? await startBooster() : await buyUpgrade(id);
      if (!res.ok) setError(res.message);
      else buzz([10, 40, 10]);
      setBusyId(null);
    });
  };

  return (
    <div>
      <ul className="divide-y divide-divider">
        {rows.map((r) => {
          const afford = r.cost !== null && balance >= r.cost;
          return (
            <li key={r.id}>
              <button
                type="button"
                disabled={r.cost === null || !afford || pending}
                onClick={(e) => buy(r.id, e.currentTarget)}
                className="press flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:cursor-default"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    {r.name}
                    {r.level > 0 && <span className="font-normal text-muted">, level {r.level}</span>}
                  </span>
                  <span className="block text-xs text-muted">{r.next ? `Next: ${r.next}` : r.now}</span>
                  <Pips level={r.level} max={r.max} />
                </span>
                {r.cost === null ? (
                  <span className="text-xs text-muted">Maxed out</span>
                ) : (
                  <span
                    className={`flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold tabular-nums ${
                      afford ? "bg-game-100 text-game" : "text-muted"
                    }`}
                  >
                    {busyId === r.id ? "…" : afford ? (
                      <>
                        <Coin className="h-4 w-4" />
                        {r.cost.toLocaleString("en-US")}
                      </>
                    ) : (
                      `${(r.cost - balance).toLocaleString("en-US")} more`
                    )}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {boosters > 0 && (
          <li>
            <button
              type="button"
              disabled={pending}
              onClick={(e) => buy("boost", e.currentTarget)}
              className="press flex min-h-14 w-full items-center gap-3 py-2 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Use a 2x booster</span>
                <span className="block text-xs text-muted">
                  {boosters} in your locker{boostedUntil ? ` · running until ${boostedUntil}` : ""}
                </span>
              </span>
              <span className="flex h-9 shrink-0 items-center rounded-full bg-accent-800 px-3 text-sm font-semibold text-white">
                {busyId === "boost" ? "…" : "Use"}
              </span>
            </button>
          </li>
        )}
      </ul>
      {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
