"use client";

import { useRef, useState, type ReactNode } from "react";
import { buzz } from "./social";

// A Journey picture with a hidden surprise. Clicking (or tapping) anything inside marked
// data-egg switches the picture's "egg-on" class on for a few seconds; the surprise itself is
// plain SVG already in the picture, shown and animated by CSS while the class is on.
export function EggSvg({ label, children }: { label: string; children: ReactNode }) {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  return (
    <svg
      viewBox="0 0 320 180"
      className={`egg block w-full ${on ? "egg-on" : ""}`}
      role="img"
      aria-label={label}
      data-smil
      onClick={(e) => {
        if (!(e.target as Element).closest("[data-egg]")) return;
        clearTimeout(timer.current);
        // Off then on again, so a second click restarts the surprise from the beginning.
        setOn(false);
        requestAnimationFrame(() => {
          setOn(true);
          buzz([12, 50, 12]);
          timer.current = setTimeout(() => setOn(false), 3200);
        });
      }}
    >
      {children}
    </svg>
  );
}
