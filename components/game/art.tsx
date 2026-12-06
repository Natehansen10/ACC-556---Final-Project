import { useId, type CSSProperties, type ReactNode } from "react";
import type { Look } from "@/lib/store";

// All game art, original SVG drawn for this app (the same approach as the medallions). Pure
// functions with no hooks, so server and client components can both draw them.
// Colors here are illustration-only (DESIGN.md, Game art): nothing else in the UI borrows them.


// Round SVG numbers so server and browser print the same digits (hydration).
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const SKINS = ["#f3d6bd", "#e8b994", "#d39f78", "#b47a52", "#8a5837", "#5c3a25"];
export const HAIR_COLORS = ["#1f1a17", "#4a3526", "#7a4a2a", "#b07a3c", "#d9b46e", "#8f8a84"];
export const HAIR_NAMES = ["Crop", "Ponytail", "Bun", "Curls", "Long", "Buzz", "None", "Swoop"];
export const EYE_NAMES = ["Round", "Happy", "Wide", "Sleepy", "Wink", "Sparkle"];
export const MOUTH_NAMES = ["Smile", "Grin", "Calm", "Oh", "Beam", "Smirk"];
export const BROW_NAMES = ["Soft", "Raised", "Flat", "Bold"];
export const BUILD_NAMES = ["Build A", "Build B"];
export const HEIGHT_NAMES = ["Kid", "Teen", "Adult"];
// Body scale by height. The head keeps its size, so kids read as kids.
const HEIGHT_SCALE = [0.8, 0.9, 1];

// Free basics everyone owns, so nobody has to buy anything to start.
export const FREE_GEAR: { id: string; slot: "top" | "bottoms" | "shoes"; name: string }[] = [
  { id: "top-tee-olive", slot: "top", name: "Olive tee" },
  { id: "top-tee-heart", slot: "top", name: "Red tee" },
  { id: "top-tee-stone", slot: "top", name: "Stone tee" },
  { id: "top-tee-ochre", slot: "top", name: "Ochre tee" },
  { id: "bottoms-charcoal", slot: "bottoms", name: "Charcoal shorts" },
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
  "top-hoodie": "#3f4f5c",
  "top-jersey": "#b05a48",
};
const BOTTOM_COLORS: Record<string, string> = {
  "bottoms-charcoal": "#4a4741",
  "shorts-olive": "#4f6150",
  "shorts-heart": "#b05a48",
  "shorts-slate": "#3f4f5c",
  "shorts-sand": "#c9b28f",
};
const SHOE_COLORS: Record<string, [string, string]> = {
  "shoes-white": ["#f4efe6", "#a8a5a0"],
  "shoes-ink": ["#2a2a2e", "#6b665e"],
  "shoes-flats": ["#b05a48", "#f4efe6"],
  "shoes-trail": ["#4f6150", "#9a6417"],
};

// ---------------------------------------------------------------------------------------------
// The character: a bone rig, side-on, facing right. viewBox -4 -10 68 110.
// Anchors: head center (31, 17) r 15.5, neck (30.5, 33), shoulder (30.5, 39), hip (30, 60),
// knee (30, 78), ankle (30, 93), feet at y 96. Each limb is two bones (<g> with its pivot as
// transform-origin), so CSS bends knees and elbows. Hats, glasses and the old face shapes live in
// head space (HEAD), which maps the original r 11 head at (30.5, 21) onto today's head.
// Proportions follow Kenney's Toon Characters (CC0); run angles adapted from "Free Animated running
// character" by buzzvil and Maxence Mauduit (CC BY 4.0). Credited on Play, Me.
// ---------------------------------------------------------------------------------------------
const HEAD = "translate(31 17) scale(1.409) translate(-30.5 -21)";
const INK = "#1c1b1a";

// Hair: a back layer (behind the head) and a front layer (over the forehead). Hats sit between.
function Hair({ style, color, layer }: { style: number; color: string; layer: "back" | "front" }) {
  const cap = "M15.5 16C15 4 27-2 37-.5 44 1 47.5 7 47 12 41 6 31 6 24 10 21 12 19 15 19 19Z";
  const fringe = "M27 5C33 1 43 2 46.5 10 42 8 37 9 33 11 31 9 29 8 27 9Z";
  if (style === 6) return null; // none
  if (layer === "front") {
    if (style === 3)
      return (
        <g fill={color}>
          <circle cx="41" cy="6" r="4" />
          <circle cx="35" cy="3.5" r="4" />
        </g>
      );
    if (style === 5) return null; // buzz has no fringe
    if (style === 7) return <path d="M24 6C31-1 46 0 48.5 11 44 8.5 38 9 33.5 12.5 31 9 27 8 24 9.5Z" fill={color} />;
    return <path d={fringe} fill={color} />;
  }
  switch (style) {
    case 1: // ponytail
      return (
        <g fill={color}>
          <path d={cap} />
          <path d="M16 12C8 13 6 22 9 30 11 25 13 22 17 20Z" />
          <circle cx="15.5" cy="13.5" r="2.2" fill="#b05a48" />
        </g>
      );
    case 2: // bun
      return (
        <g fill={color}>
          <circle cx="19" cy="4" r="6" />
          <path d={cap} />
        </g>
      );
    case 3: // curls
      return (
        <g fill={color}>
          {[[18, 8, 6], [24, 1.5, 6.5], [32, -1, 6.5], [40, 1, 6], [45, 7, 5], [15.5, 16, 5], [17, 24, 4.5]].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} />
          ))}
        </g>
      );
    case 4: // long
      return <path d="M15.5 16C15 4 27-2 37-.5 44 1 47.5 7 47 12 41 6 31 6 24 10 22 12 21 16 21 22L21 36C17 36 14 33 13.5 29Z" fill={color} />;
    case 5: // buzz
      return <path d={cap} fill={color} opacity="0.85" />;
    default: // crop, swoop
      return <path d={cap} fill={color} />;
  }
}

