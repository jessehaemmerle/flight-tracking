// Which upstream requests the proxy may forward, how to normalise them for
// caching and how long their answers stay fresh. Nothing outside this table
// is ever fetched, so the proxy cannot be abused as an open relay.

const COORD = String.raw`-?\d{1,3}(?:\.\d{1,6})?`;
const HEX = String.raw`~?[0-9a-fA-F]{6}`;
const CALLSIGN = String.raw`[A-Za-z0-9]{2,8}`;
const REG = String.raw`[A-Za-z0-9-]{2,10}`;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Positions change every second; a few seconds of caching is shared by everyone looking at the same area. */
const LIVE_TTL = 4 * SECOND;
const GRID = 0.25; // degrees; area queries are snapped to this grid
const RADIUS_STEP = 25; // NM
const MAX_RADIUS = 250; // NM, the providers' limit

const toRad = (d) => (d * Math.PI) / 180;
function distanceNm(lat1, lon1, lat2, lon2) {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return (2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)))) / 1.852;
}

const fmt = (v) => String(Number(v.toFixed(4)));

/**
 * Snaps a circle query to a coarse grid and grows the radius so the snapped
 * circle still contains the requested one. Nearby viewers then share a cache entry.
 */
export function snapCircle(lat, lon, radiusNm) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(radiusNm)) return undefined;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || radiusNm <= 0) return undefined;
  const sLat = Math.max(-90, Math.min(90, Math.round(lat / GRID) * GRID));
  let sLon = Math.round(lon / GRID) * GRID;
  if (sLon > 180) sLon -= 360;
  if (sLon < -180) sLon += 360;
  const offset = distanceNm(lat, lon, sLat, sLon);
  const r = Math.min(MAX_RADIUS, Math.ceil((Math.min(radiusNm, MAX_RADIUS) + offset) / RADIUS_STEP) * RADIUS_STEP);
  return { lat: sLat, lon: sLon, radiusNm: r };
}

const circle = (build) => (m) => {
  const s = snapCircle(Number(m[1]), Number(m[2]), Number(m[3]));
  return s && build(fmt(s.lat), fmt(s.lon), s.radiusNm);
};

const same = (m) => m[0];

/**
 * prefix: first path segment on the proxy. base: upstream URL the rest is appended to.
 * minIntervalMs: spacing between requests to that upstream, to respect its limits.
 */
export const UPSTREAMS = [
  {
    prefix: "adsblol",
    base: "https://api.adsb.lol/",
    minIntervalMs: 250,
    rules: [
      { re: new RegExp(`^v2/point/(${COORD})/(${COORD})/(\\d{1,3})$`), ttl: LIVE_TTL, path: circle((a, o, r) => `v2/point/${a}/${o}/${r}`) },
      { re: new RegExp(`^v2/hex/(${HEX})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/callsign/(${CALLSIGN})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/reg/(${REG})$`), ttl: LIVE_TTL, path: same },
    ],
  },
  {
    prefix: "airplaneslive",
    base: "https://api.airplanes.live/",
    minIntervalMs: 1100,
    rules: [
      { re: new RegExp(`^v2/point/(${COORD})/(${COORD})/(\\d{1,3})$`), ttl: LIVE_TTL, path: circle((a, o, r) => `v2/point/${a}/${o}/${r}`) },
      { re: new RegExp(`^v2/hex/(${HEX})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/callsign/(${CALLSIGN})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/reg/(${REG})$`), ttl: LIVE_TTL, path: same },
    ],
  },
  {
    prefix: "adsbfi",
    base: "https://opendata.adsb.fi/api/",
    minIntervalMs: 1100, // documented limit: one request per second
    rules: [
      { re: new RegExp(`^v3/lat/(${COORD})/lon/(${COORD})/dist/(\\d{1,3})$`), ttl: LIVE_TTL, path: circle((a, o, r) => `v3/lat/${a}/lon/${o}/dist/${r}`) },
      { re: new RegExp(`^v2/hex/(${HEX})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/callsign/(${CALLSIGN})$`), ttl: LIVE_TTL, path: same },
      { re: new RegExp(`^v2/registration/(${REG})$`), ttl: LIVE_TTL, path: same },
    ],
  },
  {
    prefix: "opensky",
    base: "https://opensky-network.org/api/",
    minIntervalMs: 1000,
    rules: [{ re: /^states\/all$/, ttl: 10 * SECOND, path: same, query: openSkyQuery }],
  },
  {
    prefix: "adsbdb",
    base: "https://api.adsbdb.com/v0/",
    minIntervalMs: 100,
    rules: [
      { re: /^aircraft\/([0-9a-fA-F]{6})$/, ttl: DAY, path: (m) => `aircraft/${m[1].toUpperCase()}` },
      { re: new RegExp(`^callsign/(${CALLSIGN})$`), ttl: HOUR, path: (m) => `callsign/${m[1].toUpperCase()}` },
    ],
  },
  {
    prefix: "hexdb",
    base: "https://hexdb.io/api/v1/",
    minIntervalMs: 100,
    rules: [
      { re: /^aircraft\/([0-9a-fA-F]{6})$/, ttl: DAY, path: (m) => `aircraft/${m[1].toUpperCase()}` },
      { re: new RegExp(`^route/icao/(${CALLSIGN})$`), ttl: HOUR, path: (m) => `route/icao/${m[1].toUpperCase()}` },
      { re: /^airport\/icao\/([A-Za-z0-9]{3,4})$/, ttl: 7 * DAY, path: (m) => `airport/icao/${m[1].toUpperCase()}` },
    ],
  },
  {
    prefix: "planespotters",
    base: "https://api.planespotters.net/pub/photos/",
    minIntervalMs: 100,
    rules: [
      { re: /^hex\/([0-9a-fA-F]{6})$/, ttl: DAY, path: (m) => `hex/${m[1].toUpperCase()}` },
      { re: new RegExp(`^reg/(${REG})$`), ttl: DAY, path: (m) => `reg/${m[1].toUpperCase()}` },
    ],
  },
];

