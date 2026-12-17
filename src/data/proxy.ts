import { PROXY_URL } from "../config";

// Direct API base → path prefix on the proxy (must match proxy/routes.mjs).
const PREFIXES: [base: string, prefix: string][] = [
  ["https://api.adsb.lol/", "adsblol/"],
  ["https://api.airplanes.live/", "airplaneslive/"],
  ["https://opendata.adsb.fi/api/", "adsbfi/"],
  ["https://opensky-network.org/api/", "opensky/"],
  ["https://api.adsbdb.com/v0/", "adsbdb/"],
  ["https://hexdb.io/api/v1/", "hexdb/"],
  ["https://api.planespotters.net/pub/photos/", "planespotters/"],
];

/** The proxy URL for a direct API URL, or undefined when it isn't proxied. */
export function proxiedUrl(url: string, proxy = PROXY_URL): string | undefined {
  if (!proxy) return undefined;
  for (const [base, prefix] of PREFIXES) if (url.startsWith(base)) return `${proxy}/${prefix}${url.slice(base.length)}`;
  return undefined;
}

const RETRY_PROXY_MS = 120_000;
let proxyDownUntil = 0;
let lastVia: "proxy" | "direct" | undefined;

/** How the most recent API request was answered. */
export function lastRoute() {
  return lastVia;
}

/**
 * fetch() through the proxy when one is configured and reachable. A network
 * error (proxy down, DNS, CORS) switches to direct requests for two minutes.
 * HTTP errors from the proxy are returned as they are, so the provider
 * failover sees them.
 */
export async function fetchVia(url: string, init: RequestInit = {}, proxy = PROXY_URL): Promise<Response> {
  const p = proxiedUrl(url, proxy);
  if (p && Date.now() >= proxyDownUntil) {
    try {
      const res = await fetch(p, init);
      lastVia = "proxy";
      return res;
    } catch (err) {
      if (init.signal?.aborted) throw err;
      proxyDownUntil = Date.now() + RETRY_PROXY_MS;
      console.warn("Proxy nicht erreichbar, frage die Datenquellen direkt an.");
    }
  }
  const res = await fetch(url, init);
  lastVia = "direct";
  return res;
}

/** For tests. */
export function resetProxyState() {
  proxyDownUntil = 0;
  lastVia = undefined;
}
