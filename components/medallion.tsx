import { GLYPHS, METALS, SPORT_COLORS, medallionFace, outlines } from "@/lib/medallion-face";

// One medallion, drawn as SVG (see lib/medallion-face.ts for the shapes and the text fitting).
// Works on the server and in the browser. locked = not earned yet: grey, dashed, no shine.
// Gradient ids depend only on the colors, so two copies of the same medallion on a page share
// identical definitions instead of clashing.
export function Medallion({
  code,
  value = null,
  size = 72,
  locked = false,
  className,
  label,
}: {
  code: string;
  value?: number | null;
  size?: number;
  locked?: boolean;
  className?: string;
  label?: string; // for screen readers; omit when the text next to it says the same thing
}) {
  const f = medallionFace(code, value);
  const o = outlines(f.kind);
  const sport = SPORT_COLORS[f.kind];
  const rim: [string, string, string] = locked
    ? ["#cfc9bf", "#ece4d6", "#cfc9bf"]
    : f.metal
      ? METALS[f.metal]
      : [sport[1], sport[0], sport[1]];
  const face = locked ? ["#efe9de", "#e6dfd3"] : sport;
  const ink = locked ? "#878279" : "#fffdf8";
  const id = `md-${f.kind}-${locked ? "l" : (f.metal ?? "s")}`;
  const L = f.layout;

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`${id}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={rim[1]} />
          <stop offset=".55" stopColor={rim[2]} />
          <stop offset="1" stopColor={rim[0]} />
        </linearGradient>
        <radialGradient id={`${id}-f`} cx=".35" cy=".3" r=".9">
          <stop offset="0" stopColor={face[0]} />
          <stop offset="1" stopColor={face[1]} />
        </radialGradient>
      </defs>
      {!locked && <path d={o.rim} transform="translate(0 2.5)" fill="#000" opacity=".14" />}
      <path d={o.rim} fill={`url(#${id}-r)`} />
      <path
        d={o.face}
        fill={`url(#${id}-f)`}
        {...(locked ? { stroke: "#cfc9bf", strokeDasharray: "3 3", strokeWidth: 1.5 } : {})}
      />
      <path data-ring d={o.ring} fill="none" stroke={ink} strokeOpacity={locked ? 0 : 0.3} strokeWidth="1" />
      {!locked && <ellipse cx="42" cy="30" rx="20" ry="8" transform="rotate(-25 42 30)" fill="#fff" opacity=".12" />}
      <g
        data-fit={L.glyph.size / 24}
        transform={`translate(${L.glyph.x} ${L.glyph.y}) scale(${L.glyph.size / 24})`}
        fill="none"
        stroke={ink}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={GLYPHS[f.kind]} />
      </g>
      <text
        data-fit="text"
        x={60 - L.big.spacing / 2}
        y={L.big.y.toFixed(2)}
        textAnchor="middle"
        fontFamily="var(--font-inter), Inter, sans-serif"
        fontWeight="800"
        fontSize={L.big.size}
        letterSpacing={L.big.spacing.toFixed(2)}
        fill={ink}
      >
        {f.big}
      </text>
      {f.unit && (
        <text
          data-fit="text"
          x={60 + L.unit.spacing / 2}
          y={L.unit.y.toFixed(2)}
          textAnchor="middle"
          fontFamily="var(--font-inter), Inter, sans-serif"
          fontWeight="700"
          fontSize={L.unit.size}
          letterSpacing={L.unit.spacing.toFixed(2)}
          fill={ink}
          fillOpacity=".85"
        >
          {f.unit}
        </text>
      )}
    </svg>
  );
}
