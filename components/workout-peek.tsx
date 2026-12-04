"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronIcon } from "./ui";

// The arrow on a family member's tile (Today). It is a link to that person's "Today's workout"
// card, and it previews the workout in a small card:
//   mouse     hovering the arrow shows the card; a click follows the link.
//   keyboard  focusing the arrow shows the card; Enter follows the link.
//   touch     there is no hover, so the first tap shows the card and the second tap follows the
//             link. Tapping anywhere else closes it.
// The card's content is rendered on the server and passed in as children.
export function WorkoutPeek({
  href,
  label,
  hint,
  children,
}: {
  href: string;
  label: string; // for screen readers: "Katie's workout today"
  hint: string; // shown after the first tap on a phone: "Tap again to open Katie's page"
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const byTouch = useRef(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <span ref={box} data-open={open || undefined} className="group/peek relative z-10 shrink-0">
      <Link
        href={href}
        aria-label={label}
        aria-describedby={id}
        onPointerDown={(e) => {
          byTouch.current = e.pointerType === "touch";
        }}
        onClick={(e) => {
          if (byTouch.current && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        className="press flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-accent-100 hover:text-foreground"
      >
        <ChevronIcon className="h-4 w-4" />
      </Link>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute right-0 bottom-full z-20 mb-1 hidden w-60 rounded-lg bg-accent-900 px-2.5 py-1.5 text-left text-xs leading-snug text-white shadow-[0_4px_12px_rgb(28_27_26/0.08)] group-focus-within/peek:block group-hover/peek:block group-data-[open]/peek:block"
      >
        {children}
        {open && <span className="mt-1.5 block border-t border-white/20 pt-1.5 text-white/80">{hint}</span>}
      </span>
    </span>
  );
}
