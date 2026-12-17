// Look-ups that turn a bare ICAO address and callsign into an aircraft,
// a route and a photo. Every source is optional: failures fall through to the
// next source, results (including "nothing found") are cached.
import { HttpError } from "./providers/index";
import { fetchVia } from "./proxy";

export interface AircraftDetails {
  registration?: string;
  typeCode?: string;
  typeName?: string; // exact variant, e.g. "A320 214"
  manufacturer?: string;
  owner?: string;
  ownerCountry?: string;
  ownerCountryIso?: string;
  operatorCode?: string;
  source: string;
}

export interface AirportInfo {
  icao?: string;
  iata?: string;
  name: string;
  city?: string;
  country?: string;
  countryIso?: string;
  lat: number;
  lon: number;
  elevFt?: number;
}

export interface RouteInfo {
  airline?: { name: string; icao?: string; iata?: string; country?: string; countryIso?: string };
  flightNumberIata?: string;
  origin: AirportInfo;
  destination: AirportInfo;
  source: string;
}

export interface PhotoInfo {
  thumb: string;
  large?: string;
  link: string;
  photographer?: string;
  width?: number;
  height?: number;
  source: string;
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
/** Only plain https URLs from third parties end up in links and images. */
const httpsUrl = (v: unknown) => {
  const s = str(v);
  if (!s) return undefined;
  try {
    return new URL(s).protocol === "https:" ? s : undefined;
  } catch {
    return undefined;
  }
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);

// ---------------------------------------------------------------- caching

const MEM = new Map<string, { t: number; v: unknown }>();
const INFLIGHT = new Map<string, Promise<unknown>>();
const PREFIX = "ft:v1:";

function readCache<T>(key: string, ttlMs: number): { hit: boolean; value?: T } {
  const now = Date.now();
  const mem = MEM.get(key);
  if (mem && now - mem.t < ttlMs) return { hit: true, value: mem.v as T };
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw) as { t: number; v: T };
      if (now - parsed.t < ttlMs) {
        MEM.set(key, parsed);
        return { hit: true, value: parsed.v };
      }
    }
  } catch {
    /* storage unavailable or corrupt: treat as miss */
  }
  return { hit: false };
}

function writeCache(key: string, value: unknown) {
  const entry = { t: Date.now(), v: value };
  MEM.set(key, entry);
  try {
    globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    pruneStorage();
  }
}

function pruneStorage() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    keys.forEach((k) => ls.removeItem(k));
  } catch {
    /* ignore */
  }
}

/** Cached, de-duplicated lookup. A thrown error is not cached; undefined is. */
async function cached<T>(key: string, ttlMs: number, negTtlMs: number, load: () => Promise<T | undefined>): Promise<T | undefined> {
  const c = readCache<T | null>(key, ttlMs);
  if (c.hit) {
    if (c.value !== null) return c.value as T;
    const neg = readCache<null>(key, negTtlMs);
    if (neg.hit) return undefined;
  }
  const running = INFLIGHT.get(key) as Promise<T | undefined> | undefined;
  if (running) return running;
  const p = load()
    .then((v) => {
      writeCache(key, v ?? null);
      return v;
    })
    .finally(() => INFLIGHT.delete(key));
  INFLIGHT.set(key, p);
  return p;
}

// Hosts that failed at the network level (CORS, DNS, offline) are skipped
// for a while instead of being hammered on every click.
const hostDownUntil = new Map<string, number>();

async function fetchJson(url: string, signal?: AbortSignal): Promise<Json | undefined> {
  const host = new URL(url).host;
  if ((hostDownUntil.get(host) ?? 0) > Date.now()) throw new Error(`${host} vorübergehend nicht erreichbar`);
  const timeout = AbortSignal.timeout(10_000);
  const sig = signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetchVia(url, { signal: sig, headers: { Accept: "application/json" } });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError" && signal?.aborted)) {
      hostDownUntil.set(host, Date.now() + 120_000);
    }
    throw e;
  }
  if (res.status === 404) return undefined;
  if (!res.ok) throw new HttpError(res.status, url);
  return (await res.json()) as Json;
}

// ---------------------------------------------------------------- parsers

export function parseAdsbdbAircraft(json: Json | undefined): AircraftDetails | undefined {
  const a = (json?.response as Json | undefined)?.aircraft as Json | undefined;
  if (!a || typeof a !== "object") return undefined;
  return {
    registration: str(a.registration),
    typeCode: str(a.icao_type)?.toUpperCase(),
    typeName: str(a.type),
    manufacturer: str(a.manufacturer),
    owner: str(a.registered_owner),
    ownerCountry: str(a.registered_owner_country_name),
    ownerCountryIso: str(a.registered_owner_country_iso_name),
    operatorCode: str(a.registered_owner_operator_flag_code),
    source: "adsbdb",
  };
}

function parseAdsbdbAirport(a: unknown): AirportInfo | undefined {
  if (!a || typeof a !== "object") return undefined;
  const o = a as Json;
  const lat = num(o.latitude);
  const lon = num(o.longitude);
  const name = str(o.name);
  if (lat === undefined || lon === undefined || !name) return undefined;
  return {
    icao: str(o.icao_code),
    iata: str(o.iata_code),
    name,
    city: str(o.municipality),
    country: str(o.country_name),
    countryIso: str(o.country_iso_name),
    lat,
    lon,
    elevFt: num(o.elevation),
  };
}

