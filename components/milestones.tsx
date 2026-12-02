import type { ReactNode } from "react";
import { howLong } from "@/lib/format";
import { EggSvg } from "./egg";
import { StillForReducedMotion } from "./smil";

// "How far we've come": the family's Strava distance and climbing, turned into six pictures.
// Each one is an SVG drawn on the server. The traveller (bear, runner, cougar, airplane, boat, rocket)
// is moved along a path by the SVG's own <animateMotion>: it starts at the beginning of the path
// and stops a fraction of the way along, where the family really is.

export const EVEREST_M = 8848.86; // meters above sea level (29,032 ft)
export const LAP_M = 400; // one lap of a standard track
export const SLC_PROVO_MILES = 45; // downtown Provo to downtown Salt Lake City, by road
export const EARTH_MILES = 24901; // around the equator
export const MOON_MILES = 238855; // average distance, Earth to Moon
export const ATLANTIC_MILES = 3460; // New York to London, straight across

const METERS_PER_MILE = 1609.344;
const int = (n: number) => Math.round(n).toLocaleString("en-US");
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const times = (n: number) => (n >= 10 ? int(n) : n >= 1 ? n.toFixed(1) : n.toFixed(2));

// Moves its children from the start of `path` to `to` (0..1) of the way along it, once.
// loop = keep circling instead (the runner on the track, the airplane around the world).
function Travel({
  path,
  to = 1,
  seconds = 2.8,
  loop = false,
  rotate = false,
  children,
}: {
  path: string;
  to?: number;
  seconds?: number;
  loop?: boolean;
  rotate?: boolean;
  children: ReactNode;
}) {
  const f = Math.min(Math.max(to, 0), 1);
  return (
    <g>
      {children}
      {loop ? (
        <animateMotion dur={`${seconds}s`} repeatCount="indefinite" path={path} rotate={rotate ? "auto" : undefined} />
      ) : (
        <animateMotion
          dur={`${seconds}s`}
          fill="freeze"
          calcMode="spline"
          keyTimes="0;1"
          keySplines="0.3 0 0.2 1"
          keyPoints={`0;${f.toFixed(4)}`}
          path={path}
          rotate={rotate ? "auto" : undefined}
        />
      )}
    </g>
  );
}

function Tile({
  label,
  value,
  unit,
  detail,
  eta,
  dark = false,
  children,
}: {
  label: string;
  value: string;
  unit: string;
  detail: string;
  eta: { headline: string; note: string }; // the hover card: how long until the next arrival
  dark?: boolean;
  children: ReactNode;
}) {
  // Focusable, so a tap (phones) or the Tab key shows the card that a mouse gets by hovering.
  // The card covers the caption, not the picture, so the picture stays free to click:
  // each one hides a small surprise (see EggSvg and the data-egg marks below).
  return (
    <li
      tabIndex={0}
      className="rise group relative flex flex-col overflow-hidden rounded-[28px] border border-divider bg-surface outline-offset-2"
    >
      <div className={dark ? "bg-accent-900" : "bg-accent-100"}>
        <EggSvg label={`${label}: ${value} ${unit}. ${detail}`}>{children}</EggSvg>
      </div>
      <div className="relative flex flex-1 flex-col px-4 py-3.5">
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-0.5">
          <span className="font-display text-[2rem] leading-9 tabular-nums">{value}</span>
          <span className="ml-1.5 text-sm text-muted">{unit}</span>
        </p>
        <p className="mt-1 text-sm text-muted text-pretty tabular-nums">{detail}</p>
        <div
          role="tooltip"
          className="pointer-events-none absolute inset-1.5 flex translate-y-2 flex-col justify-center rounded-[22px] bg-accent-900 px-4 py-2 text-white opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus:translate-y-0 group-focus:opacity-100"
        >
          <p className="font-display text-lg leading-6 text-balance">{eta.headline}</p>
          <p className="mt-0.5 text-xs text-white/75 text-pretty tabular-nums">{eta.note}</p>
        </div>
        {/* The same estimate in plain sight for screen readers. */}
        <p className="sr-only">
          {eta.headline} {eta.note}
        </p>
      </div>
    </li>
  );
}

// A burst of dots (fireworks, confetti) for a surprise: hidden until the picture is clicked.
function Sparks({ x, y, colors, n = 12 }: { x: number; y: number; colors: string[]; n?: number }) {
  return (
    <g className="egg-sparks" transform={`translate(${x} ${y})`}>
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          r={2.2}
          fill={colors[i % colors.length]}
          style={{ "--a": `${(i * 360) / n}deg`, "--d": `${22 + (i % 3) * 9}px`, animationDelay: `${(i % 4) * 60}ms` } as React.CSSProperties}
        />
      ))}
    </g>
  );
}

