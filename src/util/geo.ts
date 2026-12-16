// Spherical-earth helpers. Errors vs. WGS84 stay well below 0.5 %, which is
// far inside the uncertainty of an extrapolated ADS-B position.
export const EARTH_RADIUS_M = 6_371_008.8;
export const NM_TO_M = 1852;
export const FT_TO_M = 0.3048;
export const KT_TO_MS = 0.514444;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

export function normalizeLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b in degrees (0 = north, clockwise). */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lon - a.lon);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Point reached after travelling distanceM along bearing from start. */
export function destinationPoint(start: LatLon, bearing: number, distM: number): LatLon {
  const δ = distM / EARTH_RADIUS_M;
  const θ = toRad(bearing);
  const φ1 = toRad(start.lat);
  const λ1 = toRad(start.lon);
  const sinφ2 = Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ);
  const φ2 = Math.asin(Math.max(-1, Math.min(1, sinφ2)));
  const y = Math.sin(θ) * Math.sin(δ) * Math.cos(φ1);
  const x = Math.cos(δ) - Math.sin(φ1) * sinφ2;
  return { lat: toDeg(φ2), lon: normalizeLon(toDeg(λ1 + Math.atan2(y, x))) };
}

/** n+1 points along the great circle from a to b (inclusive). */
export function greatCirclePoints(a: LatLon, b: LatLon, n = 64): LatLon[] {
  const φ1 = toRad(a.lat), λ1 = toRad(a.lon);
  const φ2 = toRad(b.lat), λ2 = toRad(b.lon);
  const d = distanceM(a, b) / EARTH_RADIUS_M;
  if (d < 1e-9) return [a, b];
  const out: LatLon[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    out.push({ lat: toDeg(Math.atan2(z, Math.hypot(x, y))), lon: toDeg(Math.atan2(y, x)) });
  }
  return out;
}

/**
 * Where a point sits relative to the great circle a→b:
 * along = distance from a projected onto the route, cross = distance off it.
 */
export function routeProjection(a: LatLon, b: LatLon, p: LatLon): { alongM: number; crossM: number } {
  const δ13 = distanceM(a, p) / EARTH_RADIUS_M;
  const θ13 = toRad(bearingDeg(a, p));
  const θ12 = toRad(bearingDeg(a, b));
  const δxt = Math.asin(Math.max(-1, Math.min(1, Math.sin(δ13) * Math.sin(θ13 - θ12))));
  const δat = Math.acos(Math.max(-1, Math.min(1, Math.cos(δ13) / Math.cos(δxt))));
  const sign = Math.cos(θ13 - θ12) < 0 ? -1 : 1;
  return { alongM: sign * δat * EARTH_RADIUS_M, crossM: Math.abs(δxt) * EARTH_RADIUS_M };
}

/** Bounding box of a circle, clamped to valid coordinates. */
export function circleBounds(c: LatLon, radiusM: number) {
  const dLat = toDeg(radiusM / EARTH_RADIUS_M);
  const cosLat = Math.max(0.05, Math.cos(toRad(c.lat)));
  const dLon = Math.min(180, dLat / cosLat);
  return {
    lamin: Math.max(-90, c.lat - dLat),
    lamax: Math.min(90, c.lat + dLat),
    lomin: Math.max(-180, c.lon - dLon),
    lomax: Math.min(180, c.lon + dLon),
  };
}

/** Smallest signed difference b - a between two angles in degrees. */
export function angleDiff(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}
