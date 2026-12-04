import { useId, type ReactNode } from "react";
import type { Look } from "@/lib/store";

// All game art, original SVG drawn for this app (the same approach as the medallions). Pure
// functions with no hooks, so server and client components can both draw them.
// Colors here are illustration-only (DESIGN.md, Game art): nothing else in the UI borrows them.


// Round SVG numbers so server and browser print the same digits (hydration).
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const SKINS = ["#f3d6bd", "#e8b994", "#d39f78", "#b47a52", "#8a5837", "#5c3a25"];
export const HAIR_COLORS = ["#1f1a17", "#4a3526", "#7a4a2a", "#b07a3c", "#d9b46e", "#8f8a84"];
export const HAIR_NAMES = ["Crop", "Ponytail", "Bun", "Curls", "Long", "Buzz", "None", "Swoop"];
export const FACE_NAMES = ["Smile", "Grin", "Calm", "Wow", "Wink"];

// Free basics everyone owns, so nobody has to buy anything to start.
export const FREE_GEAR: { id: string; slot: "top" | "shoes"; name: string }[] = [
  { id: "top-tee-olive", slot: "top", name: "Olive tee" },
  { id: "top-tee-heart", slot: "top", name: "Red tee" },
  { id: "top-tee-stone", slot: "top", name: "Stone tee" },
  { id: "top-tee-ochre", slot: "top", name: "Ochre tee" },
  { id: "shoes-white", slot: "shoes", name: "White trainers" },
  { id: "shoes-ink", slot: "shoes", name: "Black trainers" },
];

const TOP_COLORS: Record<string, string> = {
  "top-tee-olive": "#4f6150",
  "top-tee-heart": "#b05a48",
  "top-tee-stone": "#6b665e",
  "top-tee-ochre": "#9a6417",
  "top-singlet": "#f4efe6",
  "top-sweater": "#b05a48",
};
const SHOE_COLORS: Record<string, [string, string]> = {
  "shoes-white": ["#f4efe6", "#a8a5a0"],
  "shoes-ink": ["#2a2a2e", "#6b665e"],
  "shoes-flats": ["#b05a48", "#f4efe6"],
};

// ---------------------------------------------------------------------------------------------
// The character, side-on, facing right. viewBox 0 0 60 100; feet at y = 96.
// pose "stand" breathes (the parent animates it); "run" swings arms and legs via CSS classes.
// ---------------------------------------------------------------------------------------------
function Hair({ style, color }: { style: number; color: string }) {
  switch (style) {
    case 0: // crop
      return <path d="M19 21c0-8 5-12 11.5-12S42 12 42 18c-3-2-6-3-9-3-4 0-7 2-9 6l-1 5-3 1z" fill={color} />;
    case 1: // ponytail
      return (
        <g fill={color}>
          <path d="M19 22c0-8 5-13 12-13s11 4 11 9c-4-2-8-3-12-2-4 1-6 4-7 8l-1 4-3-1z" />
          <path d="M19 17c-6 0-9 5-8 13 3-3 6-5 9-6z" />
          <circle cx="19.5" cy="17" r="2.2" fill="#b05a48" />
        </g>
      );
    case 2: // bun
      return (
        <g fill={color}>
          <circle cx="23" cy="9" r="5" />
          <path d="M19 22c0-8 5-12 12-12s11 4 11 8c-4-2-8-2-12-1-4 1-6 4-7 8l-1 4-3-1z" />
        </g>
      );
    case 3: // curls
      return (
        <g fill={color}>
          {[[21, 14], [26, 10], [32, 9], [38, 12], [20, 20], [23, 24], [41, 16]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="4.6" />
          ))}
        </g>
      );
    case 4: // long
      return <path d="M18 24c-1-10 5-15 12.5-15S43 13 42 19c-4-2-8-3-12-2-3 1-5 4-6 7l-1 15c-3 0-5-1-6-3z" fill={color} />;
    case 5: // buzz
      return <path d="M19.5 20c1-7 6-10 11-10s10 3 11 8c-5-2-10-2-15-1-3 1-5 3-6 6z" fill={color} opacity="0.85" />;
    case 7: // swoop
      return <path d="M19 22c-1-9 6-14 13-13 6 1 10 5 10 10-3-1-6 0-8-2-3 3-7 3-10 3l-2 5-3-1z" fill={color} />;
    default: // none
      return null;
  }
}