// A little speech bubble that pops up for a surprise.
function Bubble({ x, y, text, width = 54 }: { x: number; y: number; text: string; width?: number }) {
  return (
    <g className="egg-pop" transform={`translate(${x} ${y})`}>
      <g>
        <rect x={-width / 2} y={-22} width={width} height={20} rx={10} fill="#fffdf8" stroke="#1c1b1a" strokeWidth="1.2" />
        <path d="M-4 -3 L0 4 L4 -3 Z" fill="#fffdf8" stroke="#1c1b1a" strokeWidth="1.2" strokeLinejoin="round" />
        <rect x={-5} y={-5} width={10} height={3} fill="#fffdf8" />
        <text x={0} y={-8} textAnchor="middle" fontSize="11" fontWeight="600" fill="#1c1b1a">
          {text}
        </text>
      </g>
    </g>
  );
}

// ---- the travellers (each drawn around its own 0,0 so it sits on the path) ----

function Bear() {
  return (
    <g className="bob" data-egg>
      <ellipse cx="0" cy="-9" rx="11" ry="8.5" fill="#6b4510" />
      <circle cx="9" cy="-17" r="6.5" fill="#6b4510" />
      <circle cx="5" cy="-22.5" r="2.4" fill="#6b4510" />
      <circle cx="12.5" cy="-22.5" r="2.4" fill="#6b4510" />
      <ellipse cx="13.5" cy="-15.5" rx="3.2" ry="2.4" fill="#cda766" />
      <circle cx="15.5" cy="-16" r="0.9" fill="#1c1b1a" />
      <circle cx="10" cy="-18.5" r="0.9" fill="#1c1b1a" />
      <rect x="-9" y="-4" width="5" height="6" rx="2.2" fill="#553609" />
      <rect x="3" y="-4" width="5" height="6" rx="2.2" fill="#553609" />
      <circle cx="-11" cy="-10" r="2.2" fill="#553609" />
    </g>
  );
}

// The runner's arms and legs swing from the shoulder and the hip (CSS, see .limb-a / .limb-b).
function Runner() {
  return (
    <g data-egg stroke="#1c1b1a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <circle cx="1" cy="-22" r="3.6" fill="#b05a48" stroke="none" />
      <path d="M0 -18 L-1 -9" />
      <path className="limb-a" style={{ transformOrigin: "0px -16px" }} d="M0 -16 L4 -12 L7 -14" />
      <path className="limb-b" style={{ transformOrigin: "0px -16px" }} d="M0 -16 L-4 -12 L-7 -14" />
      <path className="limb-b" style={{ transformOrigin: "-1px -9px" }} d="M-1 -9 L3 -4 L1 1" />
      <path className="limb-a" style={{ transformOrigin: "-1px -9px" }} d="M-1 -9 L-3 -4 L-7 -1" />
    </g>
  );
}

// An original cougar: no team's mascot.
function Cougar({ flip = false }: { flip?: boolean }) {
  return (
    <g data-egg className="egg-hop" transform={flip ? "scale(-1 1)" : undefined}>
      <g className="bob">
        <path d="M-13 -11 C-22 -12 -24 -20 -19 -24" fill="none" stroke="#b8893f" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="0" cy="-10" rx="13" ry="6.5" fill="#cda766" />
        <circle cx="13" cy="-15" r="6" fill="#cda766" />
        <path d="M8.5 -19.5 L9.5 -24 L12.5 -20.5 Z M14 -20.5 L17 -24 L17.5 -19 Z" fill="#b8893f" />
        <ellipse cx="17" cy="-13.5" rx="2.6" ry="2" fill="#fffdf8" />
        <circle cx="18.6" cy="-14.2" r="0.9" fill="#1c1b1a" />
        <circle cx="13.5" cy="-16.5" r="0.9" fill="#1c1b1a" />
        <rect x="-10" y="-6" width="4" height="7" rx="1.8" fill="#b8893f" />
        <rect x="-3" y="-6" width="4" height="7" rx="1.8" fill="#b8893f" />
        <rect x="5" y="-6" width="4" height="7" rx="1.8" fill="#b8893f" />
      </g>
    </g>
  );
}

