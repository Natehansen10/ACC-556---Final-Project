// Medallions: what each earned milestone looks like (sql/24). Pure functions, no database, so the
// server (trophy case) and the browser (celebration) draw the same thing.
//
// Every medallion is original artwork drawn here as SVG. Each sport has its own outline and color:
//   run    a coin with a milled edge      walk    a hexagon        hike   a pentagon
//   ride   a cog                          swim    a wavy disc      str    an octagon (reps)
//   streak a sunburst                     pace    a stopwatch disc
//   total  a rosette (lifetime miles)     race    a rosette        goal   a rosette (old personal goals)
// Ladders (lifetime totals, streaks, pace) get a bronze, silver, or gold rim instead of the sport's
// own color.
//
// The text on a medallion must never cross its inner ring. layoutFace() measures every line with
// Inter's real letter widths and shrinks the number until the glyph, the number, and the small word
// all sit inside the largest circle that fits in the ring, with room to spare. A face that can't
// fit at a readable size returns null, and medallionFace() falls back to shorter words.

export type Kind = "run" | "walk" | "hike" | "ride" | "swim" | "str" | "streak" | "pace" | "total" | "race" | "goal";
export type Metal = "bronze" | "silver" | "gold";
export type Face = { kind: Kind; metal: Metal | null; big: string; unit: string };

export const SPORT_COLORS: Record<Kind, [string, string]> = {
  run: ["#c0614d", "#8a3f30"],
  walk: ["#6f8a70", "#435544"],
  hike: ["#8a6a3c", "#553f1e"],
  ride: ["#4f7593", "#2d4a62"],
  swim: ["#3a8f92", "#1f5e61"],
  str: ["#7a5a8c", "#4c3560"],
  streak: ["#d08a2c", "#94580f"],
  pace: ["#b8502f", "#7c2f17"],
  total: ["#5a5650", "#2e2c29"],
  race: ["#3f4a6b", "#232a40"],
  goal: ["#9a6417", "#6b4510"],
};

// [dark edge, highlight, middle] for the rim gradient.
export const METALS: Record<Metal, [string, string, string]> = {
  bronze: ["#7a4a24", "#d79a64", "#a2683b"],
  silver: ["#7d8792", "#eef1f4", "#a9b2bc"],
  gold: ["#8f6408", "#f6d77d", "#c4952a"],
};

// ---------------------------------------------------------------
// Outlines
// ---------------------------------------------------------------
const R = 56; // outer radius in a 120 x 120 box
type Pt = [number, number];

function poly(n: number, r: number, rot: number, cx = 60, cy = 60): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

function roundPoly(pts: Pt[], rad: number): string {
  const n = pts.length;
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p = pts[i];
    const p1 = pts[(i + 1) % n];
    const v0 = [p0[0] - p[0], p0[1] - p[1]];
    const v1 = [p1[0] - p[0], p1[1] - p[1]];
    const l0 = Math.hypot(v0[0], v0[1]);
    const l1 = Math.hypot(v1[0], v1[1]);
    const a = [p[0] + (v0[0] / l0) * rad, p[1] + (v0[1] / l0) * rad];
    const b = [p[0] + (v1[0] / l1) * rad, p[1] + (v1[1] / l1) * rad];
    d += `${i ? "L" : "M"}${a[0].toFixed(2)} ${a[1].toFixed(2)}Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`;
  }
  return d + "Z";
}

function radial(fn: (a: number) => number, steps: number): string {
  let d = "";
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI - Math.PI / 2;
    const r = fn(a);
    d += `${i ? "L" : "M"}${(60 + r * Math.cos(a)).toFixed(2)} ${(60 + r * Math.sin(a)).toFixed(2)}`;
  }
  return d + "Z";
}

type ShapeKind = "run" | "walk" | "hike" | "ride" | "swim" | "str" | "streak" | "pace" | "total";
const SHAPE_OF: Record<Kind, ShapeKind> = {
  run: "run", walk: "walk", hike: "hike", ride: "ride", swim: "swim", str: "str",
  streak: "streak", pace: "pace", total: "total", race: "total", goal: "total",
};

