"use client";

import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actions";
import { decodePolyline, milesBetween, type LatLng } from "@/lib/geo";
import { Alert, buttonClass, inputClass, secondaryButtonClass } from "./ui";

// The family journey on a real map. Two parts:
//   JourneyMap    shows a saved journey: the road, how far the family has come, and a marker.
//   JourneyPicker lets a family admin choose the start and the destination by tapping the map
//                 or searching for a place, and works out the miles between them.
//
// The map is Leaflet (an open-source map library) with OpenStreetMap data. Three free public
// services are called from the browser, none of which need a key:
//   map pictures:  OpenStreetMap's own tiles (warmed a little in globals.css to sit on the oatmeal page)
//   place search:  OpenStreetMap's Nominatim
//   road distance: the OSRM demo router (driving roads). If it doesn't answer, the picker
//                  falls back to the straight-line distance, so the form always works.

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const HEART = "#b05a48";

function dot(color: string, size = 18) {
  return `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fffdf8;box-shadow:0 1px 4px rgb(28 27 26 / 0.35)"></span>`;
}
const FLAG = `<svg viewBox="0 0 24 28" width="24" height="28"><line x1="4" y1="27" x2="4" y2="3" stroke="#1c1b1a" stroke-width="2.5" stroke-linecap="round"/><path d="M4 3 L21 8 L4 14 Z" fill="#1c1b1a" stroke="#fffdf8" stroke-width="1"/></svg>`;

