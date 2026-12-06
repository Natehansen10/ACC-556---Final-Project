"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Coin } from "./art";

// The header's coin count (sql/26). Tap it to open Play.
//
// Coin flight: when the balance goes UP after a check-in, a cheer, or a spin, three small coins
// arc from whatever you just tapped into this chip and the number counts up. When it goes DOWN
// (a purchase), coins leave the chip and land on the item. The thing you tapped marks itself
// with markCoinSource() first; with no mark (a payout found on page load) the coins come from
// the bottom of the screen. Reduced motion: the number just changes.

type Source = { x: number; y: number; at: number };
const COINS_LANDED = "fht:coins-landed";

// True for 1.6 seconds after coins land in the header chip: characters switch to the cheer pose.
export function useCoinCheer() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      setOn(true);
      clearTimeout(t);
      t = setTimeout(() => setOn(false), 1600);
    };
    window.addEventListener(COINS_LANDED, go);
    return () => {
      window.removeEventListener(COINS_LANDED, go);
      clearTimeout(t);
    };
  }, []);
  return on;
}
const KEY = "__fhtCoinSource";

export function markCoinSource(el: Element | null) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  (window as unknown as Record<string, Source>)[KEY] = { x: r.left + r.width / 2, y: r.top + r.height / 2, at: Date.now() };
}

function takeSource(): { x: number; y: number } {
  const s = (window as unknown as Record<string, Source | undefined>)[KEY];
  (window as unknown as Record<string, Source | undefined>)[KEY] = undefined;
  if (s && Date.now() - s.at < 8000) return s;
  return { x: window.innerWidth / 2, y: window.innerHeight - 80 };
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function flyCoins(from: { x: number; y: number }, to: { x: number; y: number }, n = 3) {
  if (reduced()) return;
  for (let i = 0; i < n; i++) {
    const el = document.createElement("span");
    el.className = "coin-fly";
    el.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#b8893f"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#efe0c2" stroke-width="1.6"/></svg>';
    el.style.left = `${from.x - 9}px`;
    el.style.top = `${from.y - 9}px`;
    el.style.setProperty("--dx", `${to.x - from.x}px`);
    el.style.setProperty("--dy", `${to.y - from.y}px`);
    el.style.setProperty("--lift", `${-40 - i * 14}px`);
    el.style.animationDelay = `${i * 60}ms`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 760 + i * 60);
  }
}

export function useCountTo(value: number, ms = 600) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const dur = reduced() ? 0 : ms;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = dur === 0 ? 1 : Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const v = Math.round(start + (value - start) * e);
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export function CoinChip({ balance }: { balance: number }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const last = useRef(balance);
  const [target, setTarget] = useState(balance);

  useEffect(() => {
    const prev = last.current;
    last.current = balance;
    if (balance === prev) return;
    const chip = ref.current?.getBoundingClientRect();
    if (!chip) return setTarget(balance);
    const me = { x: chip.left + 16, y: chip.top + chip.height / 2 };
    if (balance > prev) {
      flyCoins(takeSource(), me, 3);
      // The number starts counting as the first coin lands, and any character on screen cheers.
      const t = setTimeout(() => {
        setTarget(balance);
        window.dispatchEvent(new Event(COINS_LANDED));
      }, reduced() ? 0 : 560);
      return () => clearTimeout(t);
    }
    flyCoins(me, takeSource(), 4);
    setTarget(balance);
  }, [balance]);

  const shown = useCountTo(target);
  return (
    <Link
      ref={ref}
      href="/play"
      aria-label={`${balance.toLocaleString("en-US")} tokens. Open Play`}
      className="press flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-divider bg-surface pr-3 pl-1.5 text-sm font-semibold text-game tabular-nums hover:border-accent-500"
    >
      <Coin className="h-6 w-6" />
      <span>{shown.toLocaleString("en-US")}</span>
    </Link>
  );
}