function Face({ face }: { face: number }) {
  const ink = "#1c1b1a";
  const mouth = [
    <path key="m" d="M35 27.5q2.5 2 5 0" stroke={ink} strokeWidth="1.3" fill="none" strokeLinecap="round" />,
    <path key="m" d="M34.5 27q3 3.2 6 0z" fill={ink} />,
    <path key="m" d="M35.5 28h4" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />,
    <circle key="m" cx="38" cy="28.2" r="1.5" fill={ink} />,
    <path key="m" d="M35 27.5q2.5 2 5 0" stroke={ink} strokeWidth="1.3" fill="none" strokeLinecap="round" />,
  ][face] ?? null;
  return (
    <g>
      {face === 4 ? (
        <path d="M35.5 21.5h3" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
      ) : (
        <circle cx="37" cy="21.5" r="1.4" fill={ink} />
      )}
      <circle cx="36" cy="25.3" r="1.6" fill="#e39a86" opacity="0.45" />
      {mouth}
    </g>
  );
}

export function HatArt({ id }: { id: string | null }) {
  switch (id) {
    case "hat-headband":
      return <rect x="18.5" y="15" width="24" height="4.2" rx="2" fill="#4f6150" />;
    case "hat-cap":
      return (
        <g>
          <path d="M19 19c0-7 5-11 11.5-11S42 12 42 19z" fill="#222428" />
          <path d="M40 17.5h9a1.6 1.6 0 0 1 0 3.2h-9z" fill="#222428" />
          <circle cx="30.5" cy="8.8" r="1.1" fill="#4a4741" />
        </g>
      );
    case "hat-pumpkin":
      return (
        <g>
          <ellipse cx="30.5" cy="13" rx="12" ry="7.5" fill="#c8752f" />
          <path d="M26 7c1 3 1 9 0 13M35 7c-1 3-1 9 0 13" stroke="#9a5420" strokeWidth="1" fill="none" />
          <path d="M30.5 6c0-2 1-3.5 3-4" stroke="#4f6150" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case "hat-party":
      return (
        <g>
          <path d="M24 13 L31 -6 L37 13z" fill="#b8893f" />
          <path d="M26 7l9-2M27.5 1l6-1.5" stroke="#f4efe6" strokeWidth="1.4" />
          <circle cx="31" cy="-6" r="2.4" fill="#b05a48" />
        </g>
      );
    default:
      return null;
  }
}

function Top({ id, arm = false }: { id: string; arm?: boolean }) {
  const c = TOP_COLORS[id] ?? TOP_COLORS["top-tee-olive"];
  if (arm) return <path d="M0 0v12" stroke={c} strokeWidth="6.5" strokeLinecap="round" />;
  return (
    <g>
      <path d="M21 41c0-4 3-7 7-7h5c4 0 7 3 7 7v19H21z" fill={c} />
      {id === "top-singlet" && (
        <g>
          <path d="M21 41c0-4 3-7 7-7h5c4 0 7 3 7 7v19H21z" fill="none" stroke="#d9d2c5" strokeWidth="0.8" />
          <rect x="26" y="44" width="11" height="8" rx="1" fill="#fffdf8" stroke="#b05a48" strokeWidth="0.8" />
          <text x="31.5" y="50.3" fontSize="5.5" textAnchor="middle" fontWeight="700" fill="#b05a48" fontFamily="Inter, sans-serif">26</text>
        </g>
      )}
      {id === "top-sweater" && (
        <g stroke="#f4efe6" strokeWidth="1.3" strokeDasharray="2 2">
          <path d="M21 46h19M21 53h19" />
        </g>
      )}
    </g>
  );
}

function Shoe({ id }: { id: string }) {
  const [c, sole] = SHOE_COLORS[id] ?? SHOE_COLORS["shoes-white"];
  return (
    <g>
      <path d="M-3 0h8c3 0 5 1.5 5 3.5H-3z" fill={c} />
      <rect x="-3" y="3" width="13" height="1.8" rx="0.9" fill={sole} />
      {id === "shoes-flats" && <path d="M0 1.6l5-1" stroke="#f4efe6" strokeWidth="1" />}
    </g>
  );
}

export function Character({
  look,
  pose = "stand",
  partyHat = false,
  shades = false,
  className = "",
  width,
  height,
  x,
  y,
}: {
  x?: number;
  y?: number;
  look: Look;
  pose?: "stand" | "run";
  partyHat?: boolean;
  shades?: boolean;
  className?: string;
  width?: number;
  height?: number;
}) {
  const skin = SKINS[look.skin] ?? SKINS[2];
  const hair = HAIR_COLORS[look.hair_color] ?? HAIR_COLORS[1];
  const shorts = "#4a4741";
  const run = pose === "run";
  const leg = (back: boolean) => (
    <g className={run ? (back ? "run-leg-b" : "run-leg-f") : ""} style={{ transformOrigin: "30px 60px" }}>
      <path d="M30 60v26" stroke={back ? shadeOf(skin) : skin} strokeWidth="6" strokeLinecap="round" />
      <path d="M30 59v9" stroke={back ? "#3a3833" : shorts} strokeWidth="9" strokeLinecap="round" />
      <g transform="translate(28 91)">
        <Shoe id={look.shoes} />
      </g>
    </g>
  );
  const arm = (back: boolean) => (
    <g className={run ? (back ? "run-arm-b" : "run-arm-f") : ""} style={{ transformOrigin: "30.5px 39px" }}>
      <path d="M30.5 39v17" stroke={back ? shadeOf(skin) : skin} strokeWidth="5" strokeLinecap="round" />
      <g transform="translate(30.5 38)">
        <Top id={look.top} arm />
      </g>
    </g>
  );
  return (
    <svg viewBox="-4 -10 68 110" className={className} x={x} y={y} width={width} height={height} overflow="visible" aria-hidden>
      {arm(true)}
      {leg(true)}
      {leg(false)}
      <Top id={look.top} />
      <rect x="27.5" y="30" width="6" height="6" rx="2" fill={skin} />
      <circle cx="30.5" cy="21" r="11" fill={skin} />
      <Hair style={look.hair} color={hair} />
      <Face face={look.face} />
      <circle cx="21.5" cy="23" r="2.2" fill={shadeOf(skin)} />
      <HatArt id={partyHat ? "hat-party" : look.hat} />
      {(shades || look.extra === "extra-shades") && (
        <g>
          <path d="M31 20.2h9.5l-.6 3.2c-.3 1.4-1.7 2.2-3.2 2.2h-1.8c-1.6 0-3-1-3.4-2.5z" fill="#1c1b1a" />
          <path d="M24 19.5h8" stroke="#1c1b1a" strokeWidth="1.2" />
        </g>
      )}
      {arm(false)}
    </svg>
  );
}

function shadeOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.82));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("")}`;
}

// A round head-and-shoulders portrait inside your frame. viewBox 0 0 60 60, so it scales with its box.
export function Portrait({ look, partyHat = false }: { look: Look; partyHat?: boolean }) {
  const id = useId();
  return (
    <FrameArt id={look.frame}>
      <clipPath id={id}>
        <circle cx="30" cy="30" r="24" />
      </clipPath>
      <circle cx="30" cy="30" r="24" fill="#efe9de" />
      <g clipPath={`url(#${id})`}>
        <Character look={look} partyHat={partyHat} x={-28.65} y={-21.7} width={115.6} height={187} />
      </g>
    </FrameArt>
  );
}