function outline(kind: ShapeKind, s: number): string {
  const r = R * s;
  switch (kind) {
    case "run":
      return radial((a) => r * (1 - 0.025 * (Math.cos(a * 20) > 0 ? 1 : 0)), 400);
    case "walk":
      return roundPoly(poly(6, r, -Math.PI / 2), 12 * s);
    case "hike":
      return roundPoly(poly(5, r * 1.04, -Math.PI / 2, 60, 62), 12 * s);
    case "ride":
      return radial((a) => r * (0.95 + 0.05 * Math.max(-1, Math.min(1, 3 * Math.sin(a * 12)))), 480);
    case "swim":
      return radial((a) => r * (0.95 + 0.05 * Math.sin(a * 9)), 360);
    case "str":
      return roundPoly(poly(8, r, -Math.PI / 2 + Math.PI / 8), 8 * s);
    case "streak":
      return radial((a) => r * (0.88 + 0.12 * Math.pow(Math.abs(Math.cos(a * 6)), 3)), 480);
    case "pace":
      return radial(() => r * 0.96, 120);
    case "total":
      return radial((a) => r * (0.93 + 0.07 * Math.cos(a * 16)), 480);
  }
}

// The three outlines of one medallion: the rim, the face, and the thin inner ring. Made once.
const OUTLINES = new Map<ShapeKind, { rim: string; face: string; ring: string }>();
export function outlines(kind: Kind) {
  const k = SHAPE_OF[kind];
  let o = OUTLINES.get(k);
  if (!o) {
    o = { rim: outline(k, 1), face: outline(k, 0.8), ring: outline(k, 0.72) };
    OUTLINES.set(k, o);
  }
  return o;
}

// How far the inner ring reaches at its narrowest, as a share of its radius, and where its
// center sits. The safe circle for text is that, minus a margin.
const INSCRIBED: Record<ShapeKind, number> = {
  run: 0.975, walk: 0.866, hike: 0.84, ride: 0.9, swim: 0.9, str: 0.924, streak: 0.88, pace: 0.96, total: 0.86,
};
const CENTER_Y: Partial<Record<ShapeKind, number>> = { hike: 62 };
const RING = 0.72;
const MARGIN = 3.5;

// Small line icons, drawn in a 24 x 24 box.
export const GLYPHS: Record<Kind, string> = {
  run: "M3 15c3 0 4-1 6-4l1.5 2.5c1 1.5 2.5 2 4.5 2h4c1 0 2 .8 2 2v.5H3z M8 12.5l2-1M10 14l2-1",
  walk: "M8 5a2.6 4 0 1 0 0.01 0z M16 9a2.6 4 0 1 0 0.01 0z M7 15.5v1M15 19.5v1",
  hike: "M2 19l7-11 4 6 2.5-3.5L22 19z M7.4 10.5l1.6 1.2 1.4-1",
  ride: "M2 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M14 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M6 15l4-7h6l2 7M10 8l3 7h-7M15 6h2",
  swim: "M2 9c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 14c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 19c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0",
  str: "M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12",
  streak: "M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-3 2-4 2-6 1.5 1 2 2.5 2 4 1.5-2 2-5 2-9z",
  pace: "M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0 M12 13.5l3.5-3.5M10 3h4M12 3v3",
  total: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z",
  race: "M5 21V4M5 4h12l-2.5 4L17 12H5",
  goal: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z",
};

