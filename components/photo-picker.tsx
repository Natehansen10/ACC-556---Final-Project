"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import type { ActionState } from "@/app/actions";
import { Alert, Avatar, buttonClass, quietButtonClass, secondaryButtonClass } from "./ui";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;
type ButtonAction = (prev: ActionState) => Promise<ActionState>;

const FRAME = 240; // the crop circle on screen, in px
const OUT = 512; // the saved photo, in px (square)

// Profile photo: pick one from the phone, drag it into place in the circle, zoom with the slider,
// save. The browser makes the final 512 x 512 JPEG itself (about 40 to 80 KB), so the server only
// stores a small file and never has to resize anything.
export function PhotoPicker({
  id,
  name,
  photo,
  save,
  remove,
}: {
  id: string;
  name: string;
  photo: string | null;
  save: FormAction;
  remove: ButtonAction;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // image's top-left corner inside the frame
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [saveState, saveAction, saving] = useActionState(save, null);
  const [removeState, removeAction, removing] = useActionState(remove, null);
  const [error, setError] = useState("");

  // Covering the frame at zoom 1: the short side fills the circle.
  const scale = img ? (FRAME / Math.min(img.naturalWidth, img.naturalHeight)) * zoom : 1;
  const w = img ? img.naturalWidth * scale : 0;
  const h = img ? img.naturalHeight * scale : 0;
  const clamp = (x: number, y: number, ww = w, hh = h) => ({
    x: Math.min(0, Math.max(FRAME - ww, x)),
    y: Math.min(0, Math.max(FRAME - hh, y)),
  });

  // After a save, close the cropper (React's "adjust state when an input changes" pattern).
  const [seen, setSeen] = useState(saveState);
  if (saveState !== seen) {
    setSeen(saveState);
    if (saveState?.ok) setImg(null);
  }

  function pick(file: File | undefined) {
    setError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Pick a photo (JPEG, PNG, or HEIC).");
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      const s = FRAME / Math.min(el.naturalWidth, el.naturalHeight);
      setZoom(1);
      setPos({ x: (FRAME - el.naturalWidth * s) / 2, y: (FRAME - el.naturalHeight * s) / 2 });
      setImg(el);
    };
    el.onerror = () => setError("That photo couldn't be opened. Try another one.");
    el.src = url;
  }

  function changeZoom(z: number) {
    if (!img) return;
    // Zoom around the middle of the circle, so the face stays put.
    const s0 = FRAME / Math.min(img.naturalWidth, img.naturalHeight);
    const nw = img.naturalWidth * s0 * z, nh = img.naturalHeight * s0 * z;
    const cx = (FRAME / 2 - pos.x) / w, cy = (FRAME / 2 - pos.y) / h;
    setZoom(z);
    setPos(clamp(FRAME / 2 - cx * nw, FRAME / 2 - cy * nh, nw, nh));
  }

  function upload() {
    if (!img) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return setError("This browser can't make the photo. Try another browser.");
    const r = OUT / FRAME;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, pos.x * r, pos.y * r, w * r, h * r);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setError("Couldn't make the photo. Try again.");
        const fd = new FormData();
        fd.append("photo", blob, "photo.jpg");
        startTransition(() => saveAction(fd));
      },
      "image/jpeg",
      0.86,
    );
  }

  return (
    <div className="grid gap-4">
      <input ref={input} type="file" accept="image/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} tabIndex={-1} />
      {img ? (
        <div className="rise grid justify-items-center gap-4">
          <div
            className="relative cursor-grab touch-none overflow-hidden rounded-full bg-accent-100 shadow-[0_0_0_4px_var(--color-surface),0_0_0_5px_var(--color-divider)] active:cursor-grabbing"
            style={{ width: FRAME, height: FRAME }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d) setPos(clamp(d.x + e.clientX - d.px, d.y + e.clientY - d.py));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            role="img"
            aria-label="Your photo in the circle. Drag to move it."
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{ left: pos.x, top: pos.y, width: w, height: h }}
            />
          </div>
          <label className="grid w-full max-w-60 gap-1 text-sm">
            <span className="text-center text-muted">Drag to move. Slide to zoom.</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => changeZoom(Number(e.target.value))}
              className="accent-accent-800"
              aria-label="Zoom"
            />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={upload} disabled={saving} className={buttonClass}>
              {saving ? "Saving…" : "Save photo"}
            </button>
            <button type="button" onClick={() => setImg(null)} disabled={saving} className={quietButtonClass}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <Avatar id={id} name={name} size={88} photo={photo} />
          <div className="flex flex-col items-start gap-1">
            <button type="button" onClick={() => input.current?.click()} className={secondaryButtonClass}>
              {photo ? "Change photo" : "Add a photo"}
            </button>
            {photo && (
              <form action={removeAction}>
                <button type="submit" disabled={removing} className={quietButtonClass}>
                  {removing ? "Removing…" : "Remove photo"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
      {error && <Alert ok={false}>{error}</Alert>}
      {saveState && !img && <Alert ok={saveState.ok}>{saveState.message}</Alert>}
      {removeState && !removeState.ok && <Alert ok={false}>{removeState.message}</Alert>}
    </div>
  );
}