export function parseAdsbdbRoute(json: Json | undefined): RouteInfo | undefined {
  const r = (json?.response as Json | undefined)?.flightroute as Json | undefined;
  if (!r || typeof r !== "object") return undefined;
  const origin = parseAdsbdbAirport(r.origin);
  const destination = parseAdsbdbAirport(r.destination);
  if (!origin || !destination) return undefined;
  const al = r.airline as Json | undefined;
  return {
    airline: al && str(al.name)
      ? { name: str(al.name)!, icao: str(al.icao), iata: str(al.iata), country: str(al.country), countryIso: str(al.country_iso) }
      : undefined,
    flightNumberIata: str(r.callsign_iata),
    origin,
    destination,
    source: "adsbdb",
  };
}

export function parseHexdbAircraft(json: Json | undefined): AircraftDetails | undefined {
  if (!json || !str(json.ModeS)) return undefined;
  return {
    registration: str(json.Registration),
    typeCode: str(json.ICAOTypeCode)?.toUpperCase(),
    typeName: str(json.Type),
    manufacturer: str(json.Manufacturer),
    owner: str(json.RegisteredOwners),
    operatorCode: str(json.OperatorFlagCode),
    source: "hexdb",
  };
}

export function parsePlanespotters(json: Json | undefined): PhotoInfo | undefined {
  const photos = json?.photos;
  if (!Array.isArray(photos) || !photos.length) return undefined;
  const p = photos[0] as Json;
  const thumb = p.thumbnail as Json | undefined;
  const large = p.thumbnail_large as Json | undefined;
  const src = httpsUrl(large?.src) ?? httpsUrl(thumb?.src);
  const link = httpsUrl(p.link);
  if (!src || !link) return undefined;
  const size = (large?.size ?? thumb?.size) as Json | undefined;
  return {
    thumb: httpsUrl(thumb?.src) ?? src,
    large: httpsUrl(large?.src),
    link,
    photographer: str(p.photographer),
    width: num(size?.width),
    height: num(size?.height),
    source: "planespotters.net",
  };
}

// ---------------------------------------------------------------- public API

const DAY = 86_400_000;
const HOUR = 3_600_000;

export async function fetchAircraftDetails(hex: string, signal?: AbortSignal): Promise<AircraftDetails | undefined> {
  if (!/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  const h = hex.toUpperCase();
  return cached(`ac:${h}`, 14 * DAY, 6 * HOUR, async () => {
    let incomplete = false;
    try {
      const a = parseAdsbdbAircraft(await fetchJson(`https://api.adsbdb.com/v0/aircraft/${h}`, signal));
      if (a) return a;
    } catch {
      incomplete = true; // fall through to hexdb
    }
    const b = parseHexdbAircraft(await fetchJson(`https://hexdb.io/api/v1/aircraft/${h}`, signal));
    // "Not found" is only cached when every source actually answered.
    if (!b && incomplete) throw new Error("Flugzeugdaten unvollständig");
    return b;
  });
}

async function hexdbAirport(icao: string, signal?: AbortSignal): Promise<AirportInfo | undefined> {
  return cached(`ap:${icao}`, 30 * DAY, DAY, async () => {
    const j = await fetchJson(`https://hexdb.io/api/v1/airport/icao/${encodeURIComponent(icao)}`, signal);
    const lat = num(j?.latitude);
    const lon = num(j?.longitude);
    const name = str(j?.airport);
    if (!j || lat === undefined || lon === undefined || !name) return undefined;
    return { icao, iata: str(j.iata), name, city: str(j.region_name), countryIso: str(j.country_code), lat, lon };
  });
}

export async function fetchRoute(callsign: string, signal?: AbortSignal): Promise<RouteInfo | undefined> {
  const cs = callsign.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,8}$/.test(cs)) return undefined;
  return cached(`rt:${cs}`, 6 * HOUR, HOUR, async () => {
    let incomplete = false;
    try {
      const r = parseAdsbdbRoute(await fetchJson(`https://api.adsbdb.com/v0/callsign/${cs}`, signal));
      if (r) return r;
    } catch {
      incomplete = true;
    }
    const j = await fetchJson(`https://hexdb.io/api/v1/route/icao/${cs}`, signal);
    const parts = str(j?.route)?.split("-");
    if (!parts || parts.length < 2) {
      if (incomplete) throw new Error("Routendaten unvollständig");
      return undefined;
    }
    const [origin, destination] = await Promise.all([hexdbAirport(parts[0], signal), hexdbAirport(parts[parts.length - 1], signal)]);
    if (!origin || !destination) return undefined;
    return { origin, destination, source: "hexdb.io" };
  });
}

export async function fetchPhoto(hex: string, registration?: string, signal?: AbortSignal): Promise<PhotoInfo | undefined> {
  if (!/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  return cached(`ph:${hex.toUpperCase()}`, 7 * DAY, 12 * HOUR, async () => {
    const byHex = parsePlanespotters(await fetchJson(`https://api.planespotters.net/pub/photos/hex/${hex.toUpperCase()}`, signal));
    if (byHex || !registration) return byHex;
    return parsePlanespotters(
      await fetchJson(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(registration)}`, signal),
    );
  });
}
