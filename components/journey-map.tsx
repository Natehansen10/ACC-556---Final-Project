"use client";

import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actions";
import { decodePolyline, drawable, greatCircle, milesBetween, type LatLng } from "@/lib/geo";
import { FinishFields } from "./prize-forms";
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
//   road distance: the OSRM demo router (driving roads). With no road all the way (an ocean,
//                  a pole) or no answer, the journey goes straight across the globe instead.

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const HEART = "#b05a48";
type Place = { at: LatLng; label: string };

function dot(color: string, size = 18) {
  return `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fffdf8;box-shadow:0 1px 4px rgb(28 27 26 / 0.35)"></span>`;
}
// The family's marker while it is over water: a small boat.
const BOAT = `<svg viewBox="0 0 36 32" width="36" height="32"><path d="M17 3 L17 20 L6 20 Z" fill="#fffdf8" stroke="#1c1b1a" stroke-width="1.5" stroke-linejoin="round"/><path d="M19 7 L19 20 L28 20 Z" fill="${HEART}" stroke="#1c1b1a" stroke-width="1.5" stroke-linejoin="round"/><path d="M3 22 H33 L28 29 H8 Z" fill="#1c1b1a"/></svg>`;

// The family's marker while it is on land: a small car.
const CAR = `<svg viewBox="0 0 40 26" width="40" height="26"><path d="M4 16 L8 8 C9 6 10 5.5 12 5.5 H25 C27 5.5 28 6 29.5 8 L33 13 L36 14 C37.5 14.5 38 15.5 38 17 V19 H2 V18 C2 17 3 16 4 16 Z" fill="${HEART}" stroke="#1c1b1a" stroke-width="1.5" stroke-linejoin="round"/><path d="M11 8.5 H18 V13 H8.5 Z M20.5 8.5 H26 L29.5 13 H20.5 Z" fill="#fffdf8" stroke="#1c1b1a" stroke-width="1"/><circle cx="11" cy="19.5" r="4" fill="#1c1b1a" stroke="#fffdf8" stroke-width="1.2"/><circle cx="29" cy="19.5" r="4" fill="#1c1b1a" stroke="#fffdf8" stroke-width="1.2"/></svg>`;

