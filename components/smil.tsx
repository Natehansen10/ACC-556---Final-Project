"use client";

import { useEffect } from "react";

// The Journey pictures move with SVG's own animation, which CSS can't switch off. For people
// who asked their device for reduced motion, jump each picture to its final frame and stop it.
export function StillForReducedMotion() {
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll<SVGSVGElement>("svg[data-smil]").forEach((svg) => {
      svg.setCurrentTime(60);
      svg.pauseAnimations();
    });
  }, []);
  return null;
}
