import Link from "next/link";
import type { ReactNode } from "react";
import { SlidingPill } from "./sliding-pill";

// Titles (Inter semibold, tight tracking; see .font-display in globals.css). Never under 20px.
export const pageTitleClass =
  "font-display text-[2rem] leading-[1.1] text-balance sm:text-[2.25rem]";
export const titleClass = "font-display text-xl leading-6 text-balance sm:text-[1.375rem] sm:leading-7";

// Flat: a hairline border on the cream surface, no shadow. Never nest cards.
// Concentric corners: outer radius = inner radius + padding. The card's padding is 16px
// (20px from 640px) and what sits inside it is 12px, so the card is 28px (32px).
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[28px] border border-divider bg-surface p-4 sm:rounded-[32px] sm:p-5 ${className}`}
    >
      {children}
    </section>
  );
}

// Page title plus one short line under it. Same on every screen.
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className={pageTitleClass}>{title}</h1>
      {children && <p className="mt-2 text-sm text-muted text-pretty">{children}</p>}
    </div>
  );
}

export function SectionTitle({
  children,
  hint,
  as: Tag = "h2",
}: {
  children: ReactNode;
  hint?: ReactNode;
  as?: "h2" | "h3";
}) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <Tag className={titleClass}>{children}</Tag>
      {hint && <p className="text-sm text-muted tabular-nums">{hint}</p>}
    </div>
  );
}

// "Nothing here" block. Says what's missing and, where there is one, what to do.
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-upcoming px-6 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted text-pretty">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p
      role={ok ? "status" : "alert"}
      aria-live={ok ? "polite" : "assertive"}
      className={`rounded-xl border px-3 py-2 text-sm ${
        ok
          ? "border-success-500/40 bg-success-100 text-success-700"
          : "border-red-300 bg-red-50 text-red-800"
      }`}
    >
      {children}
    </p>
  );
}

// `pace` (0-100) draws a thin mark: where you'd be today if you were exactly on track.
export function ProgressBar({
  value,
  pace,
  label,
}: {
  value: number | null;
  pace?: number;
  label?: string;
}) {
  const width = Math.max(0, Math.min(100, value ?? 0));
  const done = (value ?? 0) >= 100;
  return (
    <div className="relative">
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-accent-200"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(width)}
      >
        <div
          className={`grow-x h-full rounded-full ${done ? "bg-success-600" : "bg-accent-700"}`}
          style={{ width: `${width}%` }}
        />
      </div>
      {pace !== undefined && pace > 0 && pace < 100 && (
        <span
          aria-hidden
          className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70 outline-1 outline-surface"
          style={{ left: `${pace}%` }}
        />
      )}
    </div>
  );
}

export function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

// A person's circle: their initial on their own soft color, the same on every page, so you can
// tell people apart at a glance. The color comes from the person's id (a stable number), not
// from anything stored. `ring` (0..1) draws a progress ring around it; `done` turns the ring olive.
const AVATAR_TINTS = [
  ["#eef0e4", "#34432f"],
  ["#f6e8e2", "#8a3f30"],
  ["#efe0c2", "#6b4510"],
  ["#dbe6ec", "#2f4a5e"],
  ["#ead9e0", "#6b3550"],
  ["#e3e8d6", "#4f6150"],
  ["#f1e4cf", "#7a4f12"],
  ["#dfe1ee", "#3d4270"],
] as const;

export function personTint(id: string): readonly [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

export function Avatar({
  id,
  name,
  size = 40,
  ring,
  done = false,
  photo,
}: {
  id: string;
  name: string;
  size?: number;
  ring?: number;
  done?: boolean;
  photo?: string | null; // profiles.avatar_url: the person's photo, drawn in place of the initial
}) {
  const [bg, ink] = personTint(id);
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <span aria-hidden className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      {ring !== undefined && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="8" className="stroke-accent-200" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - Math.min(Math.max(ring, 0), 1))}
            className={`transition-[stroke-dashoffset] duration-700 ${done ? "stroke-success-600" : "stroke-accent-700"}`}
          />
        </svg>
      )}
      <span
        className="flex items-center justify-center overflow-hidden rounded-full font-display"
        style={{
          width: ring !== undefined ? size - 10 : size,
          height: ring !== undefined ? size - 10 : size,
          background: bg,
          color: ink,
          fontSize: size * 0.4,
        }}
      >
        {photo ? (
          // A plain <img>: the photo is already a small square made for this, so next/image adds nothing.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" loading="lazy" decoding="async" className="photo-in h-full w-full object-cover" />
        ) : (
          name.trim()[0]?.toUpperCase()
        )}
      </span>
      {done && (
        <span className="absolute -right-0.5 -bottom-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-success-600 text-white outline-2 outline-surface">
          <CheckIcon className="h-2.5 w-2.5" />
        </span>
      )}
    </span>
  );
}

// A small flame: a streak.
export function FlameIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden>
      <path d="M10.6 1.5c.5 3-1.3 4.300-2.700 6C6.700 9 6 10.300 6 12a4.500 4.500 0 0 0 9 0c0-1.400-.5-2.500-1.200-3.500-.3 1-.9 1.600-1.700 1.900.5-2.900-.2-6.200-1.500-8.900z" />
      <path d="M10.400 12.200c-1 .8-1.500 1.600-1.500 2.500a1.600 1.600 0 0 0 3.200 0c0-.9-.6-1.700-1.700-2.500z" fill="#fffdf8" opacity=".75" />
    </svg>
  );
}

// The cheer mark. Outline until you cheer, then filled.
export function HeartIcon({ className = "h-4 w-4", filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M10 16.5s-6-3.6-6-8.1A3.4 3.4 0 0 1 10 6.3a3.4 3.4 0 0 1 6 2.1c0 4.5-6 8.1-6 8.1z" />
    </svg>
  );
}

// Two arrows chasing each other in a circle: "refresh".
export function RefreshIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M16 10a6 6 0 0 1-10.6 3.9M4 10a6 6 0 0 1 10.6-3.9" />
      <path d="M14.8 3v3.2h-3.2M5.2 17v-3.2h3.2" />
    </svg>
  );
}

export function ChevronIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M7.5 5l5 5-5 5" />
    </svg>
  );
}

// All controls are at least 44px tall (min-h-11) for phones. Buttons are pills.
// `press` (globals.css) dips the button to 97% while it is held down.
// Primary is the one filled action color (charcoal), 48px tall.
export const buttonClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent-800 px-5 text-sm font-semibold text-white press hover:bg-accent-900 disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-accent-700 bg-transparent px-4 text-sm font-medium text-foreground press hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-60";

// Text-only action (e.g. "Sign out", "Undo yesterday"), still a 44px tap target.
export const quietButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium text-accent-700 press hover:bg-accent-100 disabled:cursor-not-allowed disabled:opacity-60";

// 16px text on phones so iOS doesn't zoom in when the field is focused.
export const inputClass =
  "w-full min-h-11 rounded-xl border border-accent-700 bg-surface px-3 text-base text-foreground placeholder:text-muted focus:border-foreground focus:outline-2 focus:outline-offset-0 focus:outline-focus sm:text-sm";

// Disclosure toggle for every <details>: a 44px row with a chevron that turns when open.
export const summaryClass =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg pr-2 text-sm font-medium text-accent-700 select-none hover:text-accent-900 [&>svg]:transition-transform [details[open]>&>svg]:rotate-90";

// One-of-several switcher (report, month): a pill track with pill segments. The active
// segment is a surface step with a hairline, not a shadow. Links, so every choice is a shareable URL.
// One cream pill (SlidingPill, the only client part) slides to the active segment.
export function SegmentedNav({
  items,
  label,
  columns,
}: {
  items: { href: string; label: string; active: boolean }[];
  label: string;
  columns?: number; // fixed columns; otherwise the items wrap
}) {
  return (
    <nav aria-label={label}>
      <div className="group/pill relative isolate rounded-[26px] bg-track">
        <SlidingPill
          watch={items.find((i) => i.active)?.href ?? ""}
          className="rounded-full border border-divider bg-surface"
        />
        <ul
          className={`gap-1 p-1 ${columns ? "grid" : "flex flex-wrap"}`}
          style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
        >
          {items.map((item) => (
            <li key={item.href} className={columns ? "min-w-0" : "flex-1"}>
              <Link
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                scroll={false}
                className={`press flex min-h-11 items-center justify-center rounded-full border px-2 text-center text-sm whitespace-nowrap ${
                  item.active
                    ? "border-divider bg-surface font-semibold text-foreground group-data-[ready]/pill:border-transparent group-data-[ready]/pill:bg-transparent"
                    : "border-transparent font-medium text-muted hover:bg-surface/60 hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