// Faces: two eyes in 3/4 view (the far one smaller), brows, a blush, freckles, and a mouth.
// Eyes 0 Round, 1 Happy, 2 Wide, 3 Sleepy, 4 Wink, 5 Sparkle. Mouths 0 Smile, 1 Grin, 2 Calm,
// 3 Oh, 4 Beam, 5 Smirk. Brows 0 Soft, 1 Raised, 2 Flat, 3 Bold. `open` is the cheer mouth.
type FaceParts = { eyes: number; mouth: number; brows: number; freckles: boolean };
const EYES: [number, number, number, number, number][] = [
  [34.6, 16.6, 1.45, 2.2, 0.4], // far eye: cx, cy, rx, ry, highlight x
  [40.6, 16.8, 1.7, 2.5, 0.5], // near eye
];
function Eye({ kind, e, near }: { kind: number; e: (typeof EYES)[number]; near: boolean }) {
  const [cx, cy, rx0, ry0, hx] = e;
  if (kind === 1 || (kind === 4 && near)) {
    // Happy (or the winking eye): a closed arc.
    const w = rx0 * 1.3;
    return <path d={`M${r2(cx - w)} ${r2(cy + 0.6)}q${r2(w)} ${r2(-ry0 * 1.2)} ${r2(w * 2)} 0`} stroke={INK} strokeWidth="1.3" fill="none" strokeLinecap="round" />;
  }
  const k = kind === 2 ? 1.18 : 1;
  const rx = r2(rx0 * k);
  const ry = r2(ry0 * k);
  if (kind === 3) {
    // Sleepy: the lower half of the eye under a lid.
    return (
      <g>
        <path d={`M${r2(cx - rx)} ${r2(cy + 0.3)}a${rx} ${r2(ry * 0.7)} 0 0 0 ${r2(rx * 2)} 0z`} fill={INK} />
        <path d={`M${r2(cx - rx - 0.4)} ${r2(cy - 0.2)}q${r2(rx + 0.4)} -.6 ${r2(rx * 2 + 0.8)} 0`} stroke={INK} strokeWidth="0.9" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={INK} />
      <circle cx={r2(cx + hx)} cy={r2(cy - 0.8)} r={r2(rx * (kind === 5 ? 0.46 : 0.36))} fill="#fff" />
      {(kind === 5 || kind === 2) && <circle cx={r2(cx - hx * 0.9)} cy={r2(cy + ry * 0.45)} r={r2(rx * 0.2)} fill="#fff" />}
    </g>
  );
}
const MOUTHS = [
  <path key="m" d="M37.4 24q3.2 2.4 6.2-.2" stroke={INK} strokeWidth="1.3" fill="none" strokeLinecap="round" />,
  <path key="m" d="M37.2 23.4q3.3 4.6 6.8.2z" fill="#6b2a22" />,
  <path key="m" d="M38 24.2h5" stroke={INK} strokeWidth="1.3" strokeLinecap="round" />,
  <ellipse key="m" cx="40.6" cy="24.6" rx="1.5" ry="1.8" fill="#6b2a22" />,
  <g key="m">
    <path d="M36.8 22.9q3.8 6.4 8 0z" fill="#6b2a22" />
    <path d="M37.3 23.3h7q-.3 1-.9 1.4h-5.3q-.5-.5-.8-1.4z" fill="#fffdf8" />
  </g>,
  <path key="m" d="M38 24.8q3 .9 5.4-1.8" stroke={INK} strokeWidth="1.3" fill="none" strokeLinecap="round" />,
];
const BROWS = [
  "M32.8 12.2q2-1 3.6-.2M38.8 12.3q2.3-1.1 4.3 0",
  "M32.6 11.2q2-1.2 3.6-.4M38.6 11.2q2.3-1.3 4.3-.1",
  "M32.8 12h3.6M38.8 11.9h4.3",
  "M32.8 12.2q2-1 3.6-.2M38.8 12.3q2.3-1.1 4.3 0",
];
function Face({ parts, hair, skin, open }: { parts: FaceParts; hair: string; skin: string; open?: boolean }) {
  return (
    <g>
      <g className="rig-eyes" style={{ transformOrigin: "38px 16.6px" }}>
        <Eye kind={parts.eyes} e={EYES[0]} near={false} />
        <Eye kind={parts.eyes} e={EYES[1]} near />
      </g>
      <path d={BROWS[parts.brows] ?? BROWS[0]} stroke={hair} strokeWidth={parts.brows === 3 ? 1.9 : 1.2} fill="none" strokeLinecap="round" />
      <circle cx="36" cy="22" r="2.1" fill="#b05a48" opacity="0.22" />
      {parts.freckles && (
        <g fill={shadeOf(shadeOf(skin))} opacity="0.75">
          {[[34.4, 21.3], [35.9, 22.5], [37.4, 21.1], [42.4, 21.2], [43.9, 20.3], [43.4, 22]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="0.5" />
          ))}
        </g>
      )}
      {open ? MOUTHS[1] : (MOUTHS[parts.mouth] ?? MOUTHS[0])}
    </g>
  );
}