// Is this spot on land? Asks OpenStreetMap what country it is in: the open ocean has none.
// No answer (offline, or the service is busy) counts as "don't know".
async function onLand(at: LatLng, signal: AbortSignal): Promise<boolean | null> {
  try {
    const lng = ((((at[1] + 180) % 360) + 360) % 360) - 180; // back to -180..180
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${at[0].toFixed(4)}&lon=${lng.toFixed(4)}`,
      { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) },
    );
    if (!res.ok) return null;
    const j = (await res.json()) as { error?: string; address?: { country?: string } };
    if (j.error) return false;
    return Boolean(j.address?.country);
  } catch {
    return null;
  }
}

// Where the journeys start unless you move it, and a few places worth walking to.
const PROVO: Place = { at: [40.2338, -111.6585], label: "Provo" };
const SUGGESTED: { label: string; short: string; at: LatLng }[] = [
  { label: "Hawaii", short: "Hawaii", at: [21.3069, -157.8583] },
  { label: "Walt Disney World, Florida", short: "Disney World", at: [28.3772, -81.5707] },
  { label: "New York City", short: "New York", at: [40.7128, -74.006] },
  { label: "Antarctica", short: "Antarctica", at: [-77.8419, 166.6863] },
  { label: "The North Pole", short: "the North Pole", at: [90, 0] },
  { label: "Sydney, Australia", short: "Sydney", at: [-33.8688, 151.2093] },
  { label: "Anchorage, Alaska", short: "Anchorage", at: [61.2181, -149.9003] },
  { label: "Disneyland, California", short: "Disneyland", at: [33.8121, -117.919] },
];

const FLAG = `<svg viewBox="0 0 24 28" width="24" height="28"><line x1="4" y1="27" x2="4" y2="3" stroke="#1c1b1a" stroke-width="2.5" stroke-linecap="round"/><path d="M4 3 L21 8 L4 14 Z" fill="#1c1b1a" stroke="#fffdf8" stroke-width="1"/></svg>`;

// ------------------------------------------------------------
// Showing a saved journey
// ------------------------------------------------------------
export function JourneyMap({
  line,
  done,
  arrived,
  bySea,
  eta,
}: {
  line: LatLng[];
  done: LatLng[];
  arrived: boolean;
  eta: string | null; // shown when you point at (or tap) the car or boat
  bySea: boolean; // no road: the journey goes straight across the globe
}) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: LeafletMap | undefined;
    let cancelled = false;
    const stop = new AbortController();
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current) return;
      const all = drawable(line);
      const travelled = drawable(done);
      // The mouse wheel zooms while the pointer is over the map. worldCopyJump keeps a line
      // that crosses the Pacific in one piece.
      map = L.map(box.current, { scrollWheelZoom: true, worldCopyJump: false, minZoom: 1 });
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
      L.polyline(all, { color: "#6b665e", weight: 3, dashArray: "2 8", lineCap: "round" }).addTo(map);
      L.polyline(travelled, { color: arrived ? "#4f6150" : HEART, weight: 5, lineCap: "round", lineJoin: "round" }).addTo(map);
      L.marker(all[0], { icon: L.divIcon({ html: dot("#1c1b1a", 12), className: "", iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(map);
      L.marker(all[all.length - 1], { icon: L.divIcon({ html: FLAG, className: "", iconSize: [24, 28], iconAnchor: [4, 27] }), interactive: false }).addTo(map);
      if (!arrived) {
        // A car on land, a boat on the water. A journey that follows a road is always on land.
        // One that goes straight across the globe starts as a boat, then OpenStreetMap is asked
        // whether the family is still over land (say, between Provo and the coast).
        const here = travelled[travelled.length - 1];
        // The car is drawn facing east. Heading west (the destination is to the left), turn it around.
        const west = all[all.length - 1][1] < all[0][1];
        const car = L.divIcon({ html: `<span class="journey-car"><span style="display:block${west ? ";transform:scaleX(-1)" : ""}">${CAR}</span></span>`, className: "", iconSize: [40, 26], iconAnchor: [20, 22] });
        const boat = L.divIcon({ html: `<span class="journey-boat">${BOAT}</span>`, className: "", iconSize: [36, 32], iconAnchor: [18, 26] });
        const marker = L.marker(here, { icon: bySea ? boat : car, interactive: Boolean(eta), keyboard: false, zIndexOffset: 1000 }).addTo(map);
        // Point at the car or boat (or tap it) to see how long is left at the family's pace.
        if (eta) marker.bindTooltip(eta, { direction: "top", offset: [0, -24], className: "journey-tip" });
        if (bySea) {
          onLand(done[done.length - 1], stop.signal).then((land) => {
            if (land && !cancelled) marker.setIcon(car);
          });
        }
      }
      map.fitBounds(L.latLngBounds(all), { padding: [28, 28] });
    })();
    return () => {
      cancelled = true;
      stop.abort();
      map?.remove();
    };
  }, [line, done, arrived, bySea, eta]);

  return (
    <div
      ref={box}
      role="img"
      aria-label="Map of the family journey, with the part travelled so far"
      className="isolate h-64 w-full overflow-hidden rounded-xl border border-divider bg-accent-100 sm:h-80"
    />
  );
}

// ------------------------------------------------------------
// Picking a new journey
// ------------------------------------------------------------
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

// Road miles from the OSRM demo router when there is a road all the way. When there isn't
// (an ocean in between, a pole, or the router is down), the journey goes "as the crow flies":
// the shortest line over the globe, drawn as a curve.
// The router quietly moves each end to the nearest road it knows. If it had to move an end more
// than 5 km, or its road comes out shorter than the straight line, its answer is for somewhere
// else, so it is ignored.
async function routeBetween(a: LatLng, b: LatLng, signal: AbortSignal): Promise<Route> {
  const direct: Route = { miles: milesBetween(a, b), kind: "straight", polyline: "", line: greatCircle(a, b) };
  if (Math.abs(b[0]) > 84 || Math.abs(a[0]) > 84) return direct; // no roads at the poles
  try {
    const timeout = AbortSignal.timeout(6000);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=simplified&geometries=polyline`,
      { signal: AbortSignal.any([signal, timeout]) },
    );
    if (!res.ok) return direct;
    const j = (await res.json()) as {
      code: string;
      routes?: { distance: number; geometry: string }[];
      waypoints?: { distance: number }[];
    };
    const r = j.routes?.[0];
    if (j.code !== "Ok" || !r) return direct;
    if ((j.waypoints ?? []).some((w) => w.distance > 5000)) return direct;
    const miles = r.distance / 1609.344;
    if (miles < direct.miles * 0.98) return direct;
    const line = decodePolyline(r.geometry);
    if (line.length < 2) return direct;
    return { miles, kind: "road", polyline: r.geometry, line };
  } catch {
    return direct;
  }
}

