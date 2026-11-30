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
