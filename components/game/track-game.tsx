"use client";

import { useEffect, useRef, useState } from "react";
import { sendTaps } from "@/app/game-actions";
import { buzz } from "@/components/social";
import type { Look } from "@/lib/store";
import { Character, Coin, LANE, TrackScene } from "./art";
import { useCoinCheer, useCountTo } from "./coin-chip";
import { useOffscreenPause } from "./use-offscreen";

const TAP_LAPS = 0.02;
const TAPS_PER_DAY = 200;

// Seconds per visual lap: faster upgrades make the runner visibly quicker, within reason.
const lapSeconds = (rate: number) => Math.max(5, 12 - rate * 0.35);

// Your track (Play, Track tab). The runner laps the oval at your rate; tap anywhere on the track
// for a short sprint (+0.02 game laps, up to 200 taps a day). Taps go to the server in batches,
// which clamps them. The game-laps number ticks up live; the server recounts on every open.
export function TrackGame({
  track,
  look,
  bonusLaps,
  realLaps,
  rate,
  tapsToday,
  awayLaps,
  boosted,
  shades,
  partyHat,
}: {
  track: string;
  look: Look;
  bonusLaps: number;
  realLaps: number;
  rate: number;
  tapsToday: number;
  awayLaps: number;
  boosted: boolean;
  shades: boolean;
  partyHat: boolean;
}) {
  const runner = useRef<SVGGElement>(null);
  const scene = useRef<SVGSVGElement>(null);
  const onScreen = useOffscreenPause(scene);
  const lines = useRef<SVGGElement>(null);
  const [laps, setLaps] = useState(bonusLaps);
  const [taps, setTaps] = useState(tapsToday);
  const [sprint, setSprint] = useState(0);
  const pending = useRef(0);
  const boost = useRef(0);
  const shownReal = useCountTo(realLaps, 900);
  const cheering = useCoinCheer();

  // "While you were gone": the number counts up from where it was before the away laps.
  const [base, setBase] = useState(Math.max(0, bonusLaps - awayLaps));
  useEffect(() => {
    const t = setTimeout(() => setBase(bonusLaps), 300);
    return () => clearTimeout(t);
  }, [bonusLaps]);
  const counted = useCountTo(Math.round(base * 100), 1200) / 100;

  // Live idle laps between server counts (display only).
  useEffect(() => {
    const t0 = Date.now();
    const start = bonusLaps;
    const id = setInterval(() => setLaps(start + (rate * (Date.now() - t0)) / 3600_000), 1000);
    return () => clearInterval(id);
  }, [bonusLaps, rate]);

  // The runner's loop. requestAnimationFrame moves it; CSS swings the arms and legs.
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let f = bonusLaps % 1;
    let last = performance.now();
    let raf = 0;
    const place = () => {
      const a = f * 2 * Math.PI - Math.PI / 2;
      const x = LANE.cx + LANE.rx * Math.cos(a);
      const y = LANE.cy + LANE.ry * Math.sin(a);
      const flip = Math.sin(a) > 0 ? -1 : 1; // bottom of the oval: running left
      runner.current?.setAttribute("transform", `translate(${x - 12.2 * flip} ${y - 37}) scale(${0.36 * flip} 0.36)`);
      lines.current?.setAttribute("transform", `translate(${x} ${y - 16}) scale(${flip} 1)`);
      const stride = Math.round(520 / (1 + boost.current * 1.4));
      runner.current?.style.setProperty("--stride", `${stride}ms`);
    };
    const frame = (now: number) => {
      const dt = Math.min(60, now - last) / 1000;
      last = now;
      if (!onScreen.current) {
        raf = requestAnimationFrame(frame);
        return;
      }
      boost.current = Math.max(0, boost.current - dt * 1.4);
      f = (f + (dt / lapSeconds(rate)) * (1 + boost.current * 2.2)) % 1;
      place();
      raf = requestAnimationFrame(frame);
    };
    place();
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [bonusLaps, rate, onScreen]);

  // Send taps every 1.5 seconds while there are some waiting.
  useEffect(() => {
    const id = setInterval(() => {
      const n = pending.current;
      if (n === 0) return;
      pending.current = 0;
      void sendTaps(n);
    }, 1500);
    return () => {
      clearInterval(id);
      if (pending.current > 0) void sendTaps(pending.current);
    };
  }, []);

  const left = TAPS_PER_DAY - taps;
  const onTap = () => {
    if (left <= 0) return;
    setTaps((t) => t + 1);
    setLaps((l) => l + TAP_LAPS);
    setBase((b) => b + TAP_LAPS);
    pending.current += 1;
    boost.current = Math.min(1.2, boost.current + 0.6);
    setSprint((s) => s + 1);
    buzz(6);
  };

  const shownGame = Math.max(counted, laps);
  return (
    <div>
      <button
        type="button"
        onClick={onTap}
        aria-label={left > 0 ? `Sprint. ${left} taps left today` : "No sprints left today"}
        className="relative block w-full overflow-hidden rounded-xl select-none [-webkit-tap-highlight-color:transparent] active:scale-[0.995]"
        style={{ transition: "transform 200ms var(--ease-out-expo)" }}
      >
        <svg ref={scene} viewBox="0 0 320 190" className="block h-auto w-full" aria-hidden>
          <TrackScene track={track} />
          <g ref={lines}>
            <g key={sprint} className={sprint > 0 ? "speed-lines" : "opacity-0"}>
              {[-6, 0, 6].map((dy, i) => (
                <line key={i} x1={-30 + i * 2} y1={dy} x2={-14} y2={dy} stroke="#fffdf8" strokeWidth="2" strokeLinecap="round" />
              ))}
            </g>
          </g>
          <g ref={runner}>
            <Character look={look} pose={cheering ? "cheer" : "run"} shades={shades} partyHat={partyHat} width={68} height={110} />
          </g>
        </svg>
        <span className="absolute inset-x-0 bottom-2 text-center text-xs font-medium text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">
          {left > 0 ? `Tap to sprint · ${left} left today` : "Sprints are back tomorrow"}
        </span>
      </button>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-background px-3 py-2.5">
          <p className="font-display text-2xl tabular-nums">{shownReal.toLocaleString("en-US")}</p>
          <p className="text-xs text-muted">Real laps, from Strava</p>
        </div>
        <div className="rounded-xl bg-background px-3 py-2.5">
          <p className="font-display text-2xl text-game tabular-nums">{shownGame.toFixed(2)}</p>
          <p className="flex items-center gap-1 text-xs text-muted">
            <Coin className="h-3 w-3" />
            Game laps{boosted ? " · 2x on" : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
