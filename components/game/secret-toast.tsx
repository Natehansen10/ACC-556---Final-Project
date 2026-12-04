"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buzz } from "@/components/social";
import { Coin } from "./art";

// "You found a secret": the same charcoal toast as a small celebration (DESIGN.md), once, when
// Today notices a secret in your real data (a 5 AM run, a perfect week, a full moon).
export function SecretToast({ names }: { names: string[] }) {
  const [open, setOpen] = useState(names.length > 0);
  useEffect(() => {
    if (!open) return;
    buzz([12, 40, 12]);
    const t = setTimeout(() => setOpen(false), 4200);
    return () => clearTimeout(t);
  }, [open]);
  if (!open) return null;
  return (
    <Link
      href="/play?tab=me#secrets"
      role="status"
      className="moment-toast fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-[#19191c] px-4 py-3 text-white shadow-lg sm:bottom-8"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10">
        <Coin className="h-7 w-7" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">You found a secret</span>
        <span className="block text-sm text-white/75">
          {names.join(", ")}. +{25 * names.length} tokens
        </span>
      </span>
    </Link>
  );
}
