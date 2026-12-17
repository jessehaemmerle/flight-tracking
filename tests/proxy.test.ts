import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { request } from "node:http";
import { resolve, snapCircle } from "../proxy/routes.mjs";
import { configFromEnv, createProxy } from "../proxy/server.mjs";
import { fetchVia, proxiedUrl, resetProxyState } from "../src/data/proxy";
import { distanceM } from "../src/util/geo";

describe("proxy routes", () => {
  it("snaps area queries to a shared grid without losing coverage", () => {
    for (let i = 0; i < 2000; i++) {
      const lat = -80 + Math.random() * 160;
      const lon = -179 + Math.random() * 358;
      const r = 1 + Math.random() * 220;
      const s = snapCircle(lat, lon, r)!;
      const offsetNm = distanceM({ lat, lon }, s) / 1852;
      if (s.radiusNm < 250) expect(offsetNm + r).toBeLessThanOrEqual(s.radiusNm + 0.01);
      expect(s.radiusNm % 25).toBe(0);
    }
    // Both points fall into the same 0.25° grid cell (48.25°, 16.5°).
    const a = resolve("/adsblol/v2/point/48.2031/16.4012/180");
    const b = resolve("/adsblol/v2/point/48.1987/16.4523/180");
    expect(a?.key).toBe(b?.key);
    expect(a?.url).toMatch(/^https:\/\/api\.adsb\.lol\/v2\/point\/48\.25\/16\.5\/\d+$/);
  });

  it("maps every provider the site uses", () => {
    expect(resolve("/airplaneslive/v2/hex/440c9b")?.url).toBe("https://api.airplanes.live/v2/hex/440c9b");
    expect(resolve("/adsbfi/v3/lat/48.2/lon/16.4/dist/100")?.url).toMatch(/^https:\/\/opendata\.adsb\.fi\/api\/v3\/lat\/48\.25\/lon\/16\.5\/dist\/1\d\d$/);
    expect(resolve("/adsbfi/v2/registration/OE-LBX")?.url).toBe("https://opendata.adsb.fi/api/v2/registration/OE-LBX");
    expect(resolve("/adsbdb/aircraft/440c9b")?.url).toBe("https://api.adsbdb.com/v0/aircraft/440C9B");
    expect(resolve("/hexdb/route/icao/dlh400")?.url).toBe("https://hexdb.io/api/v1/route/icao/DLH400");
    expect(resolve("/planespotters/hex/440c9b")?.url).toBe("https://api.planespotters.net/pub/photos/hex/440C9B");
    expect(resolve("/opensky/states/all", "?extended=1&lamin=46.1&lomin=12.2&lamax=50.3&lomax=20.6")?.url).toBe(
      "https://opensky-network.org/api/states/all?extended=1&lamin=46&lomin=12&lamax=50.5&lomax=20.75",
    );
  });

  it("refuses everything outside the allowlist", () => {
    for (const [path, search] of [
      ["/", ""],
      ["/evil/v2/point/1/2/3", ""],
      ["/adsblol/v2/all", ""],
      ["/adsblol/v2/hex/xyz", ""],
      ["/adsblol/v2/hex/440c9b", "?x=1"],
      ["/adsblol/../etc/passwd", ""],
      ["/adsblol/v2/hex/%2e%2e", ""],
      ["/adsblol/v2/point/48/16/100/extra", ""],
      ["/adsblol//v2/hex/440c9b", ""],
      ["/opensky/states/all", ""],
      ["/opensky/states/all", "?lamin=1&lomin=1&lamax=2&lomax=2&icao24=abc"],
      ["/opensky/states/all", "?lamin=5&lomin=1&lamax=2&lomax=2"],
      ["/hexdb/aircraft/440c9b", "?callback=x"],
    ] as const) {
      expect(resolve(path, search), `${path}${search}`).toBeUndefined();
    }
  });
});

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

function startProxy(fetchImpl: FetchFn, env: Record<string, string> = {}) {
  const config = { ...configFromEnv({ ALLOWED_ORIGINS: "https://jessehaemmerle.github.io", ...env }), port: 0 };
  const { server } = createProxy(config, { fetch: fetchImpl, log: () => undefined });
  return new Promise<{ base: string; close: () => Promise<void> }>((ok) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      ok({ base: `http://127.0.0.1:${port}`, close: () => new Promise((c) => server.close(() => c())) });
    });
  });
}

