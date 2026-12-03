"use client";

import Link from "next/link";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { toggleFavorite } from "@/app/favorites-actions";
import { Avatar } from "./ui";

// Today's Family section once the family is big (see FACE_GRID_AT on Today). Everyone is a face
// in a grid: the ring fills as they check in, a check badge means done for the day. Tap a face
// and their full card (goals, week, cheers, workout) opens in a sheet from the bottom.
// Up to 6 pinned people keep their full card above the grid, like the small-family layout.
//
// The cards themselves are drawn on the server and passed in as `tile`, so cheering works
// exactly as it does on a full tile.

export type Face = {
  id: string;
  name: string;
  short: string; // the name under the face: first name, or two words when first names repeat ("Aunt Lisa")
  photo: string | null;
  ring: number | undefined; // share of today's goals done; undefined = no goals today
  done: boolean; // every goal today is done
  checkedIn: boolean; // at least one check-in today
  line: string; // "2 of 3 today", "Done today", "No goals yet"
  tile: ReactNode;
};

type Filter = "all" | "in" | "not";

export function FamilyFaces({ faces, pinned }: { faces: Face[]; pinned: string[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);

  const pinnedFaces = pinned.map((id) => faces.find((f) => f.id === id)).filter((f): f is Face => !!f);
  const rest = faces.filter((f) => !pinned.includes(f.id));
  const counts = {
    all: rest.length,
    in: rest.filter((f) => f.checkedIn).length,
    not: rest.filter((f) => !f.checkedIn).length,
  };
  const shown = rest.filter((f) => filter === "all" || (filter === "in" ? f.checkedIn : !f.checkedIn));
  const open = faces.find((f) => f.id === openId);

  function show(id: string) {
    setOpenId(id);
    sheet.current?.showModal();
  }

  return (
    <>
      {pinnedFaces.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {pinnedFaces.map((f) => (
            <li key={f.id} className="relative">
              {f.tile}
              <div className="absolute -top-3 -right-3">
                <PinButton id={f.id} name={f.short} pinned compact />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-[24px] border border-divider bg-surface p-3 sm:p-4">
        <div role="group" aria-label="Show" className="flex gap-1 rounded-full bg-track p-1">
          {(
            [
              ["all", pinnedFaces.length > 0 ? "Others" : "All"],
              ["in", "Checked in"],
              ["not", "Not yet"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`press flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-full border px-2.5 text-sm whitespace-nowrap ${
                filter === key
                  ? "border-divider bg-surface font-semibold text-foreground"
                  : "border-transparent font-medium text-muted hover:bg-surface/60 hover:text-foreground"
              }`}
            >
              <span className="truncate">{label}</span>
              <span className="tabular-nums text-muted">{counts[key]}</span>
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <p className="px-1 pt-4 pb-1 text-sm text-muted text-pretty">
            {filter === "not" ? "Everyone has checked in today." : filter === "in" ? "No check-ins yet today." : "Everyone is pinned above."}
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-4 gap-x-1 gap-y-2 min-[400px]:grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 xl:grid-cols-6">
            {shown.map((f, i) => (
              <li key={f.id} className="face-in min-w-0" style={{ animationDelay: `${Math.min(i * 25, 400)}ms` }}>
                <button
                  type="button"
                  onClick={() => show(f.id)}
                  aria-haspopup="dialog"
                  aria-label={`${f.name}: ${f.line}`}
                  className="press flex w-full flex-col items-center gap-1 rounded-2xl px-0.5 py-1.5 hover:bg-accent-100"
                >
                  <Avatar id={f.id} name={f.name} photo={f.photo} size={56} ring={f.ring} done={f.done} />
                  <span className="w-full truncate text-center text-xs font-medium">{f.short}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {pinnedFaces.length === 0 && (
          <p className="mt-2 px-1 text-sm text-muted text-pretty">
            Tap a face for their goals and cheers. Pin up to 6 people to keep their full card at the top.
          </p>
        )}
      </div>

      {/* The sheet. Native <dialog>: Escape closes it, focus stays inside, the page behind is inert.
          A tap on the dimmed backdrop lands on the dialog itself, which also closes it. */}
      <dialog
        ref={sheet}
        aria-label={open ? `${open.name}, today` : "Family member"}
        onClose={() => setOpenId(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) sheet.current?.close();
        }}
        className="sheet-in m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-[28px] bg-background p-0 text-foreground backdrop:bg-black/45 sm:m-auto sm:max-w-md sm:rounded-[28px]"
      >
        {open && (
          <div className="flex flex-col gap-3 p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4">
            <span aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-divider sm:hidden" />
            <div className="flex items-center gap-2">
              <PinButton key={open.id} id={open.id} name={open.short} pinned={pinned.includes(open.id)} />
              <Link
                href={`/people/${open.id}`}
                className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-accent-700 press hover:bg-accent-100"
              >
                Open page
              </Link>
              <button
                type="button"
                onClick={() => sheet.current?.close()}
                className="ml-auto inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold press hover:bg-accent-100"
              >
                Done
              </button>
            </div>
            {open.tile}
          </div>
        )}
      </dialog>
    </>
  );
}

// Pin or unpin someone. `compact` is the round star on a pinned card's corner.
function PinButton({ id, name, pinned, compact = false }: { id: string; name: string; pinned: boolean; compact?: boolean }) {
  // `name` is the short name shown under the face.
  const [state, action, pending] = useActionState(toggleFavorite.bind(null, id), null);
  return (
    <form action={action} className="contents">
      <button
        type="submit"
        disabled={pending}
        aria-pressed={pinned}
        aria-label={compact ? `Unpin ${name}` : undefined}
        title={compact ? `Unpin ${name}` : undefined}
        className={
          compact
            ? "press flex h-8 w-8 items-center justify-center rounded-full"
            : `press inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${
                pinned ? "border-transparent bg-accent-100 text-foreground" : "border-divider bg-surface hover:bg-accent-100"
              }`
        }
      >
        {compact ? (
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-divider bg-surface shadow-sm">
            <StarIcon filled className="h-3.5 w-3.5 text-accent-700" />
          </span>
        ) : (
          <>
            <StarIcon filled={pinned} className={`h-4 w-4 ${pinned ? "check-pop text-accent-700" : ""}`} />
            {pending ? "Saving…" : pinned ? "Pinned" : `Pin ${name}`}
          </>
        )}
      </button>
      {state && !state.ok && (
        <p role="alert" className="basis-full text-sm text-red-800">
          {state.message}
        </p>
      )}
    </form>
  );
}

function StarIcon({ className = "h-4 w-4", filled = false }: { className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
      <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9z" />
    </svg>
  );
}
