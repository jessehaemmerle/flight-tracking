import { afterEach, describe, expect, it, vi } from "vitest";

// The feed listens for tab visibility; a minimal document is enough here.
vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });

const { Feed } = await import("../src/data/feed");

function okJson(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
}

afterEach(() => vi.unstubAllGlobals());

describe("feed failover", () => {
  it("skips unreachable and rate-limited providers and lands on the first working one", async () => {
    vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });
    const calls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      const host = new URL(url).host;
      calls.push(host);
      if (host === "api.adsb.lol") return Promise.reject(new TypeError("Failed to fetch")); // CORS / offline
      if (host === "api.airplanes.live") return Promise.resolve(new Response("slow down", { status: 429 }));
      return okJson({ ac: [{ hex: "440c9b", lat: 48, lon: 16, alt_baro: 30000, seen_pos: 1 }] });
    });
    const feed = new Feed("auto");
    const snap = await new Promise<number>((resolve) => {
      feed.on("snapshot", (s) => resolve(s.aircraft.length));
      feed.start();
    });
    expect(snap).toBe(1);
    expect(feed.currentProvider.id).toBe("adsbfi");
    expect(feed.status.state).toBe("live");
    expect(calls.slice(0, 3)).toEqual(["api.adsb.lol", "api.airplanes.live", "opendata.adsb.fi"]);
  });

  it("falls back to the simulation when every live source fails", async () => {
    vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined });
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    const feed = new Feed("auto");
    const provider = await new Promise<string>((resolve) => {
      feed.on("snapshot", () => resolve(feed.currentProvider.id));
      feed.start();
    });
    expect(provider).toBe("demo");
    expect(feed.status.state).toBe("demo");
  });
});
