"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { equip, saveCharacterName, saveLook } from "@/app/game-actions";
import { buzz } from "@/components/social";
import { useCoinCheer } from "./coin-chip";
import type { Look, Slot } from "@/lib/store";
import {
  BROW_NAMES,
  BUILD_NAMES,
  BannerArt,
  Character,
  EYE_NAMES,
  FREE_GEAR,
  FaceThumb,
  HAIR_COLORS,
  HAIR_NAMES,
  HEIGHT_NAMES,
  ItemArt,
  MOUTH_NAMES,
  Portrait,
  SKINS,
} from "./art";

export type LockerItem = { id: string; slot: Slot; name: string };

type BodyKey = "skin" | "hair" | "hair_color" | "eyes" | "mouth" | "brows" | "freckles" | "build" | "height";
type Row = { key: BodyKey; label: string; names: string[]; kind: "text" | "color" | "face" };
const PARTS: { id: string; label: string; rows: Row[] }[] = [
  {
    id: "body",
    label: "Body",
    rows: [
      { key: "build", label: "Build", names: BUILD_NAMES, kind: "text" },
      { key: "height", label: "Height", names: HEIGHT_NAMES, kind: "text" },
    ],
  },
  { id: "skin", label: "Skin", rows: [{ key: "skin", label: "Skin", names: SKINS, kind: "color" }] },
  {
    id: "hair",
    label: "Hair",
    rows: [
      { key: "hair", label: "Style", names: HAIR_NAMES, kind: "text" },
      { key: "hair_color", label: "Color", names: HAIR_COLORS, kind: "color" },
    ],
  },
  {
    id: "face",
    label: "Face",
    rows: [
      { key: "eyes", label: "Eyes", names: EYE_NAMES, kind: "face" },
      { key: "mouth", label: "Mouth", names: MOUTH_NAMES, kind: "face" },
      { key: "brows", label: "Brows", names: BROW_NAMES, kind: "face" },
      { key: "freckles", label: "Freckles", names: ["No freckles", "Freckles"], kind: "face" },
    ],
  },
];
const valueOf = (look: Look, key: BodyKey) => (key === "freckles" ? (look.freckles ? 1 : 0) : look[key]);

const SLOT_NAMES: { slot: Slot; label: string; canBeEmpty: boolean }[] = [
  { slot: "hat", label: "Hat", canBeEmpty: true },
  { slot: "top", label: "Top", canBeEmpty: false },
  { slot: "bottoms", label: "Bottoms", canBeEmpty: false },
  { slot: "shoes", label: "Shoes", canBeEmpty: false },
  { slot: "extra", label: "Extra", canBeEmpty: true },
  { slot: "frame", label: "Frame", canBeEmpty: true },
  { slot: "banner", label: "Banner", canBeEmpty: true },
];