// ---------------------------------------------------------------
// Fitting the text
// ---------------------------------------------------------------
// Inter's advance widths, in em, measured in a browser at weights 800 (the number) and 700 (the
// small word). The app serves Inter itself (next/font), so these match what people see.
const W800: Record<string, number> = {
  "0": 0.69, "1": 0.44, "2": 0.64, "3": 0.66, "4": 0.69, "5": 0.65, "6": 0.66, "7": 0.59, "8": 0.66, "9": 0.66,
  ",": 0.35, ":": 0.35, ".": 0.35, "+": 0.69, K: 0.74, M: 0.94, A: 0.77, B: 0.66, C: 0.74, D: 0.72, E: 0.61,
  F: 0.59, G: 0.75, H: 0.75, I: 0.29, J: 0.59, L: 0.57, N: 0.77, O: 0.77, P: 0.65, Q: 0.78, R: 0.66, S: 0.66,
  T: 0.68, U: 0.73, V: 0.77, W: 1.06, X: 0.76, Y: 0.75, Z: 0.68, " ": 0.22,
};
const W700: Record<string, number> = {
  "0": 0.67, "1": 0.43, "2": 0.63, "3": 0.65, "4": 0.68, "5": 0.64, "6": 0.65, "7": 0.58, "8": 0.65, "9": 0.65,
  ",": 0.33, ":": 0.33, ".": 0.33, "+": 0.68, K: 0.72, M: 0.93, A: 0.75, B: 0.66, C: 0.74, D: 0.72, E: 0.61,
  F: 0.59, G: 0.75, H: 0.75, I: 0.28, J: 0.58, L: 0.57, N: 0.76, O: 0.77, P: 0.65, Q: 0.78, R: 0.66, S: 0.65,
  T: 0.67, U: 0.73, V: 0.75, W: 1.04, X: 0.74, Y: 0.73, Z: 0.66, " ": 0.24,
};
const CAP = 0.73; // Inter's cap height, in em

function textWidth(t: string, table: Record<string, number>, fs: number, ls: number): number {
  let w = 0;
  for (const ch of t) w += (table[ch] ?? 0.8) * fs + ls; // unknown characters: assume wide
  return w - ls;
}

export type Layout = {
  glyph: { x: number; y: number; size: number };
  big: { y: number; size: number; spacing: number };
  unit: { y: number; size: number; spacing: number };
};

const GLYPH_SIZE = 15;
const UNIT_MIN = 7.25; // smallest readable small word, in box units
const BIG_MIN = 16;