// Drawn pointing right. .plane-turn (CSS) turns it to face left for the half of the loop where
// it flies right to left, so it is never upside down.
function Plane() {
  return (
    <g className="plane-turn" data-egg>
      <path d="M-13 0 L9 0 C14 0 15 3 9 3.5 L-11 3.5 Z" fill="#fffdf8" stroke="#1c1b1a" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M-2 0.5 L-9 -9 L-5 -9 L5 0.5 Z M-2 3 L-9 12 L-5 12 L5 3 Z" fill="#b05a48" stroke="#1c1b1a" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M-13 0 L-16 -6 L-13 -6 L-9 0 Z" fill="#b05a48" stroke="#1c1b1a" strokeWidth="1.2" strokeLinejoin="round" />
    </g>
  );
}

function Boat() {
  return (
    <g className="bob" data-egg>
      <path d="M0 -30 L0 -8 L-13 -8 Z" fill="#fffdf8" stroke="#1c1b1a" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M2.5 -25 L2.5 -8 L13 -8 Z" fill="#b05a48" stroke="#1c1b1a" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M-18 -6 H18 L12 3 H-12 Z" fill="#1c1b1a" />
    </g>
  );
}

function Cow() {
  return (
    <g>
      <ellipse cx="0" cy="0" rx="9" ry="5.5" fill="#fffdf8" />
      <ellipse cx="-2" cy="-1" rx="3" ry="2.2" fill="#1c1b1a" />
      <circle cx="9.5" cy="-3" r="3.6" fill="#fffdf8" />
      <ellipse cx="11.5" cy="-1.5" rx="2" ry="1.5" fill="#e9b8b0" />
      <path d="M7.5 -6 L6.5 -8.5 M11 -6.200 L12 -8.500" stroke="#fffdf8" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M-6 4 L-8 9 M-2 5 L-3 10 M3 5 L4 10 M6.500 4 L9 8.500" stroke="#fffdf8" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M-9 -1 Q-13 -3 -12 2" stroke="#fffdf8" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Ufo() {
  return (
    <g>
      <ellipse cx="0" cy="-4" rx="7" ry="6" fill="#dbe6ec" stroke="#1c1b1a" strokeWidth="1.2" />
      <ellipse cx="0" cy="0" rx="15" ry="4.5" fill="#a8a5a0" stroke="#1c1b1a" strokeWidth="1.2" />
      <circle cx="-8" cy="0.5" r="1.2" fill="#d9b23c" />
      <circle cx="0" cy="1.5" r="1.2" fill="#d9b23c" />
      <circle cx="8" cy="0.5" r="1.2" fill="#d9b23c" />
    </g>
  );
}

function Whale() {
  return (
    <g>
      <path className="egg-spout" d="M4 -16 Q0 -28 -6 -24 M4 -16 Q8 -29 14 -24 M4 -16 L4 -27" fill="none" stroke="#fffdf8" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M-22 6 C-20 -10 6 -16 20 -4 C24 -8 30 -10 34 -8 C31 -4 30 0 27 4 C18 10 -8 12 -22 6 Z" fill="#4a6fa5" />
      <circle cx="-12" cy="-2" r="1.5" fill="#fffdf8" />
      <path d="M-20 4 Q-12 8 -4 6" fill="none" stroke="#dbe6ec" strokeWidth="1.2" strokeLinecap="round" />
    </g>
  );
}

function Rocket() {
  return (
    <g data-egg>
      <path className="flame" d="M-11 0 L-22 -3.5 L-18 0 L-22 3.5 Z" fill="#e8a23d" />
      <path d="M-11 -5 L5 -5 C12 -5 16 -1.5 18 0 C16 1.5 12 5 5 5 L-11 5 Z" fill="#fffdf8" stroke="#fffdf8" strokeWidth="0.5" />
      <path d="M-11 -5 L-16 -10 L-6 -5 Z M-11 5 L-16 10 L-6 5 Z" fill="#b05a48" />
      <circle cx="6" cy="0" r="2.4" fill="#4a6fa5" />
    </g>
  );
}

// ---- the six tiles ----

export function Milestones({
  meters,
  climbMeters,
  milesPerDay,
  climbMetersPerDay,
}: {
  meters: number;
  climbMeters: number;
  milesPerDay: number; // the family's average over the last year
  climbMetersPerDay: number;
}) {
  const miles = meters / METERS_PER_MILE;
  // "How long until we get there?" = what is left, divided by the family's average day.
  const pace = `At the family's pace over the last year: ${milesPerDay.toFixed(1)} miles a day.`;
  const climbPace = `At the family's pace over the last year: ${int(climbMetersPerDay * 3.28084)} ft of climbing a day.`;
  const noPace = { headline: "No estimate yet", note: "It needs Strava activities from the last year." };
  const eta = (milesLeft: number, to: string) =>
    milesPerDay > 0 ? { headline: `${cap(howLong(milesLeft / milesPerDay))} ${to}`, note: `${int(milesLeft)} miles to go. ${pace}` } : noPace;

  const summits = climbMeters / EVEREST_M;
  const climbFt = climbMeters * 3.28084;
  const laps = meters / LAP_M;
  const trips = miles / SLC_PROVO_MILES;
  const heading = Math.floor(trips) % 2 === 0; // even trip number = walking north to Salt Lake
  const tripPart = trips % 1;
  const around = miles / EARTH_MILES;
  const moonPart = Math.min(miles / MOON_MILES, 1);
  const crossings = miles / ATLANTIC_MILES;
  const eastbound = Math.floor(crossings) % 2 === 0; // even crossing number = sailing east to London
  const SEA = eastbound ? "M 46 122 H 274" : "M 274 122 H 46";

  const SLOPE = "M 46 160 L 110 104 L 132 112 L 196 34";
  const TRACK = "M 100 54 H 220 A 38 38 0 0 1 220 130 H 100 A 38 38 0 0 1 100 54 Z";
  const ROAD = heading ? "M 44 138 H 276" : "M 276 138 H 44";
  const ORBIT = "M 40 100 A 120 40 0 1 1 280 100 A 120 40 0 1 1 40 100";
  const TO_MOON = "M 52 142 C 110 60 190 30 262 46";

  return (
    <>
      <StillForReducedMotion />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Tile
          label="Climbing Everest"
          value={times(summits)}
          unit={summits === 1 ? "time up Everest" : "times up Everest"}
          detail={`${int(climbFt)} ft climbed. Everest is 29,032 ft.`}
          eta={
            climbMetersPerDay > 0
              ? {
                  headline: `${cap(howLong(((1 - (summits % 1)) * EVEREST_M) / climbMetersPerDay))} to the next summit`,
                  note: `${int((1 - (summits % 1)) * EVEREST_M * 3.28084)} ft to go. ${climbPace}`,
                }
              : noPace
          }
        >
          <path d="M0 180 L0 150 L60 112 L96 134 L150 96 L196 34 L236 92 L262 78 L320 140 L320 180 Z" fill="#cfc9bf" />
          <path d="M22 180 L196 34 L300 180 Z" fill="#a8a5a0" />
          <path d="M196 34 L170 66 L184 62 L194 74 L206 60 L220 68 Z" fill="#fffdf8" />
          <path d={SLOPE} fill="none" stroke="#fffdf8" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
          {/* Surprise: click the flag (or the bear) for fireworks over the summit. */}
          <Sparks x={150} y={34} colors={["#d9b23c", "#b05a48", "#fffdf8"]} />
          <Sparks x={244} y={26} colors={["#b05a48", "#4f6150", "#d9b23c"]} />
          <Sparks x={196} y={4} colors={["#fffdf8", "#d9b23c", "#b05a48"]} n={14} />
          <g transform="translate(196 34)" data-egg>
            <rect x="-10" y="-24" width="30" height="28" fill="transparent" />
            <line x1="0" y1="0" x2="0" y2="-18" stroke="#1c1b1a" strokeWidth="1.8" strokeLinecap="round" />
            <path className="egg-wave" d="M0 -18 L13 -14 L0 -9 Z" fill="#b05a48" />
          </g>
          <Bubble x={236} y={62} text="Summit!" width={62} />
          <Travel path={SLOPE} to={summits >= 1 && summits % 1 < 0.02 ? 1 : summits % 1}>
            <Bear />
          </Travel>
        </Tile>

        <Tile
          label="Laps around a track"
          value={int(laps)}
          unit={Math.round(laps) === 1 ? "lap" : "laps"}
          detail={`${int(miles)} miles, 400 meters at a time.`}
          eta={
            milesPerDay > 0
              ? { headline: `${int((milesPerDay * METERS_PER_MILE) / LAP_M)} laps on an average day`, note: pace }
              : noPace
          }
        >
          <rect x="0" y="0" width="320" height="180" fill="#dfe5d2" />
          <path d={TRACK} fill="none" stroke="#b05a48" strokeWidth="26" />
          <path d={TRACK} fill="none" stroke="#fffdf8" strokeWidth="1.2" strokeDasharray="6 6" />
          <path d="M100 68 H220 A24 24 0 0 1 220 116 H100 A24 24 0 0 1 100 68 Z" fill="#c9d3b6" />
          {/* Surprise: click the finish line (or the runner) for a personal record. */}
          <g data-egg>
            <rect x="150" y="38" width="20" height="32" fill="transparent" />
            <line x1="160" y1="42" x2="160" y2="66" stroke="#fffdf8" strokeWidth="2.5" />
          </g>
          <Sparks x={160} y={54} colors={["#d9b23c", "#fffdf8", "#4f6150"]} n={14} />
          <Bubble x={160} y={104} text="New record!" width={84} />
          <Travel path={TRACK} loop seconds={7}>
            <g transform="translate(0 6)">
              <Runner />
            </g>
          </Travel>
        </Tile>

        <Tile
          label="Provo to Salt Lake City"
          value={times(trips)}
          unit={trips === 1 ? "trip" : "trips"}
          detail={`${SLC_PROVO_MILES} miles each way. Now walking ${heading ? "north to Salt Lake" : "back south to Provo"}.`}
          eta={eta((1 - tripPart) * SLC_PROVO_MILES, heading ? "to Salt Lake City" : "to Provo")}
        >
          <path d="M0 120 L40 70 L70 96 L112 44 L150 92 L186 58 L230 100 L262 72 L320 118 L320 180 L0 180 Z" fill="#cfc9bf" />
          <path d="M112 44 L98 62 L108 59 L114 67 L124 60 Z M186 58 L176 71 L185 68 L192 75 L197 69 Z" fill="#fffdf8" />
          <rect x="0" y="138" width="320" height="42" fill="#e6dfd3" />
          <line x1="44" y1="138" x2="276" y2="138" stroke="#4a4741" strokeWidth="3" strokeLinecap="round" />
          <line x1="44" y1="138" x2={44 + 232 * (heading ? tripPart : 1 - tripPart)} y2="138" stroke="#b05a48" strokeWidth="3" strokeLinecap="round" opacity={heading ? 1 : 0} />
          <g fill="#4a4741">
            <rect x="26" y="120" width="10" height="18" />
            <rect x="38" y="126" width="9" height="12" />
            <path d="M24 120 L31 112 L38 120 Z" />
            <rect x="272" y="106" width="9" height="32" />
            <rect x="283" y="116" width="8" height="22" />
            <rect x="262" y="122" width="8" height="16" />
          </g>
          <text x="36" y="158" textAnchor="middle" fontSize="11" fill="#5e5a54">Provo</text>
          <text x="276" y="158" textAnchor="middle" fontSize="11" fill="#5e5a54">Salt Lake</text>
          <Travel path={ROAD} to={tripPart}>
            <Cougar flip={!heading} />
          </Travel>
          {/* Surprise: click the cougar. */}
          <Bubble x={44 + 232 * (heading ? tripPart : 1 - tripPart)} y={100} text="Rawr!" width={50} />
        </Tile>

        <Tile
          label="Around the world"
          value={around >= 1 ? times(around) : `${(around * 100).toFixed(around < 0.1 ? 1 : 0)}%`}
          unit={around >= 1 ? "times around" : "of the way around"}
          detail={`${int(miles)} of ${int(EARTH_MILES)} miles around the equator.`}
          eta={eta((1 - (around % 1)) * EARTH_MILES, around >= 1 ? "to finish this lap of the world" : "to get around the world")}
        >
          <path d="M 40 100 A 120 40 0 0 1 280 100" fill="none" stroke="#a8a5a0" strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" />
          <circle cx="160" cy="92" r="56" fill="#8fb0c9" />
          <g fill="#c9d3b6">
            <path d="M126 62 C138 52 156 54 160 66 C164 78 150 82 146 94 C142 106 130 102 124 92 C118 82 118 70 126 62 Z" />
            <path d="M172 96 C184 90 198 96 200 110 C202 124 190 136 180 132 C170 128 164 104 172 96 Z" />
            <path d="M178 52 C188 48 200 56 204 66 C196 72 184 70 178 62 Z" />
          </g>
          <circle cx="160" cy="92" r="56" fill="none" stroke="#1c1b1a" strokeWidth="1.5" opacity="0.25" />
          <path d="M 280 100 A 120 40 0 0 1 40 100" fill="none" stroke="#6b665e" strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" />
          {/* The airplane never lands: it keeps circling. The number below is the real progress. */}
          {/* Surprise: click the globe (or the airplane) and someone else flies by. */}
          <circle cx="160" cy="92" r="56" fill="transparent" data-egg />
          <g className="egg-flyby">
            <Ufo />
          </g>
          <Travel path={ORBIT} loop seconds={9}>
            <Plane />
          </Travel>
        </Tile>

        <Tile
          label="Across the Atlantic"
          value={times(crossings)}
          unit={crossings === 1 ? "crossing" : "crossings"}
          detail={`New York to London is ${int(ATLANTIC_MILES)} miles. Now sailing ${eastbound ? "east to London" : "back west to New York"}.`}
          eta={eta((1 - (crossings % 1)) * ATLANTIC_MILES, eastbound ? "to reach London" : "to reach New York")}
        >
          <rect x="0" y="0" width="320" height="180" fill="#dbe6ec" />
          <circle cx="258" cy="40" r="15" fill="#f1d9a0" />
          <path d="M0 118 H34 L40 106 L46 118 V180 H0 Z M274 118 L280 104 L288 112 L296 100 L302 118 H320 V180 H274 Z" fill="#a8a5a0" />
          <path d="M0 124 Q 20 116 40 124 T 80 124 T 120 124 T 160 124 T 200 124 T 240 124 T 280 124 T 320 124 V180 H0 Z" fill="#8fb0c9" />
          <path d="M0 140 Q 20 133 40 140 T 80 140 T 120 140 T 160 140 T 200 140 T 240 140 T 280 140 T 320 140 V180 H0 Z" fill="#7a9db9" />
          <text x="10" y="170" fontSize="11" fill="#fffdf8">New York</text>
          <text x="310" y="170" textAnchor="end" fontSize="11" fill="#fffdf8">London</text>
          {/* Surprise: click the water (or the boat) and a whale comes up for air. */}
          <rect x="60" y="126" width="200" height="54" fill="transparent" data-egg />
          <g transform={`translate(${eastbound ? 96 : 224} 158)`}>
            <g className="egg-rise">
              <Whale />
            </g>
          </g>
          <Travel path={SEA} to={crossings % 1}>
            <g transform={eastbound ? undefined : "scale(-1 1)"}>
              <Boat />
            </g>
          </Travel>
        </Tile>

        <Tile
          dark
          label="To the Moon"
          value={int(Math.max(MOON_MILES - miles, 0))}
          unit="miles to go"
          detail={`${(moonPart * 100).toFixed(moonPart < 0.1 ? 2 : 1)}% of the ${int(MOON_MILES)} miles there.`}
          eta={miles >= MOON_MILES ? { headline: "We made it to the Moon", note: pace } : eta(MOON_MILES - miles, "to reach the Moon")}
        >
          <g fill="#fffdf8">
            {[[30, 30, 1.2], [84, 22, 0.9], [130, 48, 1.1], [176, 18, 0.8], [210, 70, 1], [296, 110, 1.2], [250, 140, 0.9], [150, 150, 1], [100, 96, 0.8], [300, 24, 0.9]].map(
              ([x, y, r], i) => (
                <circle key={i} cx={x} cy={y} r={r} className="twinkle" style={{ animationDelay: `${i * 370}ms` }} />
              ),
            )}
          </g>
          <path d={TO_MOON} fill="none" stroke="#fffdf8" strokeWidth="1.5" strokeDasharray="1 7" strokeLinecap="round" opacity="0.6" />
          <circle cx="34" cy="160" r="40" fill="#8fb0c9" />
          <path d="M14 136 C26 128 40 134 42 146 C44 158 30 160 24 170 C18 176 4 168 4 156 C4 148 8 140 14 136 Z" fill="#c9d3b6" />
          {/* Surprise: click the Moon (or the rocket). */}
          <g className="egg-over-moon">
            <Cow />
          </g>
          <circle cx="276" cy="44" r="22" fill="#e6dfd3" data-egg />
          <circle cx="268" cy="38" r="4.5" fill="#cfc9bf" />
          <circle cx="282" cy="52" r="3.2" fill="#cfc9bf" />
          <circle cx="284" cy="36" r="2.2" fill="#cfc9bf" />
          {/* The rocket is drawn at least a little way off the ground so it can be seen. */}
          <Travel path={TO_MOON} to={Math.max(moonPart, 0.05)} rotate seconds={3.4}>
            <Rocket />
          </Travel>
        </Tile>
      </ul>
    </>
  );
}
