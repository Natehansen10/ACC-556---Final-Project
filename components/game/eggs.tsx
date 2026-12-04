"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { findSecret } from "@/app/game-actions";
import { buzz } from "@/components/social";

const CANNON = ["#9a6417", "#b05a48", "#5c6f5d", "#b8893f", "#4a4741", "#e3b04b"];

// The confetti cannon: 40 pieces fired up and out from a point. Reduced motion: nothing.
export function fireCannon(x: number, y: number) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 40; i++) {
    const el = document.createElement("span");
    el.className = "cannon-piece";
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
    const d = 140 + Math.random() * 220;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.width = `${5 + (i % 3) * 3}px`;
    el.style.height = `${4 + (i % 2) * 4}px`;
    el.style.background = CANNON[i % CANNON.length];
    el.style.borderRadius = i % 4 === 0 ? "999px" : "1px";
    el.style.setProperty("--x", `${Math.cos(a) * d}px`);
    el.style.setProperty("--y", `${Math.sin(a) * d + 260}px`);
    el.style.setProperty("--r", `${(Math.random() - 0.5) * 900}deg`);
    el.style.animationDelay = `${(i % 8) * 18}ms`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
}

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

// The family name in the header. Two secrets live here:
//   seven quick taps on the name turn the header into a confetti cannon;
//   the Konami code on a keyboard puts sunglasses on your runner for the day.
// Taps on Today don't reload the page (it's where the name links anyway).
export function FamilyName({ name }: { name: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const taps = useRef<number[]>([]);
  const keys = useRef<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      keys.current = [...keys.current, k].slice(-KONAMI.length);
      if (keys.current.join(",") === KONAMI.join(",")) {
        keys.current = [];
        fireCannon(window.innerWidth / 2, 80);
        void findSecret("konami").then(() => router.refresh());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <span
      className="truncate"
      onClick={(e) => {
        const now = Date.now();
        taps.current = [...taps.current.filter((t) => now - t < 2500), now];
        if (pathname === "/") e.preventDefault();
        if (taps.current.length >= 7) {
          taps.current = [];
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          fireCannon(r.left + r.width / 2, r.bottom);
          buzz([10, 30, 10, 30, 40]);
          void findSecret("cannon");
        }
      }}
    >
      {name}
    </span>
  );
}
