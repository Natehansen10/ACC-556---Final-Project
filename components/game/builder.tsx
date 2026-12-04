"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { equip, saveLook } from "@/app/game-actions";
import { buzz } from "@/components/social";
import type { Look, Slot } from "@/lib/store";
import { BannerArt, Character, FACE_NAMES, FREE_GEAR, HAIR_COLORS, HAIR_NAMES, ItemArt, Portrait, SKINS } from "./art";

export type LockerItem = { id: string; slot: Slot; name: string };

const PARTS = [
  { key: "skin", label: "Skin", count: SKINS.length },
  { key: "hair", label: "Hair", count: HAIR_NAMES.length },
  { key: "hair_color", label: "Color", count: HAIR_COLORS.length },
  { key: "face", label: "Face", count: FACE_NAMES.length },
] as const;
type PartKey = (typeof PARTS)[number]["key"];

const SLOT_NAMES: { slot: Slot; label: string; canBeEmpty: boolean }[] = [
  { slot: "hat", label: "Hat", canBeEmpty: true },
  { slot: "top", label: "Top", canBeEmpty: false },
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
}: {
  initial: Look;
  locker: LockerItem[];
  shadesFound: boolean;
  partyHat: boolean;
  firstName: string;
}) {
  const [look, setLook] = useState<Look>(initial);
  const [part, setPart] = useState<PartKey>("hair");
  const [dropKey, setDropKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const first = useRef(true);

  // Save the body parts a moment after the last change.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveLook({ skin: look.skin, hair: look.hair, hair_color: look.hair_color, face: look.face }).then((r) => !r.ok && setError(r.message));
    }, 600);
    return () => clearTimeout(saveTimer.current);
  }, [look.skin, look.hair, look.hair_color, look.face]);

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
      face: Math.floor(Math.random() * FACE_NAMES.length),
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

  const swatch = (key: PartKey, i: number) => {
    const on = look[key] === i;
    const base = `press flex h-11 min-w-11 items-center justify-center rounded-full border-2 px-3 text-sm ${
      on ? "border-accent-800 font-semibold" : "border-divider text-muted hover:border-accent-500"
    }`;
    if (key === "skin" || key === "hair_color") {
      const color = (key === "skin" ? SKINS : HAIR_COLORS)[i];
      return (
        <button key={i} type="button" aria-label={`${key === "skin" ? "Skin" : "Hair color"} ${i + 1}`} aria-pressed={on} onClick={() => setLook((l) => ({ ...l, [key]: i }))} className={base}>
          <span className="h-6 w-6 rounded-full" style={{ background: color }} />
        </button>
      );
    }
    const name = (key === "hair" ? HAIR_NAMES : FACE_NAMES)[i];
    return (
      <button key={i} type="button" aria-pressed={on} onClick={() => setLook((l) => ({ ...l, [key]: i }))} className={base}>
        {name}
      </button>
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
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
              <Character look={look} partyHat={partyHat} width={150} height={243} />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-divider px-4 py-3">
          <span className="text-sm font-semibold">{firstName}</span>
          <button type="button" onClick={shuffle} className="press flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-accent-700 hover:bg-accent-100">
            Shuffle
          </button>
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex gap-1 rounded-[26px] bg-track p-1" role="tablist" aria-label="Part">
          {PARTS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="tab"
              aria-selected={part === p.key}
              onClick={() => setPart(p.key)}
              className={`press min-h-11 flex-1 rounded-full text-sm ${
                part === p.key ? "border border-divider bg-surface font-semibold" : "font-medium text-muted"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {Array.from({ length: PARTS.find((p) => p.key === part)!.count }, (_, i) => swatch(part, i))}
        </div>

        <h3 className="mt-6 mb-2 font-display text-lg">Locker</h3>
        <div className="grid gap-3">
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