/** Raw HTTP GET so we can see compressed bodies and set any header. */
function get(url: string, headers: Record<string, string> = {}, method = "GET") {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((ok, fail) => {
    const req = request(url, { method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", fail);
    req.end();
  });
}

const ORIGIN = { Origin: "https://jessehaemmerle.github.io" };
const json = (o: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...headers } });

describe("proxy server", () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it("answers with CORS for the site and refuses other origins", async () => {
    const calls: string[] = [];
    const p = await startProxy(async (url) => (calls.push(url), json({ ac: [] })));
    close = p.close;
    const ok = await get(`${p.base}/adsblol/v2/hex/440c9b`, ORIGIN);
    expect(ok.status).toBe(200);
    expect(ok.headers["access-control-allow-origin"]).toBe("https://jessehaemmerle.github.io");
    const bad = await get(`${p.base}/adsblol/v2/hex/440c9b`, { Origin: "https://evil.example" });
    expect(bad.status).toBe(403);
    const pre = await get(`${p.base}/adsblol/v2/hex/440c9b`, ORIGIN, "OPTIONS");
    expect(pre.status).toBe(204);
    expect(pre.headers["access-control-allow-methods"]).toContain("GET");
    expect((await get(`${p.base}/nope`, ORIGIN)).status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it("caches, coalesces and shares nearby area queries", async () => {
    let calls = 0;
    const p = await startProxy(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 50));
      return json({ ac: [{ hex: "440c9b" }] });
    });
    close = p.close;
    const [a, b] = await Promise.all([get(`${p.base}/adsblol/v2/point/48.2/16.4/100`, ORIGIN), get(`${p.base}/adsblol/v2/point/48.21/16.41/100`, ORIGIN)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const c = await get(`${p.base}/adsblol/v2/point/48.19/16.38/100`, ORIGIN);
    expect(c.headers["x-cache"]).toBe("HIT");
    expect(calls).toBe(1);
  });

  it("passes rate limits and failures through without caching them", async () => {
    let n = 0;
    const p = await startProxy(async (url) => {
      n++;
      if (url.includes("airplanes")) return json({ error: "slow down" }, 429, { "retry-after": "7" });
      if (url.includes("adsb.lol")) throw new TypeError("fetch failed");
      throw new DOMException("timed out", "TimeoutError");
    });
    close = p.close;
    const limited = await get(`${p.base}/airplaneslive/v2/hex/440c9b`, ORIGIN);
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBe("7");
    expect((await get(`${p.base}/adsblol/v2/hex/440c9b`, ORIGIN)).status).toBe(502);
    expect((await get(`${p.base}/adsbdb/aircraft/440c9b`, ORIGIN)).status).toBe(504);
    expect((await get(`${p.base}/adsblol/v2/hex/440c9b`, ORIGIN)).status).toBe(502);
    expect(n).toBe(4);
  });

  it("compresses large answers and marks non-JSON as text", async () => {
    const big = { ac: Array.from({ length: 200 }, (_, i) => ({ hex: (0x440000 + i).toString(16), flight: "AUA123" })) };
    const p = await startProxy(async (url) => (url.includes("hexdb") ? new Response("<b>hi</b>", { status: 200 }) : json(big)));
    close = p.close;
    const r = await get(`${p.base}/adsblol/v2/callsign/AUA123`, { ...ORIGIN, "Accept-Encoding": "gzip" });
    expect(r.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(gunzipSync(r.body).toString()).ac).toHaveLength(200);
    const t = await get(`${p.base}/hexdb/aircraft/440c9b`, ORIGIN);
    expect(t.headers["content-type"]).toMatch(/^text\/plain/);
    expect(t.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("limits the requests per client", async () => {
    // Queue wait generous enough that only the per-client limit can refuse.
    const p = await startProxy(async () => json({ ac: [] }), { RATE_LIMIT_BURST: "3", RATE_LIMIT_PER_SECOND: "0.01", MAX_QUEUE_WAIT_MS: "2000" });
    close = p.close;
    const statuses = [];
    for (const hex of ["440001", "440002", "440003", "440004"]) statuses.push((await get(`${p.base}/adsblol/v2/hex/${hex}`, ORIGIN)).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it("queues no longer than allowed for slow upstreams (adsb.fi: 1 request/s)", async () => {
    const p = await startProxy(async () => json({ ac: [] }), { MAX_QUEUE_WAIT_MS: "300" });
    close = p.close;
    const a = await get(`${p.base}/adsbfi/v2/hex/440001`, ORIGIN);
    const b = await get(`${p.base}/adsbfi/v2/hex/440002`, ORIGIN);
    expect(a.status).toBe(200);
    expect(b.status).toBe(429);
  });

  it("uses the reverse proxy's client address only when told to trust it", async () => {
    const p = await startProxy(async () => json({ ac: [] }), { RATE_LIMIT_BURST: "1", RATE_LIMIT_PER_SECOND: "0.01", TRUST_PROXY: "true" });
    close = p.close;
    const a = await get(`${p.base}/adsblol/v2/hex/440001`, { ...ORIGIN, "X-Forwarded-For": "203.0.113.9, 198.51.100.1" });
    const b = await get(`${p.base}/adsblol/v2/hex/440002`, { ...ORIGIN, "X-Forwarded-For": "203.0.113.9, 198.51.100.2" });
    const c = await get(`${p.base}/adsblol/v2/hex/440003`, { ...ORIGIN, "X-Forwarded-For": "1.2.3.4, 198.51.100.1" });
    expect([a.status, b.status, c.status]).toEqual([200, 200, 429]);
  });
});

describe("site → proxy", () => {
  beforeEach(() => resetProxyState());
  afterEach(() => vi.unstubAllGlobals());

  it("rewrites API URLs to the proxy", () => {
    const P = "https://flights.apps.haemmerle.cloud";
    expect(proxiedUrl("https://api.adsb.lol/v2/point/48.2/16.4/100", P)).toBe(`${P}/adsblol/v2/point/48.2/16.4/100`);
    expect(proxiedUrl("https://opendata.adsb.fi/api/v3/lat/1/lon/2/dist/3", P)).toBe(`${P}/adsbfi/v3/lat/1/lon/2/dist/3`);
    expect(proxiedUrl("https://opensky-network.org/api/states/all?lamin=1", P)).toBe(`${P}/opensky/states/all?lamin=1`);
    expect(proxiedUrl("https://api.planespotters.net/pub/photos/hex/440C9B", P)).toBe(`${P}/planespotters/hex/440C9B`);
    expect(proxiedUrl("https://pics.avs.io/120/40/OS.png", P)).toBeUndefined();
    expect(proxiedUrl("https://api.adsb.lol/v2/hex/1", "")).toBeUndefined();
  });

  it("every rewritten URL is accepted by the proxy", () => {
    const P = "https://p.example";
    for (const url of [
      "https://api.adsb.lol/v2/point/48.2/16.4/100",
      "https://api.adsb.lol/v2/callsign/AUA123",
      "https://api.adsb.lol/v2/reg/OE-LBX",
      "https://api.airplanes.live/v2/point/48.2/16.4/100",
      "https://opendata.adsb.fi/api/v3/lat/48.2/lon/16.4/dist/100",
      "https://opendata.adsb.fi/api/v2/hex/440c9b",
      "https://opensky-network.org/api/states/all?extended=1&lamin=46.1&lomin=12.2&lamax=50.3&lomax=20.6",
      "https://api.adsbdb.com/v0/aircraft/440C9B",
      "https://api.adsbdb.com/v0/callsign/AUA123",
      "https://hexdb.io/api/v1/route/icao/AUA123",
      "https://hexdb.io/api/v1/airport/icao/LOWW",
      "https://api.planespotters.net/pub/photos/reg/OE-LBX",
    ]) {
      const u = new URL(proxiedUrl(url, P)!);
      expect(resolve(u.pathname, u.search), url).toBeDefined();
    }
  });

  it("falls back to direct requests when the proxy is unreachable", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(new URL(url).host);
      if (url.startsWith("https://flights.apps.haemmerle.cloud")) throw new TypeError("Failed to fetch");
      return json({ ac: [] });
    });
    await fetchVia("https://api.adsb.lol/v2/hex/440c9b", {}, "https://flights.apps.haemmerle.cloud");
    await fetchVia("https://api.adsb.lol/v2/hex/440c9b", {}, "https://flights.apps.haemmerle.cloud");
    // Second call skips the proxy that just failed.
    expect(seen).toEqual(["flights.apps.haemmerle.cloud", "api.adsb.lol", "api.adsb.lol"]);
  });
});
