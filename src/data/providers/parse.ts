import type { AircraftState, FeedSnapshot, PositionSource } from "../model";

type Json = Record<string, unknown>;

/** ICAO 24-bit address; "~" marks non-ICAO (TIS-B) track ids. */
export const HEX_RE = /^~?[0-9a-f]{6}$/;

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const str = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t.length ? t : undefined;
};

function sourceFromReadsbType(type: unknown, mlat: unknown, tisb: unknown): PositionSource {
  const t = typeof type === "string" ? type : "";
  if (t === "mlat" || (Array.isArray(mlat) && mlat.includes("lat"))) return "mlat";
  if (t.startsWith("tisb") || (Array.isArray(tisb) && tisb.includes("lat"))) return "tisb";
  if (t.startsWith("adsr")) return "adsr";
  if (t.startsWith("adsb")) return "adsb";
  if (t === "adsc") return "adsc";
  if (t === "mode_s") return "modes";
  return t ? "other" : "adsb";
}

/**
 * Parses the readsb / ADSBExchange-v2 JSON format used by adsb.lol,
 * airplanes.live and adsb.fi. Positions are timed against the local clock
 * (receivedAt - seen_pos) so a skewed client clock cannot break extrapolation.
 */
export function parseReadsb(json: unknown, provider: string, receivedAt: number): FeedSnapshot {
  const root = (json ?? {}) as Json;
  const list = (Array.isArray(root.ac) ? root.ac : Array.isArray(root.aircraft) ? root.aircraft : []) as Json[];
  const aircraft: AircraftState[] = [];
  for (const a of list) {
    const parsed = parseReadsbAircraft(a, provider, receivedAt);
    if (parsed) aircraft.push(parsed);
  }
  return { aircraft, receivedAt };
}

export function parseReadsbAircraft(a: Json, provider: string, receivedAt: number): AircraftState | undefined {
  const hex = str(a.hex)?.toLowerCase();
  if (!hex || !HEX_RE.test(hex)) return undefined;

  let lat = num(a.lat);
  let lon = num(a.lon);
  let seenPos = num(a.seen_pos);
  if ((lat === undefined || lon === undefined) && a.lastPosition && typeof a.lastPosition === "object") {
    const lp = a.lastPosition as Json;
    lat = num(lp.lat);
    lon = num(lp.lon);
    seenPos = num(lp.seen_pos);
  }
  if (lat === undefined || lon === undefined) return undefined;
  if (seenPos !== undefined && seenPos > 90) return undefined; // too stale to draw

  const altBaroRaw = a.alt_baro;
  const onGround = altBaroRaw === "ground" || a.ground === true;
  const altBaroFt = onGround ? undefined : num(altBaroRaw);

  const squawk = str(a.squawk);
  return {
    hex,
    callsign: str(a.flight)?.toUpperCase(),
    registration: str(a.r),
    typeCode: str(a.t)?.toUpperCase(),
    typeDesc: str(a.desc),
    operator: str(a.ownOp),
    year: str(a.year) ?? (num(a.year) !== undefined ? String(a.year) : undefined),
    category: str(a.category)?.toUpperCase(),
    lat,
    lon,
    posTime: receivedAt - (seenPos ?? num(a.seen) ?? 0) * 1000,
    onGround,
    altBaroFt,
    altGeomFt: num(a.alt_geom),
    gsKt: num(a.gs),
    track: num(a.track) ?? num(a.true_heading),
    trackRate: num(a.track_rate),
    roll: num(a.roll),
    baroRateFpm: num(a.baro_rate),
    geomRateFpm: num(a.geom_rate),
    squawk,
    emergency: str(a.emergency),
    iasKt: num(a.ias),
    tasKt: num(a.tas),
    mach: num(a.mach),
    oatC: num(a.oat),
    windDir: num(a.wd),
    windKt: num(a.ws),
    navAltFt: num(a.nav_altitude_mcp) ?? num(a.nav_altitude_fms),
    navHeading: num(a.nav_heading),
    navQnh: num(a.nav_qnh),
    trueHeading: num(a.true_heading),
    source: sourceFromReadsbType(a.type, a.mlat, a.tisb),
    dbFlags: num(a.dbFlags),
    rssi: num(a.rssi),
    messages: num(a.messages),
    provider,
  };
}

// OpenSky "extended" category numbers → ADS-B emitter categories.
const OPENSKY_CATEGORY: Record<number, string> = {
  2: "A1", 3: "A2", 4: "A3", 5: "A4", 6: "A5", 7: "A6", 8: "A7",
  9: "B1", 10: "B2", 11: "B3", 12: "B4", 14: "B6", 15: "B7",
  16: "C1", 17: "C2", 18: "C3", 19: "C4", 20: "C5",
};
const M_TO_FT = 1 / 0.3048;
const MS_TO_KT = 1 / 0.514444;
const MS_TO_FPM = 196.850394;

/** Parses OpenSky's /states/all response (state vectors as arrays). */
export function parseOpenSky(json: unknown, receivedAt: number): FeedSnapshot {
  const root = (json ?? {}) as Json;
  const time = num(root.time) ?? receivedAt / 1000;
  const states = Array.isArray(root.states) ? (root.states as unknown[][]) : [];
  const aircraft: AircraftState[] = [];
  for (const s of states) {
    if (!Array.isArray(s)) continue;
    const hex = str(s[0])?.toLowerCase();
    if (!hex || !HEX_RE.test(hex)) continue;
    const lon = num(s[5]);
    const lat = num(s[6]);
    if (lat === undefined || lon === undefined) continue;
    const timePos = num(s[3]) ?? num(s[4]) ?? time;
    const age = Math.max(0, time - timePos);
    if (age > 90) continue;
    const baroM = num(s[7]);
    const geoM = num(s[13]);
    const vel = num(s[9]);
    const vr = num(s[11]);
    const posSrc = num(s[16]);
    const cat = num(s[17]);
    aircraft.push({
      hex,
      callsign: str(s[1])?.toUpperCase(),
      originCountry: str(s[2]),
      lat,
      lon,
      posTime: receivedAt - age * 1000,
      onGround: s[8] === true,
      altBaroFt: baroM !== undefined ? baroM * M_TO_FT : undefined,
      altGeomFt: geoM !== undefined ? geoM * M_TO_FT : undefined,
      gsKt: vel !== undefined ? vel * MS_TO_KT : undefined,
      track: num(s[10]),
      baroRateFpm: vr !== undefined ? vr * MS_TO_FPM : undefined,
      squawk: str(s[14]),
      category: cat !== undefined ? OPENSKY_CATEGORY[cat] : undefined,
      source: posSrc === 2 ? "mlat" : posSrc === 3 ? "flarm" : posSrc === 1 ? "other" : "adsb",
      provider: "opensky",
    });
  }
  return { aircraft, receivedAt };
}