// null = this text can't fit at a readable size.
export function layoutFace(kind: Kind, big: string, unit: string): Layout | null {
  const shape = SHAPE_OF[kind];
  const cy = CENTER_Y[shape] ?? 60;
  const rs = R * RING * INSCRIBED[shape] - MARGIN;
  const inside = (halfWidth: number, top: number, bottom: number) =>
    [top, bottom].every((y) => halfWidth * halfWidth + (y - cy) ** 2 <= rs * rs);

  for (let fs = 34; fs >= BIG_MIN; fs -= 0.5) {
    const gh = GLYPH_SIZE;
    const capBig = CAP * fs;
    let uf = 8;
    let ul = 1.4;
    const H = gh + 4 + capBig + 5 + CAP * uf;
    const top = cy - H / 2 + 1;
    const bigY = top + gh + 4 + capBig;
    const unitY = bigY + 5 + CAP * uf;
    const bls = -0.03 * fs;
    const bw = textWidth(big, W800, fs, bls);
    let uw = textWidth(unit, W700, uf, ul);
    // The small word gives up letter spacing first, then a little size, never below UNIT_MIN.
    while (!inside(uw / 2, unitY - CAP * uf, unitY) && ul > 0.4) uw = textWidth(unit, W700, uf, (ul -= 0.2));
    while (!inside(uw / 2, unitY - CAP * uf, unitY) && uf > UNIT_MIN) uw = textWidth(unit, W700, (uf -= 0.25), ul);
    if (!inside(uw / 2, unitY - CAP * uf, unitY)) continue;
    if (inside(bw / 2, bigY - capBig, bigY) && inside(gh / 2, top, top + gh)) {
      return {
        glyph: { x: 60 - gh / 2, y: top, size: gh },
        big: { y: bigY, size: fs, spacing: bls },
        unit: { y: unitY, size: uf, spacing: ul },
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------
// The ladders: shared by earning (lib/moments.ts) and the faces
// ---------------------------------------------------------------
type Rung = { at: number; metal: Metal };
export const LIFETIME_MILES: Rung[] = [
  { at: 100, metal: "bronze" },
  { at: 250, metal: "bronze" },
  { at: 500, metal: "silver" },
  { at: 1000, metal: "gold" },
  { at: 2500, metal: "gold" },
  { at: 5000, metal: "gold" },
  { at: 10000, metal: "gold" },
];
export const SPORT_LIFETIME: Record<"run" | "walk" | "ride", Rung[]> = {
  run: [{ at: 100, metal: "bronze" }, { at: 500, metal: "silver" }, { at: 1000, metal: "gold" }],
  walk: [{ at: 100, metal: "bronze" }, { at: 500, metal: "silver" }, { at: 1000, metal: "gold" }],
  ride: [{ at: 500, metal: "bronze" }, { at: 1000, metal: "silver" }, { at: 5000, metal: "gold" }],
};
export const STREAKS: Rung[] = [
  { at: 7, metal: "bronze" },
  { at: 30, metal: "silver" },
  { at: 100, metal: "gold" },
  { at: 365, metal: "gold" },
];
export const LIFETIME_REPS: Rung[] = [
  { at: 1000, metal: "bronze" },
  { at: 10000, metal: "silver" },
  { at: 100000, metal: "gold" },
];
export const DAY_REPS = [50, 100, 200];
// Fastest mile and 5K, from Strava's best efforts. Under these many seconds.
export const PACE: Record<"mile" | "5k", Rung[]> = {
  mile: [{ at: 600, metal: "bronze" }, { at: 540, metal: "silver" }, { at: 480, metal: "gold" }],
  "5k": [{ at: 1800, metal: "bronze" }, { at: 1620, metal: "silver" }, { at: 1440, metal: "gold" }],
};

// One activity this far. key = the code's last part; m = meters (or feet of climbing for hikes).
// GPS reads a little short, so a run counts at 99% of the distance (a 5K that shows 3.09 mi).
const MI = 1609.344;
export type Single = { key: string; m: number; big: string; unit: string; label: string; celebrate: "small" | "big" };
export const SINGLES: Record<"run" | "walk" | "ride" | "swim" | "hike", Single[]> = {
  run: [
    { key: "1", m: MI, big: "1", unit: "MILE", label: "First mile run", celebrate: "small" },
    { key: "5k", m: 5000, big: "5K", unit: "RUN", label: "First 5K", celebrate: "big" },
    { key: "5", m: 5 * MI, big: "5", unit: "MILES", label: "First 5-mile run", celebrate: "small" },
    { key: "10k", m: 10000, big: "10K", unit: "RUN", label: "First 10K", celebrate: "big" },
    { key: "10", m: 10 * MI, big: "10", unit: "MILES", label: "First 10-mile run", celebrate: "big" },
    { key: "13.1", m: 21097.5, big: "13.1", unit: "HALF", label: "Half marathon distance", celebrate: "big" },
    { key: "26.2", m: 42195, big: "26.2", unit: "MARATHON", label: "Marathon distance", celebrate: "big" },
  ],
  walk: [
    { key: "3", m: 3 * MI, big: "3", unit: "MI WALK", label: "3-mile walk", celebrate: "small" },
    { key: "5", m: 5 * MI, big: "5", unit: "MI WALK", label: "5-mile walk", celebrate: "small" },
    { key: "10", m: 10 * MI, big: "10", unit: "MI WALK", label: "10-mile walk", celebrate: "big" },
  ],
  ride: [
    { key: "10", m: 10 * MI, big: "10", unit: "MI RIDE", label: "10-mile ride", celebrate: "small" },
    { key: "25", m: 25 * MI, big: "25", unit: "MI RIDE", label: "25-mile ride", celebrate: "small" },
    { key: "50", m: 50 * MI, big: "50", unit: "MI RIDE", label: "Half century ride", celebrate: "big" },
    { key: "100", m: 100 * MI, big: "100", unit: "CENTURY", label: "Century ride", celebrate: "big" },
  ],
  swim: [
    { key: "500m", m: 500, big: "500", unit: "M SWIM", label: "500 m swim", celebrate: "small" },
    { key: "1mi", m: MI, big: "1", unit: "MI SWIM", label: "1-mile swim", celebrate: "big" },
  ],
  // Hikes are measured in feet climbed in one hike.
  hike: [
    { key: "1000", m: 1000, big: "1K", unit: "FT UP", label: "1,000 ft hike", celebrate: "small" },
    { key: "3000", m: 3000, big: "3K", unit: "FT UP", label: "3,000 ft hike", celebrate: "big" },
    { key: "5000", m: 5000, big: "5K", unit: "FT UP", label: "5,000 ft hike", celebrate: "big" },
  ],
};
export const DISTANCE_SLACK = 0.99;

// ---------------------------------------------------------------
// Code -> face
// ---------------------------------------------------------------
const SPORTS = ["run", "walk", "hike", "ride", "swim"] as const;
const isSport = (s: string): s is (typeof SPORTS)[number] => (SPORTS as readonly string[]).includes(s);

export function compact(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000)}K`;
  return Math.round(n).toLocaleString("en-US");
}

export function clock(s: number): string {
  s = Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

const rungMetal = (rungs: Rung[], at: number): Metal => rungs.find((r) => r.at === at)?.metal ?? "bronze";

function rawFace(code: string, value: number | null): Face {
  const [type, a, b] = code.split(":");
  const sport = isSport(a) ? a : null;
  switch (type) {
    case "run":
    case "walk":
    case "ride":
    case "swim":
    case "hike": {
      const s = SINGLES[type].find((x) => x.key === a);
      if (s) return { kind: type, metal: null, big: s.big, unit: s.unit };
      return { kind: type, metal: null, big: a.toUpperCase(), unit: type.toUpperCase() };
    }
    case "first":
      return { kind: sport ?? "total", metal: null, big: "1ST", unit: (a ?? "").toUpperCase() };
    case "life": {
      const at = Number(b);
      const rungs = SPORT_LIFETIME[a as keyof typeof SPORT_LIFETIME] ?? LIFETIME_MILES;
      return { kind: sport ?? "total", metal: rungMetal(rungs, at), big: compact(at), unit: "MILES" };
    }
    case "miles": {
      const at = Number(a);
      return { kind: "total", metal: rungMetal(LIFETIME_MILES, at), big: compact(at), unit: "MILES" };
    }
    case "streak": {
      const at = Number(a);
      return { kind: "streak", metal: rungMetal(STREAKS, at), big: String(at), unit: "DAYS" };
    }
    case "reps": {
      const at = Number(b);
      return { kind: "str", metal: rungMetal(LIFETIME_REPS, at), big: compact(at), unit: (a ?? "reps").toUpperCase() };
    }
    case "day":
      return { kind: "str", metal: null, big: b, unit: "IN A DAY" };
    case "pace":
      return {
        kind: "pace",
        metal: (["bronze", "silver", "gold"] as const).find((m) => m === b) ?? "bronze",
        big: value ? clock(value) : "PR",
        unit: a === "5k" ? "BEST 5K" : "BEST MILE",
      };
    case "race":
      return { kind: "race", metal: "gold", big: value ? clock(value) : "RACE", unit: "FINISHER" };
    case "pm":
      return { kind: "goal", metal: "gold", big: "GOAL", unit: "REACHED" };
    default:
      return { kind: "total", metal: null, big: "1", unit: "MEDAL" };
  }
}

// The face, with words that are guaranteed to fit (see layoutFace).
export function medallionFace(code: string, value: number | null): Face & { layout: Layout } {
  const f = rawFace(code, value);
  const tries: Face[] = [
    f,
    { ...f, unit: f.kind === "str" ? "REPS" : f.unit },
    // A long race time ("3:59:59") that won't fit drops the seconds: "3:59".
    { ...f, big: f.kind === "race" && value && value >= 3600 ? f.big.replace(/:\d\d$/, "") : f.big },
    { ...f, big: f.kind === "race" ? "RACE" : f.big, unit: f.kind === "race" ? "DONE" : f.unit },
    { ...f, big: "1", unit: "MEDAL" },
  ];
  for (const t of tries) {
    const layout = layoutFace(t.kind, t.big, t.unit);
    if (layout) return { ...t, layout };
  }
  // Unreachable: "1 MEDAL" fits every outline.
  return { ...f, big: "1", unit: "", layout: layoutFace(f.kind, "1", "")! };
}