// ---------------------------------------------------------------------------------------------
// Frames: drawn around a round face (photo, initial, or character head). viewBox 0 0 60 60.
// ---------------------------------------------------------------------------------------------
export function FrameArt({ id, children }: { id: string | null; children?: ReactNode }) {
  const ring = (() => {
    switch (id) {
      case "frame-olive":
        return <circle cx="30" cy="30" r="27" fill="none" stroke="#4f6150" strokeWidth="4" />;
      case "frame-heart":
        return (
          <g>
            <circle cx="30" cy="30" r="27" fill="none" stroke="#b05a48" strokeWidth="4" />
            <path d="M30 56.5c-2.4-2-5-3.6-5-6a2.6 2.6 0 0 1 5-1.2 2.6 2.6 0 0 1 5 1.2c0 2.4-2.6 4-5 6z" fill="#b05a48" stroke="#fffdf8" strokeWidth="1" />
          </g>
        );
      case "frame-laurel":
        return (
          <g fill="#9a6417">
            {Array.from({ length: 16 }, (_, i) => {
              const side = i < 8 ? -1 : 1;
              const k = i % 8;
              const a = Math.PI / 2 + side * (0.35 + k * 0.33);
              const x = r2(30 + 27 * Math.cos(a));
              const y = r2(30 + 27 * Math.sin(a));
              return <ellipse key={i} cx={x} cy={y} rx="5" ry="2.3" transform={`rotate(${r2((a * 180) / Math.PI + 90 + side * 25)} ${x} ${y})`} />;
            })}
          </g>
        );
      case "frame-gilded":
        return (
          <g>
            <defs>
              <linearGradient id="gild" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f6d77d" />
                <stop offset="0.55" stopColor="#c4952a" />
                <stop offset="1" stopColor="#8f6408" />
              </linearGradient>
            </defs>
            <circle cx="30" cy="30" r="27" fill="none" stroke="url(#gild)" strokeWidth="5.5" />
            <circle cx="30" cy="30" r="24" fill="none" stroke="#8f6408" strokeWidth="0.6" />
          </g>
        );
      default:
        return null;
    }
  })();
  return (
    <svg viewBox="0 0 60 60" aria-hidden className="h-full w-full overflow-visible">
      {children}
      {ring}
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------
// Banners: the design guide's grounds (contours, shippo, dunes, sunburst), redrawn in this
// app's palette. viewBox 0 0 300 100, sliced to fill any width.
// ---------------------------------------------------------------------------------------------
export function BannerArt({ id, className = "" }: { id: string | null; className?: string }) {
  const body = (() => {
    switch (id) {
      case "banner-contours":
        return (
          <g>
            <rect width="300" height="100" fill="#efe9de" />
            {Array.from({ length: 11 }, (_, i) => (
              <path
                key={i}
                d={`M-10 ${92 - i * 9} C 60 ${70 - i * 9}, 110 ${108 - i * 9}, 170 ${84 - i * 9} S 260 ${60 - i * 9}, 310 ${78 - i * 9}`}
                fill="none"
                stroke="#9a6417"
                strokeWidth={i % 5 === 0 ? 1.4 : 0.7}
                opacity="0.6"
              />
            ))}
          </g>
        );
      case "banner-shippo":
        return (
          <g>
            <rect width="300" height="100" fill="#eef0e4" />
            {Array.from({ length: 14 }, (_, i) =>
              Array.from({ length: 6 }, (_, j) => (
                <circle key={`${i}-${j}`} cx={i * 24} cy={j * 24 + (i % 2) * 12} r="17" fill="none" stroke="#4f6150" strokeWidth="0.9" opacity="0.55" />
              )),
            )}
          </g>
        );
      case "banner-dunes":
        return (
          <g>
            <rect width="300" height="100" fill="#f6e8e2" />
            <circle cx="220" cy="38" r="14" fill="#e3b04b" opacity="0.7" />
            <path d="M0 62 C60 48 110 70 170 56 S260 46 300 58 V100 H0z" fill="#e6c4a8" />
            <path d="M0 76 C70 62 120 84 190 70 S270 64 300 72 V100 H0z" fill="#d39f78" />
            <path d="M0 90 C80 78 150 96 220 84 S280 82 300 86 V100 H0z" fill="#b47a52" />
          </g>
        );
      case "banner-sunburst":
        return (
          <g>
            <rect width="300" height="100" fill="#efe0c2" />
            {Array.from({ length: 28 }, (_, i) => {
              const a = Math.PI + (i * Math.PI) / 27;
              return <line key={i} x1="150" y1="104" x2={r2(150 + 260 * Math.cos(a))} y2={r2(104 + 260 * Math.sin(a))} stroke="#9a6417" strokeWidth="1.1" opacity="0.5" />;
            })}
            <circle cx="150" cy="104" r="26" fill="#b8893f" />
            <circle cx="150" cy="104" r="32" fill="none" stroke="#9a6417" strokeWidth="1" />
          </g>
        );
      default:
        return <rect width="300" height="100" fill="#efe9de" />;
    }
  })();
  return (
    <svg viewBox="0 0 300 100" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      {body}
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------
// The store's picture of each item.
// ---------------------------------------------------------------------------------------------
const THUMB_LOOK: Look = {
  skin: 2, hair: 6, hair_color: 1, face: 0, frame: null, banner: null, hat: null,
  top: "top-tee-stone", shoes: "shoes-white", extra: null,
};

export function ItemArt({ id, size = 64 }: { id: string; size?: number }) {
  if (id.startsWith("frame-")) {
    return (
      <span style={{ width: size, height: size }} className="inline-block">
        <FrameArt id={id}>
          <circle cx="30" cy="30" r="22" fill="#e6dfd3" />
          <circle cx="30" cy="26" r="7" fill="#cfc9bf" />
          <path d="M17 46c3-7 8-10 13-10s10 3 13 10" fill="#cfc9bf" />
        </FrameArt>
      </span>
    );
  }
  if (id.startsWith("banner-")) {
    return <BannerArt id={id} className="block rounded-xl" />;
  }
  if (id === "boost-2x") {
    return (
      <svg viewBox="0 0 60 60" width={size} height={size} aria-hidden>
        <circle cx="30" cy="30" r="22" fill="#efe0c2" />
        <path d="M33 12 L20 33 H29 L26 48 L40 26 H31 Z" fill="#9a6417" />
      </svg>
    );
  }
  if (id.startsWith("hat-")) {
    return (
      <svg viewBox="14 -8 40 36" width={size} height={size} aria-hidden>
        <circle cx="30.5" cy="21" r="11" fill={SKINS[2]} opacity="0.35" />
        <HatArt id={id} />
      </svg>
    );
  }
  if (id.startsWith("top-")) {
    return (
      <svg viewBox="16 30 30 34" width={size} height={size} aria-hidden>
        <Top id={id} />
        <path d="M22 37v14M39 37v14" stroke={TOP_COLORS[id] ?? "#4f6150"} strokeWidth="5" strokeLinecap="round" />
      </svg>
    );
  }
  if (id.startsWith("shoes-")) {
    return (
      <svg viewBox="-6 -6 22 14" width={size} height={size} aria-hidden>
        <Shoe id={id} />
      </svg>
    );
  }
  return <Character look={THUMB_LOOK} className="h-16 w-16" />;
}

// ---------------------------------------------------------------------------------------------
// Track scenes. viewBox 0 0 320 190; the oval's lane center is (160, 95), rx 131, ry 66.
// ---------------------------------------------------------------------------------------------
export const LANE = { cx: 160, cy: 95, rx: 131, ry: 66 };

export function TrackScene({ track }: { track: string }) {
  const oval = (outer: string, inner: string, line: string) => (
    <g>
      <ellipse cx="160" cy="95" rx="145" ry="78" fill={outer} />
      {[138, 124].map((rx, i) => (
        <ellipse key={i} cx="160" cy="95" rx={rx} ry={rx - 66} fill="none" stroke={line} strokeWidth="0.8" opacity="0.55" />
      ))}
      <ellipse cx="160" cy="95" rx="117" ry="52" fill={inner} />
      <ellipse cx="160" cy="95" rx="117" ry="52" fill="none" stroke={line} strokeWidth="1.2" opacity="0.8" />
      <line x1="160" y1="17" x2="160" y2="43" stroke={line} strokeWidth="3" />
    </g>
  );
  switch (track) {
    case "canyon":
      return (
        <g>
          <rect width="320" height="190" fill="#f1dcc4" />
          <path d="M0 60 L30 60 L38 30 L80 30 L88 60 L120 60 L126 44 L150 44 L156 60 L320 60 V0 H0z" fill="#e6c4a8" />
          <path d="M200 60 L212 22 L262 22 L272 60z" fill="#c98a5e" />
          {oval("#b98a5a", "#d9b98a", "#f4efe6")}
          <path d="M150 88c4-10 4-20 0-26M150 78l-6-4M150 72l6-4" stroke="#6f8a70" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      );
    case "beach":
      return (
        <g>
          <rect width="320" height="190" fill="#ead9b5" />
          <rect width="320" height="34" fill="#9fc0bd" />
          <path d="M0 34 q20 -5 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" fill="#f4efe6" opacity="0.8" />
          {oval("#a87c55", "#e6d1a6", "#f4efe6")}
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2;
            return <line key={i} x1={r2(160 + 117 * Math.cos(a))} y1={r2(95 + 52 * Math.sin(a))} x2={r2(160 + 145 * Math.cos(a))} y2={r2(95 + 78 * Math.sin(a))} stroke="#8a6440" strokeWidth="0.8" opacity="0.6" />;
          })}
          <path d="M120 104l14-22 14 22z" fill="#b05a48" />
          <path d="M134 82v26" stroke="#4a4741" strokeWidth="1.2" />
        </g>
      );
    case "city":
      return (
        <g>
          <rect width="320" height="190" fill="#262935" />
          {[[0, 20, 40], [44, 8, 30], [78, 26, 26], [108, 4, 34], [146, 18, 28], [178, 0, 36], [218, 14, 30], [252, 22, 26], [282, 6, 38]].map(([x, y, w], i) => (
            <g key={i}>
              <rect x={x} y={y} width={w} height={60 - y} fill="#343849" />
              {Array.from({ length: Math.floor((52 - y) / 9) }, (_, r) =>
                Array.from({ length: Math.floor(w / 9) }, (_, c) =>
                  (r * 7 + c * 3 + i) % 4 === 0 ? <rect key={`${r}-${c}`} x={x + 3 + c * 9} y={y + 5 + r * 9} width="3.5" height="4" fill="#e3b04b" opacity="0.85" /> : null,
                ),
              )}
            </g>
          ))}
          {oval("#4a4e60", "#30344a", "#c9cbd6")}
        </g>
      );
    case "moon":
      return (
        <g>
          <rect width="320" height="190" fill="#1d1f2c" />
          {Array.from({ length: 40 }, (_, i) => (
            <circle key={i} cx={(i * 73) % 320} cy={(i * 37) % 60} r={i % 5 === 0 ? 1.2 : 0.6} fill="#f4efe6" opacity={0.4 + (i % 3) * 0.2} className={i % 6 === 0 ? "twinkle" : undefined} />
          ))}
          <circle cx="286" cy="26" r="13" fill="#4f7593" />
          <path d="M278 22c4-3 9-2 10 2s-3 6-7 5" fill="#6f8a70" />
          <rect y="54" width="320" height="136" fill="#8d8d96" />
          {[[30, 80, 10], [290, 150, 14], [60, 170, 8], [250, 70, 7]].map(([x, y, r], i) => (
            <ellipse key={i} cx={x} cy={y} rx={r} ry={r * 0.5} fill="#74747e" />
          ))}
          {oval("#b6b6be", "#9a9aa4", "#f4efe6")}
        </g>
      );
    default: // school
      return (
        <g>
          <rect width="320" height="190" fill="#e4e8d6" />
          {oval("#c98a5e", "#8fa77d", "#fffdf8")}
          <path d="M160 72v46M140 95h40" stroke="#fffdf8" strokeWidth="0.8" opacity="0.5" />
        </g>
      );
  }
}

// The coin: ochre on the chart track color (DESIGN.md, the Two Ledgers Rule).
export function Coin({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#b8893f" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="#efe0c2" strokeWidth="1.5" />
      <path d="M12 8.2v7.6" stroke="#efe0c2" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
