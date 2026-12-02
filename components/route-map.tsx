"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap } from "leaflet";
import { useEffect, useRef } from "react";
import { partOfLine, type LatLng } from "@/lib/geo";

// A workout's route on a real map, drawn the way the workout went: the line grows from the
// start to the finish with a dot at its head, then stays. "Replay" runs it again.
//
// Same map as the Journey page: Leaflet with OpenStreetMap's tiles, no key. The browser asks
// OpenStreetMap for the map pictures of this area, and that is the only outside call.
//
// WHAT REACHES THE BROWSER: the whole route, start to finish. The family chose to show each
// other where a workout began and ended (README, Strava rules). Only people in the same family
// are ever sent a route (lib/workouts.ts).
//
// Motion: the line is redrawn each frame for DRAW_MS. Under prefers-reduced-motion nothing
// moves: the whole route is there from the start and the Replay button is hidden.

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const HEART = "#b05a48";
const DRAW_MS = 5000; // how long the route takes to draw
const WAIT_MS = 1700; // the card's details fade in first (workout-in), then the route starts

function dot(color: string, size: number) {
  return `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fffdf8;box-shadow:0 1px 4px rgb(28 27 26 / 0.35)"></span>`;
}

export function RouteMap({ points, label }: { points: LatLng[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const replay = useRef<(() => void) | null>(null);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let cancelled = false;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watcher: IntersectionObserver | undefined;

    (async () => {
      const L = (await import("leaflet")).default;
      const el = box.current;
      if (cancelled || !el || points.length < 2) return;

      // A page should still scroll with one finger over the map, so on touch screens the map
      // moves with two fingers (pinch) and the + and - buttons. The mouse wheel scrolls the page.
      const touch = window.matchMedia("(pointer: coarse)").matches;
      map = L.map(el, { scrollWheelZoom: false, dragging: !touch, minZoom: 3 });
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 17 });

      // The whole route, faint, so you can see where the line is going.
      L.polyline(points, { color: "#6b665e", weight: 3, opacity: 0.35, lineCap: "round", lineJoin: "round", interactive: false }).addTo(map);
      const line = L.polyline(points, { color: HEART, weight: 4, lineCap: "round", lineJoin: "round", interactive: false, className: "route-line" }).addTo(map);
      // Where it started: a small dark dot, the same as the Journey map's start.
      L.marker(points[0], {
        icon: L.divIcon({ html: dot("#1c1b1a", 10), className: "", iconSize: [16, 16], iconAnchor: [8, 8] }),
        interactive: false,
        keyboard: false,
      }).addTo(map);
      const head = L.marker(points[points.length - 1], {
        icon: L.divIcon({ html: dot(HEART, 16), className: "", iconSize: [16, 16], iconAnchor: [8, 8] }),
        interactive: false,
        keyboard: false,
      }).addTo(map);

      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (still) return; // the full line and the dot at the finish are already drawn

      const show = (f: number) => {
        const part = partOfLine(points, f);
        // A line needs two points to be drawn.
        line.setLatLngs(part.length > 1 ? part : [points[0], points[0]]);
        head.setLatLng(part[part.length - 1]);
      };
      const play = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        const began = performance.now();
        const step = (now: number) => {
          if (cancelled) return;
          const f = Math.min((now - began) / DRAW_MS, 1);
          show(f);
          if (f < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      };
      replay.current = play;

      // Start empty, and draw once the map has scrolled into view.
      show(0);
      watcher = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          watcher?.disconnect();
          timer = setTimeout(play, WAIT_MS);
        },
        { threshold: 0.4 },
      );
      watcher.observe(el);
    })();

    return () => {
      cancelled = true;
      replay.current = null;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      watcher?.disconnect();
      map?.remove();
    };
  }, [points]);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={box}
        role="img"
        aria-label={label}
        className="isolate h-56 w-full overflow-hidden rounded-xl border border-divider bg-accent-100 sm:h-72"
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-muted text-pretty">The dark dot is the start.</p>
        <button
          type="button"
          onClick={() => replay.current?.()}
          className="min-h-11 rounded-full px-3 text-sm font-semibold text-foreground underline decoration-divider underline-offset-4 hover:decoration-foreground motion-reduce:hidden"
        >
          Replay route
        </button>
      </div>
    </div>
  );
}
