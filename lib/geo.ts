// Small map helpers shared by the server (journey card) and the browser (journey picker).
// Points are [latitude, longitude] in degrees.

export type LatLng = [number, number];

const EARTH_MILES = 3958.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

// Straight-line ("as the crow flies") distance in miles: the haversine formula.
export function milesBetween(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.sqrt(h));
}

// Routes travel as "encoded polylines" (Google's format, also what Strava sends): each point is
// stored as the difference from the one before, packed into text. decodePolyline unpacks it.
export function decodePolyline(encoded: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  while (i < encoded.length) {
    for (const which of [0, 1]) {
      let shift = 0;
      let result = 0;
      let byte: number;
      do {
        byte = encoded.charCodeAt(i++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && i < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta;
      else lng += delta;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

// The first part of a line, up to a fraction f (0..1) of its length. The last point returned
// is exactly where "f of the way" falls, so a marker can sit there.
export function partOfLine(line: LatLng[], f: number): LatLng[] {
  if (line.length < 2) return line;
  const lengths = line.slice(1).map((p, i) => milesBetween(line[i], p));
  let left = Math.min(Math.max(f, 0), 1) * lengths.reduce((a, b) => a + b, 0);
  const done: LatLng[] = [line[0]];
  for (let i = 0; i < lengths.length; i++) {
    if (left >= lengths[i]) {
      left -= lengths[i];
      done.push(line[i + 1]);
    } else {
      const k = lengths[i] > 0 ? left / lengths[i] : 0;
      done.push([line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]);
      break;
    }
  }
  return done;
}

// The shortest path over the globe between two points (a "great circle"), as a list of points.
// This is the line for a journey with no road: across an ocean, or to a pole.
// Longitudes are kept continuous (they may run past -180 or 180) so a line that crosses the
// Pacific is drawn across it, not the long way around the map.
export function greatCircle(a: LatLng, b: LatLng, steps = 96): LatLng[] {
  const toXyz = ([lat, lng]: LatLng) => {
    const la = rad(lat);
    const ln = rad(lng);
    return [Math.cos(la) * Math.cos(ln), Math.cos(la) * Math.sin(ln), Math.sin(la)];
  };
  const p = toXyz(a);
  const q = toXyz(b);
  const angle = Math.acos(Math.min(1, Math.max(-1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (angle < 1e-9) return [a, b];
  const out: LatLng[] = [];
  let prevLng = a[1];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const k1 = Math.sin((1 - t) * angle) / Math.sin(angle);
    const k2 = Math.sin(t * angle) / Math.sin(angle);
    const x = k1 * p[0] + k2 * q[0];
    const y = k1 * p[1] + k2 * q[1];
    const z = k1 * p[2] + k2 * q[2];
    const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI;
    let lng = (Math.atan2(y, x) * 180) / Math.PI;
    // At a pole every longitude is the same place: keep the one we were on.
    if (Math.abs(lat) > 89.999) lng = prevLng;
    while (lng - prevLng > 180) lng -= 360;
    while (lng - prevLng < -180) lng += 360;
    prevLng = lng;
    out.push([lat, lng]);
  }
  return out;
}

// Web maps (Mercator) can't draw the poles: they stop near 85 degrees. Clamp for drawing only.
export function drawable(line: LatLng[]): LatLng[] {
  return line.map(([lat, lng]) => [Math.max(-84.5, Math.min(84.5, lat)), lng]);
}

// A route with its two ends cut off, for showing on a map. A workout usually starts and ends
// at someone's door, so nothing near either end is ever sent to the browser.
// The cut is a circle, not a length of road: the line starts at the first point that is more
// than `miles` away (in a straight line) from BOTH the start and the finish, and stops at the
// last such point. A winding street can't bring the drawn line back near the door that way.
// NULL = too little is left outside the circles to be worth a map.
export function trimEnds(line: LatLng[], miles: number): LatLng[] | null {
  if (line.length < 2) return null;
  const start = line[0];
  const finish = line[line.length - 1];
  const clear = (p: LatLng) => milesBetween(p, start) > miles && milesBetween(p, finish) > miles;
  const first = line.findIndex(clear);
  if (first === -1) return null;
  const last = line.findLastIndex(clear);
  const kept = line.slice(first, last + 1);
  const length = kept.slice(1).reduce((sum, p, i) => sum + milesBetween(kept[i], p), 0);
  return kept.length >= 2 && length >= miles * 2 ? kept : null;
}