// ------------------------------------------------------------
// Showing a saved journey
// ------------------------------------------------------------
export function JourneyMap({ line, done, arrived }: { line: LatLng[]; done: LatLng[]; arrived: boolean }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current) return;
      // A quiet map: no scroll-wheel zoom, so scrolling the page never gets stuck on it.
      map = L.map(box.current, { scrollWheelZoom: false, attributionControl: true, zoomControl: true });
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
      L.polyline(line, { color: "#6b665e", weight: 3, dashArray: "2 8", lineCap: "round" }).addTo(map);
      L.polyline(done, { color: arrived ? "#4f6150" : HEART, weight: 5, lineCap: "round", lineJoin: "round" }).addTo(map);
      L.marker(line[0], { icon: L.divIcon({ html: dot("#1c1b1a", 12), className: "", iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(map);
      L.marker(line[line.length - 1], { icon: L.divIcon({ html: FLAG, className: "", iconSize: [24, 28], iconAnchor: [4, 27] }), interactive: false }).addTo(map);
      if (!arrived) {
        L.marker(done[done.length - 1], {
          icon: L.divIcon({ html: `<span class="journey-here">${dot(HEART, 20)}</span>`, className: "", iconSize: [26, 26], iconAnchor: [13, 13] }),
          interactive: false,
          zIndexOffset: 1000,
        }).addTo(map);
      }
      map.fitBounds(L.latLngBounds(line), { padding: [28, 28] });
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [line, done, arrived]);

  return (
    <div
      ref={box}
      role="img"
      aria-label="Map of the family journey, with the road travelled so far"
      className="isolate h-64 w-full overflow-hidden rounded-xl border border-divider bg-accent-100 sm:h-80"
    />
  );
}

// ------------------------------------------------------------
// Picking a new journey
// ------------------------------------------------------------
type Place = { at: LatLng; label: string };
type Route = { miles: number; kind: "road" | "straight"; polyline: string; line: LatLng[] };
type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

// A short name for a spot: the city or town when there is one.
async function nameOf(at: LatLng, signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${at[0]}&lon=${at[1]}`,
      { signal },
    );
    if (!res.ok) return null;
    const j = (await res.json()) as { name?: string; address?: Record<string, string> };
    const a = j.address ?? {};
    return a.city || a.town || a.village || a.hamlet || a.county || j.name || null;
  } catch {
    return null;
  }
}

async function findPlace(query: string): Promise<Place | null> {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`,
  );
  if (!res.ok) return null;
  const [hit] = (await res.json()) as { lat: string; lon: string; name?: string; display_name: string }[];
  if (!hit) return null;
  return { at: [Number(hit.lat), Number(hit.lon)], label: hit.name || hit.display_name.split(",")[0] };
}

// Road miles from the OSRM demo router, or the straight-line distance when it can't help.
async function routeBetween(a: LatLng, b: LatLng, signal: AbortSignal): Promise<Route> {
  const straight: Route = { miles: milesBetween(a, b), kind: "straight", polyline: "", line: [a, b] };
  try {
    const timeout = AbortSignal.timeout(6000);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=simplified&geometries=polyline`,
      { signal: AbortSignal.any([signal, timeout]) },
    );
    if (!res.ok) return straight;
    const j = (await res.json()) as { code: string; routes?: { distance: number; geometry: string }[] };
    const r = j.routes?.[0];
    if (j.code !== "Ok" || !r) return straight;
    const line = decodePolyline(r.geometry);
    if (line.length < 2) return straight;
    return { miles: r.distance / 1609.344, kind: "road", polyline: r.geometry, line };
  } catch {
    return straight;
  }
}

export function JourneyPicker({ action, today }: { action: FormAction; today: string }) {
  // After a successful save the page shows the new journey, so the picker starts over.
  const [state, formAction, pending] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.ok) clear();
    return result;
  }, null);
  const [start, setStart] = useState<Place | null>(null);
  const [end, setEnd] = useState<Place | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [working, setWorking] = useState(false);
  const [search, setSearch] = useState({ start: "", end: "" });
  const [searchError, setSearchError] = useState("");
  // What the form will save. They follow the map until you type in them yourself.
  const [title, setTitle] = useState("");
  const [miles, setMiles] = useState("");
  const typed = useRef({ title: false, miles: false });

  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layers = useRef<LayerGroup | null>(null);
  const leaflet = useRef<typeof import("leaflet") | null>(null);
  const [ready, setReady] = useState(false);
  // The map's click handler is created once, so it reads the newest places through this ref.
  const latest = useRef({ start, end });
  useEffect(() => {
    latest.current = { start, end };
  }, [start, end]);

  // Set one end of the journey, then look up a name for it.
  function place(which: "start" | "end", at: LatLng, label?: string) {
    const set = which === "start" ? setStart : setEnd;
    set({ at, label: label ?? (which === "start" ? "Start" : "Destination") });
    if (!label) {
      nameOf(at).then((name) => {
        if (name) set((p) => (p && p.at[0] === at[0] && p.at[1] === at[1] ? { at, label: name } : p));
      });
    }
  }

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current || map.current) return;
      leaflet.current = L;
      const m = L.map(box.current, { scrollWheelZoom: false }).setView([39.5, -98.35], 4);
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
      layers.current = L.layerGroup().addTo(m);
      // First tap sets the start, every tap after that sets (or moves) the destination.
      m.on("click", (e) => {
        const at: LatLng = [Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5))];
        place(latest.current.start ? "end" : "start", at);
      });
      map.current = m;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Both ends chosen: ask for the road between them.
  useEffect(() => {
    if (!start || !end) return;
    const stop = new AbortController();
    let live = true;
    (async () => {
      setWorking(true);
      const r = await routeBetween(start.at, end.at, stop.signal);
      if (!live) return;
      setRoute(r);
      setWorking(false);
    })();
    return () => {
      live = false;
      stop.abort();
    };
  }, [start, end]);

  // The form follows the map.
  useEffect(() => {
    if (!typed.current.title && start && end) setTitle(`${start.label} to ${end.label}`.slice(0, 60));
  }, [start, end]);
  useEffect(() => {
    if (!typed.current.miles && route) setMiles(String(Math.max(1, Math.round(route.miles))));
  }, [route]);

  // Redraw the markers and the line whenever something changes.
  useEffect(() => {
    const L = leaflet.current;
    const m = map.current;
    const g = layers.current;
    if (!ready || !L || !m || !g) return;
    g.clearLayers();
    const drag = (which: "start" | "end") => (e: { target: Marker }) => {
      const p = e.target.getLatLng();
      place(which, [Number(p.lat.toFixed(5)), Number(p.lng.toFixed(5))]);
    };
    if (start) {
      L.marker(start.at, { draggable: true, title: "Start (drag to move)", icon: L.divIcon({ html: dot("#1c1b1a", 20), className: "", iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .on("dragend", drag("start"))
        .addTo(g);
    }
    if (end) {
      L.marker(end.at, { draggable: true, title: "Destination (drag to move)", icon: L.divIcon({ html: dot(HEART, 20), className: "", iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .on("dragend", drag("end"))
        .addTo(g);
    }
    if (start && end) {
      const line = route && route.line.length >= 2 ? route.line : [start.at, end.at];
      L.polyline(line, { color: HEART, weight: 4, lineCap: "round", lineJoin: "round", dashArray: route?.kind === "road" ? undefined : "2 8" }).addTo(g);
      m.fitBounds(L.latLngBounds(line), { padding: [36, 36] });
    } else if (start) {
      m.setView(start.at, Math.max(m.getZoom(), 6));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, start, end, route]);

  async function runSearch(which: "start" | "end") {
    const q = search[which].trim();
    if (!q) return;
    setSearchError("");
    try {
      const hit = await findPlace(q);
      if (!hit) setSearchError(`Couldn't find "${q}". Try a city and state, or tap the map.`);
      else place(which, [Number(hit.at[0].toFixed(5)), Number(hit.at[1].toFixed(5))], hit.label);
    } catch {
      setSearchError("Search isn't answering right now. Tap the map instead.");
    }
  }

  function clear() {
    setStart(null);
    setEnd(null);
    setRoute(null);
    setSearch({ start: "", end: "" });
    typed.current = { title: false, miles: false };
    setTitle("");
    setMiles("");
    map.current?.setView([39.5, -98.35], 4);
  }

  const hint = !start
    ? "Tap the map where you start, or search for it."
    : !end
      ? "Now tap where you're going."
      : working
        ? "Measuring the road…"
        : route
          ? route.kind === "road"
            ? `${Math.round(route.miles).toLocaleString("en-US")} miles by road. Drag either dot to adjust.`
            : `${Math.round(route.miles).toLocaleString("en-US")} miles in a straight line (no road route found). Drag either dot to adjust.`
          : "";

  const searchBox = (which: "start" | "end", label: string, placeholder: string) => (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <span className="flex gap-2">
        <input
          type="search"
          value={search[which]}
          onChange={(e) => setSearch((s) => ({ ...s, [which]: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // search, don't submit the journey
              runSearch(which);
            }
          }}
          placeholder={placeholder}
          className={inputClass}
        />
        <button type="button" onClick={() => runSearch(which)} className={`${secondaryButtonClass} shrink-0`}>
          Find
        </button>
      </span>
    </label>
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {searchBox("start", "From", "e.g. Provo, Utah")}
        {searchBox("end", "To", "e.g. San Diego, California")}
      </div>
      {searchError && <Alert ok={false}>{searchError}</Alert>}

      <div
        ref={box}
        aria-label="Map. Tap to set the start, then the destination."
        className="isolate h-72 w-full overflow-hidden rounded-xl border border-divider bg-accent-100 sm:h-96"
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-muted text-pretty" aria-live="polite">
          {hint}
        </p>
        {start && (
          <button type="button" onClick={clear} className="min-h-11 rounded-full px-3 text-sm font-medium text-accent-700 press hover:bg-accent-100">
            Start over
          </button>
        )}
      </div>

      {/* What gets saved. The map fills these in; you can still change the name or the miles. */}
      <input type="hidden" name="start_lat" value={start?.at[0] ?? ""} />
      <input type="hidden" name="start_lng" value={start?.at[1] ?? ""} />
      <input type="hidden" name="end_lat" value={end?.at[0] ?? ""} />
      <input type="hidden" name="end_lng" value={end?.at[1] ?? ""} />
      <input type="hidden" name="route_polyline" value={start && end && route ? route.polyline : ""} />

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Name</span>
          <input
            type="text"
            name="title"
            required
            minLength={2}
            maxLength={60}
            value={title}
            onChange={(e) => {
              typed.current.title = true;
              setTitle(e.target.value);
            }}
            placeholder="e.g. Provo to San Diego"
            className={inputClass}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Miles</span>
          <input
            type="number"
            name="target_miles"
            required
            min={1}
            max={100000}
            step={1}
            inputMode="numeric"
            value={miles}
            onChange={(e) => {
              typed.current.miles = true;
              setMiles(e.target.value);
            }}
            placeholder="750"
            className={inputClass}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Counting from</span>
          <input type="date" name="start_date" required max={today} defaultValue={today} className={inputClass} />
        </label>
        <button type="submit" disabled={pending || working} className={buttonClass}>
          {pending ? "Saving…" : "Start journey"}
        </button>
      </div>
      {state && <Alert ok={state.ok}>{state.message}</Alert>}
    </form>
  );
}
