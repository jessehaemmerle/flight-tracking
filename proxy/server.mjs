// Luftlage proxy: forwards a fixed set of flight-data API requests for the
// browser, adds CORS headers for the allowed site, caches and coalesces
// requests, and keeps to the upstream rate limits. Node standard library only.
import http from "node:http";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { resolve, UPSTREAMS } from "./routes.mjs";

const USER_AGENT = "LuftlageProxy/1.0 (+https://github.com/jessehaemmerle/flight-tracking)";
const MAX_BODY_BYTES = 8 * 1024 * 1024;

export function configFromEnv(env = process.env) {
  const bool = (v) => /^(1|true|yes|on)$/i.test(v ?? "");
  return {
    port: Number(env.PORT ?? 8080),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "https://jessehaemmerle.github.io")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    trustProxy: bool(env.TRUST_PROXY),
    upstreamTimeoutMs: Number(env.UPSTREAM_TIMEOUT_MS ?? 8000),
    maxQueueWaitMs: Number(env.MAX_QUEUE_WAIT_MS ?? 2500),
    cacheMaxBytes: Number(env.CACHE_MAX_MB ?? 64) * 1024 * 1024,
    rateLimitPerSecond: Number(env.RATE_LIMIT_PER_SECOND ?? 4),
    rateLimitBurst: Number(env.RATE_LIMIT_BURST ?? 40),
    logRequests: bool(env.LOG_REQUESTS),
  };
}

/** Byte-bounded LRU cache (Map keeps insertion order). */
class Cache {
  constructor(maxBytes) {
    this.maxBytes = maxBytes;
    this.bytes = 0;
    this.map = new Map();
  }
  get(key, now) {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.expires <= now) {
      this.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, e);
    return e;
  }
  set(key, entry) {
    this.delete(key);
    entry.size = entry.body.length + (entry.gz?.length ?? 0) + key.length;
    if (entry.size > this.maxBytes / 4) return;
    this.map.set(key, entry);
    this.bytes += entry.size;
    for (const [k] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.delete(k);
    }
  }
  delete(key) {
    const e = this.map.get(key);
    if (!e) return;
    this.bytes -= e.size;
    this.map.delete(key);
  }
}

/** Spaces out requests per upstream host; refuses to queue longer than maxWait. */
class Pacer {
  constructor() {
    this.next = new Map();
  }
  /** Returns the wait in ms, or -1 when the queue is too long. */
  reserve(upstream, now, maxWait) {
    const slot = Math.max(now, this.next.get(upstream.prefix) ?? 0);
    const wait = slot - now;
    if (wait > maxWait) return -1;
    this.next.set(upstream.prefix, slot + upstream.minIntervalMs);
    return wait;
  }
}