/** OpenSky bounding boxes: only the known parameters, snapped outwards to the grid. */
function openSkyQuery(params) {
  const allowed = new Set(["lamin", "lomin", "lamax", "lomax", "extended"]);
  for (const key of params.keys()) if (!allowed.has(key)) return undefined;
  const box = {};
  for (const k of ["lamin", "lomin", "lamax", "lomax"]) {
    const raw = params.get(k);
    if (raw === null) return undefined;
    const v = Number(raw);
    if (!Number.isFinite(v)) return undefined;
    box[k] = v;
  }
  if (box.lamin >= box.lamax || box.lomin >= box.lomax) return undefined;
  if (Math.abs(box.lamin) > 90 || Math.abs(box.lamax) > 90 || Math.abs(box.lomin) > 180 || Math.abs(box.lomax) > 180) return undefined;
  const down = (v) => Math.floor(v / GRID) * GRID;
  const up = (v) => Math.ceil(v / GRID) * GRID;
  const extended = params.get("extended") === "1" ? "extended=1&" : "";
  return `${extended}lamin=${fmt(down(box.lamin))}&lomin=${fmt(down(box.lomin))}&lamax=${fmt(up(box.lamax))}&lomax=${fmt(up(box.lomax))}`;
}

/**
 * Resolves a proxy path such as "/adsblol/v2/point/48.2/16.4/100" to the
 * upstream URL, a cache key and a TTL. Returns undefined for anything not allowed.
 */
export function resolve(pathname, search = "") {
  if (!/^\/[A-Za-z0-9._~\/-]*$/.test(pathname) || pathname.includes("..") || pathname.includes("//")) return undefined;
  const [, prefix, ...rest] = pathname.split("/");
  const upstream = UPSTREAMS.find((u) => u.prefix === prefix);
  if (!upstream) return undefined;
  const sub = rest.join("/");
  const params = new URLSearchParams(search);
  for (const rule of upstream.rules) {
    const m = rule.re.exec(sub);
    if (!m) continue;
    const path = rule.path(m);
    if (!path) return undefined;
    let query = "";
    if (rule.query) {
      const q = rule.query(params);
      if (!q) return undefined;
      query = `?${q}`;
    } else if ([...params.keys()].length) {
      return undefined;
    }
    const url = upstream.base + path + query;
    return { upstream, url, key: url, ttl: rule.ttl };
  }
  return undefined;
}
