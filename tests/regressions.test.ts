import { afterEach, describe, expect, it, vi } from "vitest";
import { Track } from "../src/data/tracker";
import { distanceM } from "../src/util/geo";
import type { AircraftState } from "../src/data/model";

function state(p: Partial<AircraftState>): AircraftState {
  return { hex: "440c9b", lat: 48, lon: 16, posTime: 0, onGround: false, source: "adsb", provider: "t", ...p };
}

describe("review regressions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ignores an older fix instead of pulling the aircraft back", () => {
    const t = new Track(state({ gsKt: 400, track: 90, altBaroFt: 30000, posTime: 10_000, lon: 16.1 }), 10_000);
    t.update(state({ gsKt: 400, track: 90, altBaroFt: 30000, posTime: 5_000, lon: 16.0, squawk: "7700" }), 11_000);
    expect(t.state.lon).toBe(16.1);
    expect(t.state.posTime).toBe(10_000);
    expect(t.state.squawk).toBe("7700");
  });

  it("smooths heading changes between polls", () => {
    const t = new Track(state({ gsKt: 250, track: 0, altBaroFt: 8000, posTime: 0 }), 0);
    t.update(state({ gsKt: 250, track: 20, altBaroFt: 8000, posTime: 5000, lat: 48.0064 }), 5000);
    const right = t.predict(5000);
    expect(right.heading).toBeLessThan(1); // still the old heading at the moment of the update
    // One frame later the aircraft has moved a few metres, not jumped (time runs forward only).
    expect(distanceM(right, t.predict(5016))).toBeLessThan(5);
    const later = t.predict(8000);
    expect(later.heading).toBeCloseTo(20, 3);
  });

  it("does not cache 'not found' when the primary source failed", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    });
    let adsbdbUp = false;
    vi.stubGlobal("fetch", (url: string) => {
      const host = new URL(url).host;
      if (host === "api.adsbdb.com") {
        return Promise.resolve(
          adsbdbUp
            ? new Response(JSON.stringify({ response: { aircraft: { registration: "OE-LBX", icao_type: "A20N", type: "A320 271N" } } }), { status: 200 })
            : new Response("busy", { status: 503 }),
        );
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });
    const { fetchAircraftDetails } = await import("../src/data/enrichment");
    await expect(fetchAircraftDetails("440aaa")).rejects.toThrow();
    adsbdbUp = true;
    expect((await fetchAircraftDetails("440aaa"))?.registration).toBe("OE-LBX");
  });
});