/** Token bucket per client address, kept only in memory. */
class RateLimiter {
  constructor(perSecond, burst) {
    this.perSecond = perSecond;
    this.burst = burst;
    this.buckets = new Map();
  }
  allow(id, now) {
    if (this.perSecond <= 0) return true;
    const b = this.buckets.get(id) ?? { tokens: this.burst, at: now };
    b.tokens = Math.min(this.burst, b.tokens + ((now - b.at) / 1000) * this.perSecond);
    b.at = now;
    if (b.tokens < 1) {
      this.buckets.set(id, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(id, b);
    return true;
  }
  sweep(now) {
    for (const [id, b] of this.buckets) if (now - b.at > 120_000) this.buckets.delete(id);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createProxy(config, deps = {}) {
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((obj) => console.log(JSON.stringify({ t: new Date().toISOString(), ...obj })));
  const cache = new Cache(config.cacheMaxBytes);
  const pacer = new Pacer();
  const limiter = new RateLimiter(config.rateLimitPerSecond, config.rateLimitBurst);
  const inflight = new Map();
  const stats = { requests: 0, hits: 0, misses: 0, upstreamErrors: 0, rejected: 0 };
  const origins = new Set(config.allowedOrigins);

  const sweepTimer = setInterval(() => limiter.sweep(now()), 60_000);
  sweepTimer.unref?.();

  async function fetchUpstream(target) {
    const wait = pacer.reserve(target.upstream, now(), config.maxQueueWaitMs);
    if (wait < 0) return { status: 429, body: Buffer.from('{"error":"upstream busy"}'), retryAfter: 2 };
    if (wait > 0) await sleep(wait);
    let res;
    try {
      res = await fetchImpl(target.url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(config.upstreamTimeoutMs),
        redirect: "error",
      });
    } catch (err) {
      stats.upstreamErrors++;
      const timeout = err?.name === "TimeoutError";
      log({ level: "warn", msg: "upstream failed", upstream: target.upstream.prefix, reason: timeout ? "timeout" : String(err?.cause?.code ?? err?.name ?? "error") });
      return { status: timeout ? 504 : 502, body: Buffer.from(`{"error":"upstream ${timeout ? "timeout" : "unreachable"}"}`) };
    }
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_BODY_BYTES) {
      res.body?.cancel?.();
      return { status: 502, body: Buffer.from('{"error":"upstream response too large"}') };
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_BODY_BYTES) return { status: 502, body: Buffer.from('{"error":"upstream response too large"}') };
    if (res.status >= 500) stats.upstreamErrors++;
    const retryAfter = Number(res.headers.get("retry-after"));
    return { status: res.status, body, retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined };
  }

  /** Cached and coalesced: concurrent identical requests share one upstream call. */
  async function get(target) {
    const t = now();
    const hit = cache.get(target.key, t);
    if (hit) {
      stats.hits++;
      return { ...hit, cache: "HIT" };
    }
    stats.misses++;
    let p = inflight.get(target.key);
    if (!p) {
      p = fetchUpstream(target).finally(() => inflight.delete(target.key));
      inflight.set(target.key, p);
    }
    const r = await p;
    let isJson = true;
    try {
      JSON.parse(r.body.toString("utf8"));
    } catch {
      isJson = false;
    }
    const entry = { status: r.status, body: r.body, isJson, retryAfter: r.retryAfter, ttl: target.ttl };
    // Successes keep their TTL, "not found" a shorter one, everything else is not cached.
    const ttl = r.status === 200 ? target.ttl : r.status === 404 ? Math.min(target.ttl, 600_000) : 0;
    if (ttl > 0) {
      entry.expires = now() + ttl;
      if (entry.body.length > 1024) entry.gz = gzipSync(entry.body, { level: 6 });
      cache.set(target.key, entry);
    }
    return { ...entry, cache: "MISS" };
  }

  function clientId(req) {
    if (config.trustProxy) {
      // The reverse proxy appends the address it saw; that last entry can't be spoofed by the client.
      const xff = String(req.headers["x-forwarded-for"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (xff.length) return xff[xff.length - 1];
    }
    return req.socket.remoteAddress ?? "unknown";
  }

  function send(req, res, status, body, headers = {}) {
    const gz = headers["x-gz"];
    delete headers["x-gz"];
    const acceptsGzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    const out = acceptsGzip && gz ? gz : body;
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      ...(acceptsGzip && gz ? { "Content-Encoding": "gzip" } : {}),
      Vary: "Origin, Accept-Encoding",
      "Content-Length": out.length,
      ...headers,
    });
    res.end(req.method === "HEAD" ? undefined : out);
  }

  const json = (obj) => Buffer.from(JSON.stringify(obj));

  async function handle(req, res) {
    const started = now();
    stats.requests++;
    const url = new URL(req.url ?? "/", "http://proxy.local");
    const origin = req.headers.origin;
    const cors = {};
    if (origin) {
      if (!origins.has(origin)) {
        stats.rejected++;
        return send(req, res, 403, json({ error: "origin not allowed" }));
      }
      cors["Access-Control-Allow-Origin"] = origin;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...cors,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Accept",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      });
      return res.end();
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(req, res, 405, json({ error: "method not allowed" }), { ...cors, Allow: "GET, HEAD, OPTIONS" });
    if (url.pathname === "/healthz") return send(req, res, 200, json({ ok: true }), { ...cors, "Cache-Control": "no-store" });
    if (url.pathname === "/") {
      return send(req, res, 200, json({ service: "luftlage-proxy", routes: UPSTREAMS.map((u) => `/${u.prefix}/…`), stats }), { ...cors, "Cache-Control": "no-store" });
    }
    const target = resolve(url.pathname, url.search);
    if (!target) {
      stats.rejected++;
      return send(req, res, 404, json({ error: "route not allowed" }), cors);
    }
    if (!limiter.allow(clientId(req), now())) {
      stats.rejected++;
      return send(req, res, 429, json({ error: "too many requests" }), { ...cors, "Retry-After": "5" });
    }
    const r = await get(target);
    const headers = {
      ...cors,
      "X-Cache": r.cache,
      "Cache-Control": r.status === 200 ? `public, max-age=${Math.max(1, Math.floor(Math.min(r.ttl, 3_600_000) / 1000))}` : "no-store",
      "x-gz": r.gz,
    };
    if (!r.isJson) headers["Content-Type"] = "text/plain; charset=utf-8";
    if (r.retryAfter) headers["Retry-After"] = String(r.retryAfter);
    send(req, res, r.status, r.body, headers);
    if (config.logRequests) log({ level: "info", path: url.pathname, status: r.status, cache: r.cache, ms: now() - started });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      log({ level: "error", msg: "request failed", error: String(err?.message ?? err) });
      if (!res.headersSent) send(req, res, 500, json({ error: "internal error" }));
      else res.destroy();
    });
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  server.requestTimeout = 30_000;
  server.on("close", () => clearInterval(sweepTimer));
  return { server, stats, cache };
}

// Started directly (node server.mjs), not when imported by the tests.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const config = configFromEnv();
  const { server, stats } = createProxy(config);
  server.listen(config.port, () => {
    console.log(JSON.stringify({ level: "info", msg: "listening", port: config.port, allowedOrigins: config.allowedOrigins, trustProxy: config.trustProxy }));
  });
  const statsTimer = setInterval(() => console.log(JSON.stringify({ level: "info", msg: "stats", ...stats })), 600_000);
  statsTimer.unref();
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
