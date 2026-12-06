"use client";

import { useEffect, useRef, type RefObject } from "react";

// Pauses a track's runners while it is off screen: adds .rig-paused (CSS stops the limbs) and
// returns a ref the requestAnimationFrame loop reads to skip work.
export function useOffscreenPause(el: RefObject<Element | null>) {
  const visible = useRef(true);
  useEffect(() => {
    const node = el.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      visible.current = entry.isIntersecting;
      node.classList.toggle("rig-paused", !entry.isIntersecting);
    });
    io.observe(node);
    return () => io.disconnect();
  }, [el]);
  return visible;
}