// A close-up of one face part, for the builder's swatches.
export function FaceThumb({ look, part, value }: { look: Look; part: "eyes" | "mouth" | "brows" | "freckles"; value: number }) {
  const skin = SKINS[look.skin] ?? SKINS[2];
  const parts: FaceParts = { eyes: look.eyes, mouth: look.mouth, brows: look.brows, freckles: look.freckles };
  if (part === "freckles") parts.freckles = value === 1;
  else parts[part] = value;
  return (
    <svg viewBox="19 8.5 24 19.5" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <circle cx="31" cy="17" r="15.5" fill={skin} />
      <FrontFace parts={parts} hair={HAIR_COLORS[look.hair_color] ?? HAIR_COLORS[1]} skin={skin} />
    </svg>
  );
}

// Hats are drawn in head space: the original r 11 head at (30.5, 21). Character maps them on.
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
    case "hat-beanie":
      return (
        <g>
          <path d="M18.8 18C18.5 10 23.6 5.6 30.5 5.6S42.5 10 42.2 18z" fill="#b05a48" />
          <path d="M24.5 8v8.5M30.5 6v10.5M36.5 8v8.5" stroke="#8f4638" strokeWidth="0.9" strokeLinecap="round" />
          <rect x="18" y="15.6" width="25" height="4" rx="1.8" fill="#8f4638" />
          <circle cx="30.5" cy="4.6" r="2.7" fill="#f4efe6" />
        </g>
      );
    case "hat-visor":
      return (
        <g>
          <rect x="18.5" y="14.6" width="24" height="4" rx="1.8" fill="#f4efe6" />
          <path d="M40.5 14.9h6.8q2.2 0 2.2 1.9t-2.2 1.9h-6.8z" fill="#4f6150" />
          <path d="M18.5 16.6h22" stroke="#d9d2c5" strokeWidth="0.6" />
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

// Build A is straight; Build B narrows at the waist and flares at the hip. Same shoulders and hips.
const TORSOS = [
  "M23 38.5Q23 35 27 35H35Q39 35 39 38.5V61.5H23Z",
  "M23.4 38.5Q23.4 35 27.2 35H34.8Q38.6 35 38.6 38.5Q37.2 44.5 36.7 49Q38.6 55 39.6 61.5H22.4Q23.4 55 25.3 49Q24.8 44.5 23.4 38.5Z",
];
const TORSO = TORSOS[0];

function Top({ id, build = 0 }: { id: string; build?: number }) {
  const c = TOP_COLORS[id] ?? TOP_COLORS["top-tee-olive"];
  const torso = TORSOS[build] ?? TORSO;
  return (
    <g>
      <path d={torso} fill={c} />
      {id === "top-singlet" && (
        <g>
          <path d={torso} fill="none" stroke="#d9d2c5" strokeWidth="0.8" />
          <rect x="26" y="42" width="10" height="8" rx="1" fill="#fffdf8" stroke="#b05a48" strokeWidth="0.8" />
          <text x="31" y="48.3" fontSize="5.2" textAnchor="middle" fontWeight="700" fill="#b05a48" fontFamily="Inter, sans-serif">26</text>
        </g>
      )}
      {id === "top-hoodie" && (
        <g>
          <path d="M25.5 49.5h11v5.5q0 1.5-1.5 1.5h-8q-1.5 0-1.5-1.5z" fill={shadeOf(c)} />
          <path d="M33.6 36v5.2M35.6 36v4.4" stroke="#f4efe6" strokeWidth="0.7" strokeLinecap="round" />
          <path d={torso} fill="none" stroke={shadeOf(c)} strokeWidth="0.6" />
        </g>
      )}
      {id === "top-jersey" && (
        <g>
          <path d="M30 35l3 4 3-4" fill="none" stroke="#f4efe6" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M23.2 58.6h15.6" stroke="#f4efe6" strokeWidth="1.3" />
          <text x="32" y="53" fontSize="9" textAnchor="middle" fontWeight="800" fill="#f4efe6" fontFamily="Inter, sans-serif">1</text>
        </g>
      )}
      {id === "top-sweater" && (
        <g stroke="#f4efe6" strokeWidth="1.3" strokeDasharray="2 2">
          <path d="M23 44h16M23 52h16" />
        </g>
      )}
    </g>
  );
}

// The hoodie's hood, bunched at the back of the neck (drawn before the head).
function Hood({ id }: { id: string }) {
  if (id !== "top-hoodie") return null;
  const c = TOP_COLORS[id];
  return <path d="M28.5 33.5Q20 31 17.6 36.5 16.6 39.5 23 40.5 27 40.6 29.5 38.5Z" fill={shadeOf(c)} />;
}

// The cape: clipped at the shoulders, falls behind the body. Ripples on the run.
function Cape() {
  return (
    <g className="rig-cape" style={{ transformOrigin: "28px 36px" }}>
      <path d="M29 35.2Q22.5 36 19.6 44 16.6 53 15.2 64.5 19 63 21.5 64.8 24.5 63 27.2 64.6 28.6 52 29 35.2Z" fill="#b05a48" />
      <path d="M29 35.2Q24 37.5 22.2 45 20.6 53 21.5 64.8" fill="none" stroke="#8f4638" strokeWidth="0.8" />
      <circle cx="29.6" cy="36.6" r="1.4" fill="#b8893f" />
    </g>
  );
}

// Headphones, in head space: a band over the crown and a cup over the ear.
function Headphones() {
  return (
    <g>
      <path d="M24.8 21C23.4 13 26.6 8.6 31.5 8.6 34.4 8.6 36.4 9.6 37.6 11" fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
      <rect x="22.6" y="19.4" width="5.6" height="7.4" rx="2.4" fill={INK} />
      <rect x="23.8" y="20.6" width="3.2" height="5" rx="1.4" fill="#b8893f" />
    </g>
  );
}

// A sleeve rides on the upper arm. The singlet has none.
function Sleeve({ id, back }: { id: string; back: boolean }) {
  if (id === "top-singlet") return null;
  const c = TOP_COLORS[id] ?? TOP_COLORS["top-tee-olive"];
  return <path d="M30.5 38.5V44.5" stroke={back ? shadeOf(c) : c} strokeWidth="7.2" strokeLinecap="round" />;
}

// Drawn at the ankle (0, 0); the sole sits at y 3, so feet land on y 96.
function Shoe({ id, back = false }: { id: string; back?: boolean }) {
  const [c, sole] = SHOE_COLORS[id] ?? SHOE_COLORS["shoes-white"];
  return (
    <g>
      <path d="M-4.5-1.5h8.5q4.5 0 5.5 3.2.2 1.3-1.3 1.3H-5q-1 0-1-1.3z" fill={back ? shadeOf(c) : c} />
      <path d="M-5.7 2.2h14.6" stroke={sole} strokeWidth="1" />
      {id === "shoes-flats" && <path d="M-1 1l5-1.4" stroke="#f4efe6" strokeWidth="1" />}
      {id === "shoes-trail" && (
        <g>
          <path d="M-4.8 3.2h1.6M-1.4 3.2h1.6M2 3.2h1.6M5.4 3.2h1.6" stroke={sole} strokeWidth="1.1" />
          <path d="M-1.5-1.2l1.5 1.2 1.5-1.2" fill="none" stroke="#f4efe6" strokeWidth="0.7" />
        </g>
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------
// The front view: the same character turned to face you, for the Me editor and portraits.
// Same viewBox, head (31, 17) r 15.5, neck, torso, hips and feet as the side rig, so heights,
// hats and poses line up. Shoulders (23.5, 39) and (38.5, 39), hips at x 27 and 35. Arms keep the
// rig classes, so cheer and victory lift both arms out to the sides. The track stays side-on.
// ---------------------------------------------------------------------------------------------
const FRONT_EYES: [number, number, number, number, number][] = [
  [25.4, 17, 1.7, 2.5, 0.5], // left on screen
  [36.6, 17, 1.7, 2.5, 0.5], // right on screen (the one that winks)
];
const FRONT_BROWS = [
  "M23.2 12.6q2.2-1.1 4.3 0M34.5 12.6q2.2-1.1 4.3 0",
  "M23.2 11.5q2.2-1.3 4.3-.1M34.5 11.4q2.2-1.2 4.3.1",
  "M23.2 12.3h4.3M34.5 12.3h4.3",
  "M23.2 12.6q2.2-1.1 4.3 0M34.5 12.6q2.2-1.1 4.3 0",
];
function FrontFace({ parts, hair, skin, open }: { parts: FaceParts; hair: string; skin: string; open?: boolean }) {
  return (
    <g>
      <g className="rig-eyes" style={{ transformOrigin: "31px 17px" }}>
        <Eye kind={parts.eyes} e={FRONT_EYES[0]} near={false} />
        <Eye kind={parts.eyes} e={FRONT_EYES[1]} near />
      </g>
      <path d={FRONT_BROWS[parts.brows] ?? FRONT_BROWS[0]} stroke={hair} strokeWidth={parts.brows === 3 ? 1.9 : 1.2} fill="none" strokeLinecap="round" />
      <circle cx="22.4" cy="22" r="2.2" fill="#b05a48" opacity="0.22" />
      <circle cx="39.6" cy="22" r="2.2" fill="#b05a48" opacity="0.22" />
      {parts.freckles && (
        <g fill={shadeOf(shadeOf(skin))} opacity="0.75">
          {[[21, 21], [22.6, 22.3], [24.2, 21], [37.8, 21], [39.4, 22.3], [41, 21]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="0.5" />
          ))}
        </g>
      )}
      {/* The side mouths, slid to the middle of the face. */}
      <g transform="translate(-9.6 0)">{open ? MOUTHS[1] : (MOUTHS[parts.mouth] ?? MOUTHS[0])}</g>
    </g>
  );
}

// Hair from the front: a back layer (behind the head: long hair, bun, ponytail, curls) and a
// front layer (the cap over the crown and the fringe).
function FrontHair({ style, color, layer }: { style: number; color: string; layer: "back" | "front" }) {
  if (style === 6) return null; // none
  const cap = "M15.6 17.5C15 6 22 1.2 31 1.2S47 6 46.4 17.5C45 12.5 42 9.6 37 9.8 33.5 8.4 27 8.6 22.5 10.8 19 12.4 16.6 14.6 15.6 17.5Z";
  if (layer === "back") {
    switch (style) {
      case 1: // ponytail, peeking out on one side
        return (
          <g fill={color}>
            <path d="M44 9C52 9 55 18 52 28 50.5 23 48.5 20 45 18.5Z" />
            <circle cx="46" cy="9.6" r="2.2" fill="#b05a48" />
          </g>
        );
      case 2: // bun on top
        return <circle cx="31" cy="-1.5" r="6.2" fill={color} />;
      case 3: // curls round the edge
        return (
          <g fill={color}>
            {[[16, 12, 5.5], [14.5, 20, 4.6], [46, 12, 5.5], [47.5, 20, 4.6]].map(([x, y, r], i) => (
              <circle key={i} cx={x} cy={y} r={r} />
            ))}
          </g>
        );
      case 4: // long, down to the shoulders
        return <path d="M15 17C14 4 22-.5 31-.5S48 4 47 17V35Q43 37.5 40 35V20H22V35Q19 37.5 15 35Z" fill={color} />;
      default:
        return null;
    }
  }
  switch (style) {
    case 3: // curls
      return (
        <g fill={color}>
          {[[19, 7, 5.5], [25, 3, 6], [31, 1.8, 6.2], [37, 3, 6], [43, 7, 5.5]].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} />
          ))}
        </g>
      );
    case 4: // long: parted in the middle
      return <path d="M15.6 18C15 6 22 1.2 31 1.2S47 6 46.4 18C44 11 38 8.6 31.6 9.6 31 8.6 30.4 8.6 30.4 9.6 24 8.6 18 11 15.6 18Z" fill={color} />;
    case 5: // buzz
      return <path d="M15.8 14C16.5 5.5 23 1.6 31 1.6S45.5 5.5 46.2 14C42 9.5 37 8.4 31 8.4S20 9.5 15.8 14Z" fill={color} opacity="0.85" />;
    case 7: // swoop: a big sweep across the forehead
      return <path d="M15.6 18C15 6 22 1 31 1S47.5 6 46.6 17.5C44 11 39 10 34 12.5 29 14.5 22 13.6 18.5 12.6 17 14.6 16.1 16 15.6 18Z" fill={color} />;
    default: // crop, ponytail, bun
      return <path d={cap} fill={color} />;
  }
}

// Hats that look different from the front: the cap and visor bills face you.
function FrontHat({ id }: { id: string | null }) {
  if (id === "hat-cap")
    return (
      <g>
        <path d="M19 19c0-7 5-11 11.5-11S42 12 42 19z" fill="#222428" />
        <path d="M17.4 17.6h26.2q1 0 .8 1-1.6 1.8-13.9 1.8T16.6 18.6q-.2-1 .8-1z" fill="#34363b" />
        <circle cx="30.5" cy="8.8" r="1.1" fill="#4a4741" />
      </g>
    );
  if (id === "hat-visor")
    return (
      <g>
        <rect x="18.5" y="14.6" width="24" height="4" rx="1.8" fill="#f4efe6" />
        <path d="M17.6 17.2h25.8q1 0 .7.9-1.6 1.5-13.6 1.5T16.9 18.1q-.3-.9.7-.9z" fill="#4f6150" />
      </g>
    );
  return <HatArt id={id} />;
}

function FrontCharacterBody({ look, skin, hair, pose, partyHat, shades }: {
  look: Look; skin: string; hair: string; pose: string; partyHat: boolean; shades: boolean;
}) {
  const dskin = shadeOf(skin);
  const shorts = BOTTOM_COLORS[look.bottoms] ?? BOTTOM_COLORS["bottoms-charcoal"];
  const topC = TOP_COLORS[look.top] ?? TOP_COLORS["top-tee-olive"];
  const k = HEIGHT_SCALE[look.height] ?? 1;
  const body = k === 1 ? undefined : `translate(31 96) scale(${k}) translate(-31 -96)`;
  const head = k === 1 ? undefined : `translate(0 ${r2(67 * (1 - k))})`;
  const parts: FaceParts = { eyes: look.eyes, mouth: look.mouth, brows: look.brows, freckles: look.freckles };
  const [shoeC, sole] = SHOE_COLORS[look.shoes] ?? SHOE_COLORS["shoes-white"];
  const leg = (x: number, a: boolean) => (
    <g className={a ? "rig-leg-a" : "rig-leg-b"}>
      <g className="rig-th" style={{ transformOrigin: `${x}px 60px` }}>
        <path d={`M${x} 60V78`} stroke={skin} strokeWidth="6.2" strokeLinecap="round" />
        <g className="rig-sh" style={{ transformOrigin: `${x}px 78px` }}>
          <path d={`M${x} 78V92.5`} stroke={skin} strokeWidth="5.4" strokeLinecap="round" />
          <g transform={`translate(${x} 93)${a ? "" : " scale(-1 1)"}`}>
            <path d="M-3.6-.6q0-1.8 2-1.8h3.4q2 0 2.4 1.6l.6 2.2q.3 1.4-1.1 1.4h-6.3q-1 0-1-1.3z" fill={shoeC} />
            <path d="M-3.8 2.5h7.7" stroke={sole} strokeWidth="1" strokeLinecap="round" />
            {look.shoes === "shoes-trail" && <path d="M-1.5-1.6l1.5 1.1 1.5-1.1" fill="none" stroke="#f4efe6" strokeWidth="0.7" />}
            {look.shoes === "shoes-flats" && <path d="M-2 .4h4" stroke="#f4efe6" strokeWidth="1" />}
          </g>
        </g>
      </g>
    </g>
  );
  const arm = (x: number, a: boolean) => (
    <g className={a ? "rig-arm-a" : "rig-arm-b"}>
      <g className="rig-ua" style={{ transformOrigin: `${x}px 39px` }}>
        <path d={`M${x} 39V50`} stroke={skin} strokeWidth="5" strokeLinecap="round" />
        {look.top !== "top-singlet" && <path d={`M${x} 38.5V44.5`} stroke={topC} strokeWidth="7.2" strokeLinecap="round" />}
        <g className="rig-fa" style={{ transformOrigin: `${x}px 50px` }}>
          <path d={`M${x} 50V57.5`} stroke={skin} strokeWidth="4.6" strokeLinecap="round" />
          <circle cx={x} cy="59" r="2.7" fill={skin} />
        </g>
      </g>
    </g>
  );
  return (
    <g className="rig-bob">
      <g transform={body}>
        {look.extra === "extra-cape" && (
          <g className="rig-cape" style={{ transformOrigin: "31px 36px" }}>
            <path d="M23 36.5Q19.5 49 19 63.5 22 62.5 24 63.6H38Q40 62.5 43 63.5 42.5 49 39 36.5Z" fill="#b05a48" />
            <path d="M23 36.5Q19.5 49 19 63.5M39 36.5Q42.5 49 43 63.5" fill="none" stroke="#8f4638" strokeWidth="0.8" />
          </g>
        )}
        {look.top === "top-hoodie" && <path d="M22 37Q31 31 40 37 40.5 40 37 40H25Q21.5 40 22 37Z" fill={shadeOf(topC)} />}
        {leg(27, false)}
        {leg(35, true)}
        <rect x={look.build === 1 ? 22 : 22.5} y="56" width={look.build === 1 ? 18 : 17} height="8.5" rx="3.5" fill={shorts} />
        <path d="M23.6 64.2h6.4M32 64.2h6.4" stroke={shorts} strokeWidth="4" strokeLinecap="round" />
        <path d="M31 59.5V64.5" stroke={shadeOf(shorts)} strokeWidth="0.7" />
        <rect x="28" y="29" width="6" height="9" rx="2" fill={dskin} />
        <Top id={look.top} build={look.build} />
        {arm(23.5, false)}
        {arm(38.5, true)}
        {look.extra === "extra-cape" && (
          <g fill="#b8893f">
            <circle cx="25.6" cy="36.8" r="1.3" />
            <circle cx="36.4" cy="36.8" r="1.3" />
          </g>
        )}
      </g>
      <g transform={head}>
        <FrontHair style={look.hair} color={hair} layer="back" />
        <circle cx="15.6" cy="19" r="2.6" fill={dskin} />
        <circle cx="46.4" cy="19" r="2.6" fill={dskin} />
        <circle cx="31" cy="17" r="15.5" fill={skin} />
        <path d="M19 11a14 14 0 0 1 10-8.5 13 13 0 0 0-8 10z" fill="#fff" opacity="0.18" />
        <FrontFace parts={parts} hair={hair} skin={skin} open={pose === "cheer" || pose === "victory"} />
        <FrontHair style={look.hair} color={hair} layer="front" />
        {look.extra === "extra-headphones" && (
          <g>
            <path d="M15.4 18C14.6 7 22 1 31 1S47.4 7 46.6 18" fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" />
            {[13.2, 44.6].map((cx) => (
              <g key={cx}>
                <rect x={cx} y="14.6" width="4.2" height="9" rx="2" fill={INK} />
                <rect x={cx + 0.9} y="16" width="2.4" height="6.2" rx="1.1" fill="#b8893f" />
              </g>
            ))}
          </g>
        )}
        {(shades || look.extra === "extra-shades") && (
          <g fill={INK}>
            <path d="M20.6 15h9l-.5 3c-.3 1.4-1.6 2.3-3 2.3h-1.6c-1.5 0-2.8-1-3.2-2.4z" />
            <path d="M32.4 15h9l-.7 2.9c-.4 1.4-1.7 2.4-3.2 2.4h-1.6c-1.4 0-2.7-.9-3-2.3z" />
            <path d="M29.4 15.6h3.2M16.4 15.4h4.4M41.2 15.4h4.4" stroke={INK} strokeWidth="1" />
          </g>
        )}
        <g transform={HEAD}>
          <FrontHat id={partyHat ? "hat-party" : look.hat} />
        </g>
      </g>
    </g>
  );
}

// A stable number from a string, for per-runner timing offsets (never Math.random: hydration).
function seedMs(seed: string | undefined, span: number) {
  if (!seed) return 0;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 100003;
  return h % span;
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
  seed,
  view = "side",
}: {
  /** front: facing you (the Me editor and portraits). side: facing right (the track). */
  view?: "side" | "front";
  x?: number;
  y?: number;
  look: Look;
  /** cheer: a short fist-pump hop when coins land. victory: held arms-up pose when the day is done. */
  pose?: "stand" | "run" | "cheer" | "victory";
  partyHat?: boolean;
  shades?: boolean;
  className?: string;
  width?: number;
  height?: number;
  /** Offsets the stride and blink so family runners don't move in lockstep. */
  seed?: string;
}) {
  const skin = SKINS[look.skin] ?? SKINS[2];
  const dskin = shadeOf(skin);
  const hair = HAIR_COLORS[look.hair_color] ?? HAIR_COLORS[1];
  const shorts = BOTTOM_COLORS[look.bottoms] ?? BOTTOM_COLORS["bottoms-charcoal"];
  const leg = (back: boolean) => (
    <g className={back ? "rig-leg-b" : "rig-leg-a"}>
      <g className="rig-th" style={{ transformOrigin: "30px 60px" }}>
        <path d="M30 60V78" stroke={back ? dskin : skin} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M30 58.5V68" stroke={back ? shadeOf(shorts) : shorts} strokeWidth="9.5" strokeLinecap="round" />
        <g className="rig-sh" style={{ transformOrigin: "30px 78px" }}>
          <path d="M30 78V92.5" stroke={back ? dskin : skin} strokeWidth="5.6" strokeLinecap="round" />
          <g transform="translate(30 93)">
            <Shoe id={look.shoes} back={back} />
          </g>
        </g>
      </g>
    </g>
  );
  const arm = (back: boolean) => (
    <g className={back ? "rig-arm-b" : "rig-arm-a"}>
      <g className="rig-ua" style={{ transformOrigin: "30.5px 39px" }}>
        <path d="M30.5 39V50" stroke={back ? dskin : skin} strokeWidth="5" strokeLinecap="round" />
        <Sleeve id={look.top} back={back} />
        <g className="rig-fa" style={{ transformOrigin: "30.5px 50px" }}>
          <path d="M30.5 50V57.5" stroke={back ? dskin : skin} strokeWidth="4.6" strokeLinecap="round" />
          <circle cx="30.5" cy="59" r="2.7" fill={back ? dskin : skin} />
        </g>
      </g>
    </g>
  );
  const d = seedMs(seed, 1000);
  // Height scales the body around the feet; the head rides on the neck at full size.
  const k = HEIGHT_SCALE[look.height] ?? 1;
  const body = k === 1 ? undefined : `translate(31 96) scale(${k}) translate(-31 -96)`;
  const head = k === 1 ? undefined : `translate(0 ${r2(67 * (1 - k))})`;
  const parts: FaceParts = { eyes: look.eyes, mouth: look.mouth, brows: look.brows, freckles: look.freckles };
  return (
    <svg
      viewBox="-4 -10 68 110"
      className={`rig rig-${pose} rig-${view} ${className}`}
      style={{ "--d": `-${d}ms`, "--blink-d": `-${seedMs(seed, 4200)}ms`, "--lift": [100, 108, 116][look.height] ?? 116 /* cheer arm lift by height, degrees */ } as CSSProperties}
      x={x}
      y={y}
      width={width}
      height={height}
      overflow="visible"
      aria-hidden
    >
      {view === "front" ? (
        <FrontCharacterBody look={look} skin={skin} hair={hair} pose={pose} partyHat={partyHat} shades={shades} />
      ) : (
      <g className="rig-bob">
        <g transform={body}>
          {look.extra === "extra-cape" && <Cape />}
          {arm(true)}
          {leg(true)}
          <rect x={look.build === 1 ? 22 : 22.5} y="56" width={look.build === 1 ? 18 : 17} height="8.5" rx="3.5" fill={shorts} />
          {leg(false)}
          <rect x="27.8" y="29" width="6" height="9" rx="2" fill={dskin} />
          <Top id={look.top} build={look.build} />
          <Hood id={look.top} />
        </g>
        <g transform={head}>
          <Hair style={look.hair} color={hair} layer="back" />
          <circle cx="31" cy="17" r="15.5" fill={skin} />
          <path d="M19 11a14 14 0 0 1 10-8.5 13 13 0 0 0-8 10z" fill="#fff" opacity="0.18" />
          <circle cx="24.5" cy="19.5" r="2.8" fill={dskin} />
          <Face parts={parts} hair={hair} skin={skin} open={pose === "cheer" || pose === "victory"} />
          <Hair style={look.hair} color={hair} layer="front" />
          <g transform={HEAD}>
            <HatArt id={partyHat ? "hat-party" : look.hat} />
            {look.extra === "extra-headphones" && <Headphones />}
            {(shades || look.extra === "extra-shades") && (
              <g>
                <path d="M31 20.2h9.5l-.6 3.2c-.3 1.4-1.7 2.2-3.2 2.2h-1.8c-1.6 0-3-1-3.4-2.5z" fill={INK} />
                <path d="M24 19.5h8" stroke={INK} strokeWidth="1.2" />
              </g>
            )}
          </g>
        </g>
        <g transform={body}>{arm(false)}</g>
      </g>
      )}
      {pose === "victory" && (
        <g fill="#b8893f">
          {[[6, 4, 1], [56, -2, 1.2], [60, 22, 0.8]].map(([sx, sy, sc], i) => (
            <g key={i} transform={`translate(${sx} ${sy}) scale(${sc})`}>
              <path className="rig-spark" d="M0-4Q.6-.6 4 0 .6.6 0 4-.6.6-4 0-.6-.6 0-4Z" />
            </g>
          ))}
        </g>
      )}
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
        <Character look={{ ...look, height: 2 }} view="front" partyHat={partyHat} x={-12} y={-5.4} width={81.6} height={132} />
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
  skin: 2, hair: 6, hair_color: 1, eyes: 0, mouth: 0, brows: 0, freckles: false, build: 0, height: 2, name: null, frame: null, banner: null, hat: null,
  top: "top-tee-stone", bottoms: "bottoms-charcoal", shoes: "shoes-white", extra: null,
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
        <path d="M22.5 38v9M39.5 38v9" stroke={TOP_COLORS[id] ?? "#4f6150"} strokeWidth="5" strokeLinecap="round" />
        <Top id={id} />
        <Hood id={id} />
      </svg>
    );
  }
  if (id.startsWith("shorts-") || id.startsWith("bottoms-")) {
    const c = BOTTOM_COLORS[id] ?? "#4a4741";
    return (
      <svg viewBox="16 50 30 22" width={size} height={size} aria-hidden>
        <path d="M22 54.5q0-1.5 1.5-1.5h15q1.5 0 1.5 1.5l1.3 11.5h-8l-2.3-6.5-2.3 6.5h-8z" fill={c} />
        <path d="M22 56h18" stroke={shadeOf(c)} strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === "extra-headphones") {
    return (
      <svg viewBox="17 3 22 26" width={size} height={size} aria-hidden>
        <circle cx="30.5" cy="21" r="11" fill={SKINS[2]} opacity="0.35" />
        <Headphones />
      </svg>
    );
  }
  if (id === "extra-cape") {
    return (
      <svg viewBox="10 32 24 36" width={size} height={size} aria-hidden>
        <Cape />
      </svg>
    );
  }
  if (id.startsWith("shoes-")) {
    return (
      <svg viewBox="-8 -6 20 12" width={size} height={size} aria-hidden>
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
