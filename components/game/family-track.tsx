"use client";

import { useEffect, useRef } from "react";
import type { Look } from "@/lib/store";
import { Character, LANE, TrackScene, r2 } from "./art";
import { useOffscreenPause } from "./use-offscreen";

export type FamilyRunner = { id: string; first_name: string; bonus_laps: number; rate: number; is_me: boolean; look: Look };

// The family track (Play): one big oval with everyone's runner at their own lap position, in
// their own clothes, all running at their own pace. Below it, the standings in game laps.
export function FamilyTrack({ runners }: { runners: FamilyRunner[] }) {
  const refs = useRef<(SVGGElement | null)[]>([]);
  const scene = useRef<SVGSVGElement>(null);
  const onScreen = useOffscreenPause(scene);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pos = runners.map((r) => r.bonus_laps % 1);
    const speed = runners.map((r) => 1 / Math.max(6, 14 - r.rate * 0.35)); // laps a second, visual
    let last = performance.now();
    let raf = 0;
    const place = () => {
      runners.forEach((_, i) => {
        const a = pos[i] * 2 * Math.PI - Math.PI / 2;
        // Each person gets their own lane so nobody hides behind anyone else.
        const lane = (i % 4) * 5 - 7;
        const x = r2(LANE.cx + (LANE.rx + lane) * Math.cos(a));
        const y = r2(LANE.cy + (LANE.ry + lane * 0.55) * Math.sin(a));
        const flip = Math.sin(a) > 0 ? -1 : 1;
        refs.current[i]?.setAttribute("transform", `translate(${x - 10 * flip} ${y - 31}) scale(${0.3 * flip} 0.3)`);
      });
    };
    const frame = (now: number) => {
      const dt = Math.min(60, now - last) / 1000;
      last = now;
      if (!onScreen.current) {
        raf = requestAnimationFrame(frame);
        return;
      }
      for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] + speed[i] * dt) % 1;
      place();
      raf = requestAnimationFrame(frame);
    };
    place();
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [runners, onScreen]);

  return (
    <div>
      <svg ref={scene} viewBox="0 0 320 190" className="block h-auto w-full rounded-xl" role="img" aria-label="Everyone's runner on one track">
        <TrackScene track="school" />
        {/* Runners lower on the screen are drawn last, so they stand in front. */}
        {runners.map((r, i) => (
          <g key={r.id} ref={(el) => void (refs.current[i] = el)}>
            <Character look={r.look} pose="run" seed={r.id} width={68} height={110} />
          </g>
        ))}
      </svg>
      <ol className="mt-3 divide-y divide-divider">
        {runners.map((r, i) => (
          <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="w-5 text-right text-muted tabular-nums">{i + 1}</span>
            <span className="h-8 w-6 shrink-0 overflow-hidden">
              <Character look={r.look} className="h-8 w-6" />
            </span>
            <span className="min-w-0 flex-1 truncate">
              <span className={r.is_me ? "font-semibold" : ""}>{r.is_me ? "You" : r.first_name}</span>
              {r.look.name && <span className="text-muted"> · {r.look.name}</span>}
            </span>
            <span className="font-semibold text-game tabular-nums">{r.bonus_laps.toFixed(1)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