// The character builder and the locker (Play, Me tab). The character stands in the middle and
// breathes; pick a part, then a swatch. Changes save on their own a moment later. A new hat drops
// on and settles; Shuffle flips through six looks in half a second and lands on one.
export function Builder({
  initial,
  locker,
  shadesFound,
  partyHat,
  firstName,
  dayDone = false,
}: {
  initial: Look;
  locker: LockerItem[];
  shadesFound: boolean;
  partyHat: boolean;
  firstName: string;
  /** Every goal done today: the character holds the victory pose. */
  dayDone?: boolean;
}) {
  const cheering = useCoinCheer();
  const [look, setLook] = useState<Look>(initial);
  const [part, setPart] = useState("face");
  const [name, setName] = useState(initial.name ?? "");
  const savedName = useRef(initial.name ?? "");
  const [dropKey, setDropKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const first = useRef(true);

  // Save the body parts a moment after the last change.
  const { skin, hair, hair_color, eyes, mouth, brows, freckles, build, height } = look;
  const bodyKey = JSON.stringify({ skin, hair, hair_color, eyes, mouth, brows, freckles, build, height });
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveLook(JSON.parse(bodyKey)).then((r) => !r.ok && setError(r.message));
    }, 600);
    return () => clearTimeout(saveTimer.current);
  }, [bodyKey]);

  const commitName = () => {
    const next = name.replace(/\s+/g, " ").trim();
    if (next === savedName.current) return;
    setError(null);
    start(async () => {
      const r = await saveCharacterName(next);
      if (!r.ok) return setError(r.message);
      savedName.current = next;
      setName(next);
      buzz(8);
    });
  };

  const wear = (slot: Slot, id: string | null) => {
    setError(null);
    setLook((l) => ({ ...l, [slot]: id }));
    setDropKey((k) => k + 1);
    buzz(8);
    start(async () => {
      const r = await equip(slot, id);
      if (!r.ok) setError(r.message);
    });
  };

  const shuffle = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const roll = () => ({
      skin: Math.floor(Math.random() * SKINS.length),
      hair: Math.floor(Math.random() * HAIR_NAMES.length),
      hair_color: Math.floor(Math.random() * HAIR_COLORS.length),
      eyes: Math.floor(Math.random() * EYE_NAMES.length),
      mouth: Math.floor(Math.random() * MOUTH_NAMES.length),
      brows: Math.floor(Math.random() * BROW_NAMES.length),
      freckles: Math.random() < 0.3,
    });
    if (reduced) return setLook((l) => ({ ...l, ...roll() }));
    for (let i = 0; i < 6; i++) setTimeout(() => setLook((l) => ({ ...l, ...roll() })), i * 85);
    buzz([6, 30, 6, 30, 12]);
  };

  const options = (slot: Slot): { id: string; name: string }[] => [
    ...FREE_GEAR.filter((g) => g.slot === slot),
    ...locker.filter((l) => l.slot === slot),
    ...(slot === "extra" && shadesFound ? [{ id: "extra-shades", name: "Sunglasses" }] : []),
  ];

  const pick = (key: BodyKey, i: number) =>
    setLook((l) => ({ ...l, [key]: key === "freckles" ? i === 1 : i }));

  const swatch = (row: Row, i: number) => {
    const on = valueOf(look, row.key) === i;
    const base = `press flex h-11 min-w-11 items-center justify-center rounded-full border-2 px-3 text-sm ${
      on ? "border-accent-800 font-semibold" : "border-divider text-muted hover:border-accent-500"
    }`;
    if (row.kind === "color") {
      return (
        <button key={i} type="button" aria-label={`${row.label} ${i + 1}`} aria-pressed={on} onClick={() => pick(row.key, i)} className={base}>
          <span className="h-6 w-6 rounded-full" style={{ background: row.names[i] }} />
        </button>
      );
    }
    if (row.kind === "face") {
      return (
        <button
          key={i}
          type="button"
          title={row.names[i]}
          aria-label={row.names[i]}
          aria-pressed={on}
          onClick={() => pick(row.key, i)}
          className={`press flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border-2 bg-background ${
            on ? "border-accent-800" : "border-divider hover:border-accent-500"
          }`}
        >
          <FaceThumb look={look} part={row.key as "eyes" | "mouth" | "brows" | "freckles"} value={i} />
        </button>
      );
    }
    return (
      <button key={i} type="button" aria-pressed={on} onClick={() => pick(row.key, i)} className={base}>
        {row.names[i]}
      </button>
    );
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      {/* The preview: your banner, your framed face, and your character. */}
      <div className="overflow-hidden rounded-[24px] border border-divider bg-surface">
        <div className="relative h-24">
          <BannerArt id={look.banner} className="absolute inset-0 h-full w-full" />
          <span className="absolute -bottom-7 left-4 h-16 w-16 rounded-full bg-surface p-1">
            <Portrait look={look} partyHat={partyHat} />
          </span>
        </div>
        <div className="flex items-end justify-center pt-8 pb-4">
          <div className="breathe" key={dropKey}>
            <div className="gear-drop">
              <Character look={look} view="front" pose={cheering ? "cheer" : dayDone ? "victory" : "stand"} partyHat={partyHat} width={150} height={243} />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-divider px-4 py-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Your character&apos;s name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur(), e.preventDefault())}
              maxLength={20}
              placeholder="Name your runner"
              enterKeyHint="done"
              autoComplete="off"
              className="min-h-11 w-full rounded-xl bg-transparent px-2 text-sm font-semibold placeholder:font-medium placeholder:text-muted focus:bg-background focus:outline-none"
            />
          </label>
          <span className="shrink-0 text-xs text-muted">{firstName}</span>
          <button type="button" onClick={shuffle} className="press flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-accent-700 hover:bg-accent-100">
            Shuffle
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex gap-1 rounded-[26px] bg-track p-1" role="tablist" aria-label="Part">
          {PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={part === p.id}
              onClick={() => setPart(p.id)}
              className={`press min-h-11 flex-1 rounded-full text-sm ${
                part === p.id ? "border border-divider bg-surface font-semibold" : "font-medium text-muted"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-3">
          {PARTS.find((p) => p.id === part)!.rows.map((row) => (
            <div key={row.key}>
              {PARTS.find((p) => p.id === part)!.rows.length > 1 && <p className="mb-1.5 text-xs text-muted">{row.label}</p>}
              <div className="flex flex-wrap gap-2">{row.names.map((_, i) => swatch(row, i))}</div>
            </div>
          ))}
        </div>

        <h3 className="mt-6 mb-2 font-display text-lg">Locker</h3>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {SLOT_NAMES.map(({ slot, label, canBeEmpty }) => {
            const opts = options(slot);
            if (opts.length === 0) return null;
            return (
              <div key={slot}>
                <p className="mb-1.5 text-xs text-muted">{label}</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {canBeEmpty && (
                    <button
                      type="button"
                      onClick={() => wear(slot, null)}
                      aria-pressed={look[slot] === null}
                      className={`press flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 text-xs ${
                        look[slot] === null ? "border-accent-800 font-semibold" : "border-divider text-muted"
                      }`}
                    >
                      None
                    </button>
                  )}
                  {opts.map((o) => {
                    const on = look[slot] === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        title={o.name}
                        aria-label={o.name}
                        aria-pressed={on}
                        onClick={() => wear(slot, o.id)}
                        className={`press flex h-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 bg-background ${
                          slot === "banner" ? "w-28" : "w-16"
                        } ${on ? "border-accent-800" : "border-divider hover:border-accent-500"}`}
                      >
                        {o.id === "extra-shades" ? (
                          <svg viewBox="28 16 16 12" className="h-8 w-10" aria-hidden>
                            <path d="M31 20.2h9.5l-.6 3.2c-.3 1.4-1.7 2.2-3.2 2.2h-1.8c-1.6 0-3-1-3.4-2.5z" fill="#1c1b1a" />
                          </svg>
                        ) : (
                          <span className={slot === "banner" ? "block w-full" : ""}>
                            <ItemArt id={o.id} size={44} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        {error && <p className="mt-2 text-sm text-red-800">{error}</p>}
      </div>
    </div>
  );
}