export function JourneyPicker({ action, today }: { action: FormAction; today: string }) {
  // After a successful save the page shows the new journey, so the picker starts over.
  const [state, formAction, pending] = useActionState(async (prev: ActionState, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.ok) clear();
    return result;
  }, null);
  const [start, setStart] = useState<Place | null>(PROVO);
  const [end, setEnd] = useState<Place | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [working, setWorking] = useState(false);
  const [search, setSearch] = useState({ start: "", end: "" });
  const [pick, setPick] = useState(""); // the chosen suggestion's label, "other", or "" for none yet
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
      // Opens on Provo. The mouse wheel zooms while the pointer is over the map.
      const m = L.map(box.current, { scrollWheelZoom: true, minZoom: 1 }).setView(PROVO.at, 6);
      L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
      layers.current = L.layerGroup().addTo(m);
      // A tap sets (or moves) the destination. With no start it sets the start first.
      m.on("click", (e) => {
        const w = e.latlng.wrap(); // a tap on a repeated copy of the world is still a real longitude
        const at: LatLng = [Number(w.lat.toFixed(5)), Number(w.lng.toFixed(5))];
        const which = latest.current.start ? "end" : "start";
        if (which === "end") setPick("other");
        place(which, at);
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
      const p = e.target.getLatLng().wrap();
      if (which === "end") setPick("other");
      place(which, [Number(p.lat.toFixed(5)), Number(p.lng.toFixed(5))]);
    };
    if (start) {
      L.marker(drawable([start.at])[0], { draggable: true, title: "Start (drag to move)", icon: L.divIcon({ html: dot("#1c1b1a", 20), className: "", iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .on("dragend", drag("start"))
        .addTo(g);
    }
    if (end) {
      L.marker(drawable([end.at])[0], { draggable: true, title: "Destination (drag to move)", icon: L.divIcon({ html: dot(HEART, 20), className: "", iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .on("dragend", drag("end"))
        .addTo(g);
    }
    if (start && end) {
      const line = drawable(route && route.line.length >= 2 ? route.line : greatCircle(start.at, end.at));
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
      if (hit && which === "end") setPick("other");
    } catch {
      setSearchError("Search isn't answering right now. Tap the map instead.");
    }
  }

  function clear() {
    setStart(PROVO);
    setEnd(null);
    setRoute(null);
    setPick("");
    setSearch({ start: "", end: "" });
    typed.current = { title: false, miles: false };
    setTitle("");
    setMiles("");
    map.current?.setView(PROVO.at, 6);
  }

  const hint = !start
    ? "Tap the map where you start, or search for it."
    : !end
      ? "Pick where you're going from the list, or tap the map."
      : working
        ? "Measuring…"
        : route
          ? route.kind === "road"
            ? `${Math.round(route.miles).toLocaleString("en-US")} miles by road. Drag either dot to adjust.`
            : `${Math.round(route.miles).toLocaleString("en-US")} miles as the crow flies (no road all the way, so it goes straight across). Drag either dot to adjust.`
          : "";

  function choose(value: string) {
    setPick(value);
    const hit = SUGGESTED.find((d) => d.label === value);
    if (hit) {
      typed.current = { title: false, miles: false };
      place("end", hit.at, hit.short);
    }
  }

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
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">To</span>
          <select value={pick} onChange={(e) => choose(e.target.value)} className={inputClass}>
            <option value="" disabled>
              Pick a destination
            </option>
            {SUGGESTED.map((d) => (
              <option key={d.label} value={d.label}>
                {d.label}
              </option>
            ))}
            <option value="other">Somewhere else…</option>
          </select>
        </label>
        {pick === "other" && searchBox("end", "Search for a place", "e.g. Paris, France")}
      </div>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent-700 select-none hover:text-accent-900">
          Starting from {start?.label ?? "…"}. Change
        </summary>
        <div className="mt-1 sm:max-w-md">{searchBox("start", "From", "e.g. Provo, Utah")}</div>
      </details>
      {searchError && <Alert ok={false}>{searchError}</Alert>}

      <div
        ref={box}
        aria-label="Map. Tap to set the destination."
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

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem] sm:items-end">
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
            placeholder="e.g. Provo to Hawaii"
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
      </div>
      {/* Optional: a finish date and a reward for making it in time (sql/23). */}
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
        <FinishFields minDate={today} />
        <button type="submit" disabled={pending || working} className={buttonClass}>
          {pending ? "Saving…" : "Add journey"}
        </button>
      </div>
      {state && <Alert ok={state.ok}>{state.message}</Alert>}
    </form>
  );
}
