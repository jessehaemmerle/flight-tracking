import type { AreaQuery, FeedSnapshot } from "../model";
import { circleBounds, NM_TO_M } from "../../util/geo";
import { parseOpenSky, parseReadsb } from "./parse";
import { DemoSimulation } from "./demo";
import { fetchVia } from "../proxy";

export type LookupKind = "hex" | "callsign" | "reg";

export interface Provider {
  id: string;
  name: string;
  homepage: string;
  attribution: string;
  /** Polling interval that respects the provider's published limits. */
  intervalMs: number;
  maxRadiusNm: number;
  /** Real-world data: enrichment lookups (photos, routes) make sense. */
  live: boolean;
  fetchArea(q: AreaQuery, signal: AbortSignal): Promise<FeedSnapshot>;
  lookup?(kind: LookupKind, value: string, signal: AbortSignal): Promise<FeedSnapshot>;
}

export class HttpError extends Error {
  constructor(public status: number, url: string) {
    super(`HTTP ${status} für ${new URL(url).host}`);
  }
}

export async function getJson(url: string, signal: AbortSignal, timeoutMs = 12_000): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal;
  const res = await fetchVia(url, { signal: combined, headers: { Accept: "application/json" } });
  if (!res.ok) throw new HttpError(res.status, url);
  return res.json();
}

const round = (v: number, d = 4) => Number(v.toFixed(d));
const enc = encodeURIComponent;

/** Providers that speak the readsb / ADSBExchange-v2 dialect. */
function readsbProvider(opts: {
  id: string;
  name: string;
  homepage: string;
  attribution: string;
  intervalMs: number;
  area: (q: AreaQuery) => string;
  lookup: Record<LookupKind, (v: string) => string>;
}): Provider {
  return {
    id: opts.id,
    name: opts.name,
    homepage: opts.homepage,
    attribution: opts.attribution,
    intervalMs: opts.intervalMs,
    maxRadiusNm: 250,
    live: true,
    async fetchArea(q, signal) {
      const r = Math.max(1, Math.min(250, Math.round(q.radiusNm)));
      const json = await getJson(opts.area({ lat: round(q.lat), lon: round(q.lon), radiusNm: r }), signal);
      return parseReadsb(json, opts.id, Date.now());
    },
    async lookup(kind, value, signal) {
      const json = await getJson(opts.lookup[kind](enc(value)), signal);
      return parseReadsb(json, opts.id, Date.now());
    },
  };
}

export const adsbLol = readsbProvider({
  id: "adsblol",
  name: "adsb.lol",
  homepage: "https://adsb.lol",
  attribution: "adsb.lol (ODbL 1.0)",
  intervalMs: 5_000,
  area: (q) => `https://api.adsb.lol/v2/point/${q.lat}/${q.lon}/${q.radiusNm}`,
  lookup: {
    hex: (v) => `https://api.adsb.lol/v2/hex/${v}`,
    callsign: (v) => `https://api.adsb.lol/v2/callsign/${v}`,
    reg: (v) => `https://api.adsb.lol/v2/reg/${v}`,
  },
});

export const airplanesLive = readsbProvider({
  id: "airplaneslive",
  name: "airplanes.live",
  homepage: "https://airplanes.live",
  attribution: "airplanes.live (nicht kommerziell)",
  intervalMs: 6_000,
  area: (q) => `https://api.airplanes.live/v2/point/${q.lat}/${q.lon}/${q.radiusNm}`,
  lookup: {
    hex: (v) => `https://api.airplanes.live/v2/hex/${v}`,
    callsign: (v) => `https://api.airplanes.live/v2/callsign/${v}`,
    reg: (v) => `https://api.airplanes.live/v2/reg/${v}`,
  },
});

export const adsbFi = readsbProvider({
  id: "adsbfi",
  name: "adsb.fi",
  homepage: "https://adsb.fi",
  attribution: "adsb.fi (nicht kommerziell)",
  intervalMs: 6_000,
  area: (q) => `https://opendata.adsb.fi/api/v3/lat/${q.lat}/lon/${q.lon}/dist/${q.radiusNm}`,
  lookup: {
    hex: (v) => `https://opendata.adsb.fi/api/v2/hex/${v}`,
    callsign: (v) => `https://opendata.adsb.fi/api/v2/callsign/${v}`,
    reg: (v) => `https://opendata.adsb.fi/api/v2/registration/${v}`,
  },
});

export const openSky: Provider = {
  id: "opensky",
  name: "OpenSky Network",
  homepage: "https://opensky-network.org",
  attribution: "The OpenSky Network",
  // Anonymous access has a small daily credit budget and 10 s resolution.
  intervalMs: 15_000,
  maxRadiusNm: 250,
  live: true,
  async fetchArea(q, signal) {
    const b = circleBounds(q, Math.min(q.radiusNm, 250) * NM_TO_M);
    const url =
      `https://opensky-network.org/api/states/all?extended=1` +
      `&lamin=${round(b.lamin, 3)}&lomin=${round(b.lomin, 3)}&lamax=${round(b.lamax, 3)}&lomax=${round(b.lomax, 3)}`;
    return parseOpenSky(await getJson(url, signal), Date.now());
  },
};

export const demo = new DemoSimulation();

export const LIVE_PROVIDERS: Provider[] = [adsbLol, airplanesLive, adsbFi, openSky];
export const ALL_PROVIDERS: Provider[] = [...LIVE_PROVIDERS, demo];

export function providerById(id: string): Provider | undefined {
  return ALL_PROVIDERS.find((p) => p.id === id);
}
