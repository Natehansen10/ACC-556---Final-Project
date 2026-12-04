"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { buyItem, undoBuy } from "@/app/game-actions";
import { buzz } from "@/components/social";
import { buttonClass } from "@/components/ui";
import type { StoreItem } from "@/lib/store";
import { Coin, ItemArt } from "./art";
import { markCoinSource } from "./coin-chip";

// The store (Play, Store tab). "This week" is a small bento (one large tile, three small) above
// a grid of everything else. Tap a tile and a sheet eases up with a big preview and one button.
// Buying is instant, with a 5-second Undo instead of "Are you sure?" (field guide 40). Rare items
// lean toward your finger or cursor with a soft glare (field guide 29), 7 degrees at most.

function Price({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-1 text-sm font-semibold text-game tabular-nums">
      <Coin className="h-3.5 w-3.5" />
      {value.toLocaleString("en-US")}
    </span>
  );
}

function Tile({ item, big = false, onOpen }: { item: StoreItem; big?: boolean; onOpen: (i: StoreItem) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const rare = item.rarity === "rare";
  const owned = item.owned > 0 && item.kind !== "booster";
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onOpen(item)}
      onPointerMove={(e) => {
        if (!rare || !ref.current || e.pointerType === "touch") return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const r = ref.current.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        ref.current.style.transition = "transform 100ms";
        ref.current.style.transform = `perspective(600px) rotateY(${(x - 0.5) * 14}deg) rotateX(${(0.5 - y) * 14}deg)`;
        ref.current.style.setProperty("--gx", `${x * 100}%`);
        ref.current.style.setProperty("--gy", `${y * 100}%`);
      }}
      onPointerLeave={() => {
        if (!ref.current) return;
        ref.current.style.transition = "transform 400ms var(--ease-spring)";
        ref.current.style.transform = "";
      }}
      className={`group press relative flex flex-col overflow-hidden rounded-[24px] border border-divider bg-surface p-3 text-left hover:border-accent-500 ${
        big ? "row-span-3" : ""
      }`}
    >
      {rare && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(circle at var(--gx,50%) var(--gy,30%), rgb(255 255 255 / 0.55), transparent 55%)" }}
        />
      )}
      {(rare || item.rarity === "seasonal") && (
        <span className="absolute top-2.5 right-3 text-xs font-semibold text-game">{rare ? "Rare" : "This month"}</span>
      )}
      <span className={`flex flex-1 items-center justify-center ${big ? "min-h-48" : "min-h-16"}`}>
        <span className={item.kind === "banner" ? (big ? "w-full" : "w-24") : ""}>
          <ItemArt id={item.id} size={big ? 120 : 56} />
        </span>
      </span>
      <span className="mt-2 block text-sm font-semibold leading-tight">{item.name}</span>
      {owned ? <span className="text-sm text-success-700">Owned</span> : <Price value={item.price} />}
    </button>
  );
}

export function Store({ featured, items, balance }: { featured: StoreItem[]; items: StoreItem[]; balance: number }) {
  const [open, setOpen] = useState<StoreItem | null>(null);
  const [toast, setToast] = useState<{ name: string; buyId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const art = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const buy = (item: StoreItem) => {
    setError(null);
    markCoinSource(art.current);
    start(async () => {
      const res = await buyItem(item.id);
      if (!res.ok) return setError(res.message);
      buzz([10, 40, 10]);
      setOpen(null);
      clearTimeout(timer.current);
      setToast({ name: item.name, buyId: String(res.data?.buyId ?? "") });
      timer.current = setTimeout(() => setToast(null), 5000);
    });
  };

  const undo = () => {
    if (!toast) return;
    clearTimeout(timer.current);
    const id = toast.buyId;
    setToast(null);
    start(async () => {
      const res = await undoBuy(id);
      if (!res.ok) setError(res.message);
    });
  };

  const rest = items.filter((i) => !featured.some((f) => f.id === i.id));
  const ownedOne = open && open.owned > 0 && open.kind !== "booster";
  return (
    <div>
      <h2 className="mb-2 text-sm text-muted">This week</h2>
      <div className="grid grid-cols-[1.2fr_1fr] gap-2">
        {featured.map((it, i) => (
          <Tile key={it.id} item={it} big={i === 0} onOpen={setOpen} />
        ))}
      </div>
      <h2 className="mt-5 mb-2 text-sm text-muted">Everything</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {rest.map((it) => (
          <Tile key={it.id} item={it} onOpen={setOpen} />
        ))}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={open.name}>
          <button type="button" aria-label="Close" className="game-backdrop absolute inset-0 bg-black/45" onClick={() => setOpen(null)} />
          <div className="game-sheet relative w-full max-w-md rounded-t-[28px] border border-divider bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]">
            <div ref={art} className="mb-4 flex h-44 items-center justify-center overflow-hidden rounded-2xl bg-background p-4">
              <span className={open.kind === "banner" ? "w-full" : ""}>
                <ItemArt id={open.id} size={128} />
              </span>
            </div>
            <h3 className="font-display text-xl">{open.name}</h3>
            <p className="mt-1 mb-4 text-sm text-muted">
              {open.blurb}
              {open.kind === "booster" && open.owned > 0 ? ` You have ${open.owned}.` : ""}
            </p>
            {ownedOne ? (
              <p className="rounded-xl bg-success-100 px-3 py-3 text-center text-sm font-medium text-success-700">
                Yours. Wear it from the Me tab.
              </p>
            ) : (
              <button
                type="button"
                disabled={pending || balance < open.price}
                onClick={() => buy(open)}
                className={`${buttonClass} w-full`}
              >
                {balance < open.price
                  ? `${(open.price - balance).toLocaleString("en-US")} more to go`
                  : pending
                    ? "Buying…"
                    : `Buy for ${open.price.toLocaleString("en-US")}`}
              </button>
            )}
            {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="undo-toast moment-toast fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-sm items-center gap-3 overflow-hidden rounded-2xl bg-[#19191c] px-4 py-3 text-white shadow-lg sm:bottom-8"
        >
          <span className="min-w-0 flex-1 text-sm">{toast.name} is in your locker</span>
          <button type="button" onClick={undo} className="min-h-11 px-2 text-sm font-semibold underline underline-offset-2">
            Undo
          </button>
          <span aria-hidden className="undo-drain absolute inset-x-0 bottom-0 h-[3px] bg-coin" />
        </div>
      )}
    </div>
  );
}
