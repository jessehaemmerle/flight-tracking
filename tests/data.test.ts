import { describe, expect, it } from "vitest";
import { parseOpenSky, parseReadsb } from "../src/data/providers/parse";
import { bearingDeg, destinationPoint, distanceM, greatCirclePoints, routeProjection } from "../src/util/geo";
import { Track, Tracker } from "../src/data/tracker";
import { countryForHex, ICAO_BLOCKS_SORTED } from "../src/data/icaoCountries";
import { typeInfo, KNOWN_TYPE_CODES } from "../src/data/aircraftTypes";
import { airlineFromCallsign, flightNumber } from "../src/data/airlines";
import { parseAdsbdbAircraft, parseAdsbdbRoute, parsePlanespotters } from "../src/data/enrichment";
import { classifyQuery } from "../src/ui/search";
import { altitudeRgb } from "../src/util/colors";
import { DemoSimulation } from "../src/data/providers/demo";
import type { AircraftState } from "../src/data/model";

const VIE = { lat: 48.1103, lon: 16.5697 };
const CDG = { lat: 49.0097, lon: 2.5479 };

describe("geo", () => {
  it("measures Vienna to Paris CDG within 1 %", () => {
    // Great-circle distance VIE–CDG is about 1 034 km.
    expect(distanceM(VIE, CDG) / 1000).toBeGreaterThan(1020);
    expect(distanceM(VIE, CDG) / 1000).toBeLessThan(1045);
  });

  it("round-trips destinationPoint and bearing", () => {
    const p = destinationPoint(VIE, 287, 100_000);
    expect(distanceM(VIE, p)).toBeCloseTo(100_000, -1);
    expect(bearingDeg(VIE, p)).toBeCloseTo(287, 0);
  });

  it("projects a point onto a route", () => {
    const mid = greatCirclePoints(VIE, CDG, 2)[1];
    const { alongM, crossM } = routeProjection(VIE, CDG, mid);
    expect(alongM / distanceM(VIE, CDG)).toBeCloseTo(0.5, 2);
    expect(crossM).toBeLessThan(10);
  });
});

describe("readsb parser", () => {
  const now = 1_800_000_000_000;
  const json = {
    now: now - 5000, // server clock skewed: must not matter
    ac: [
      { hex: "440C9B", flight: "AUA123  ", r: "OE-LBX", t: "a20n", alt_baro: 34000, alt_geom: 34350, gs: 452, track: 287, baro_rate: 1216, squawk: "2341", category: "A3", lat: 48.6, lon: 15.2, seen_pos: 2.5, type: "adsb_icao", nav_altitude_mcp: 37008 },
      { hex: "3c6444", alt_baro: "ground", gs: 12, track: 90, lat: 50.03, lon: 8.57, seen_pos: 1, type: "mlat", mlat: ["lat", "lon"] },
      { hex: "abc123", lat: 10 }, // no longitude: dropped
      { hex: "<img>", lat: 1, lon: 1 }, // not an ICAO address: dropped
      { hex: "~2a0001", lastPosition: { lat: 47, lon: 11, seen_pos: 30 }, type: "tisb_other" },
      { hex: "4ca123", lat: 53, lon: -6, seen_pos: 300 }, // too stale
    ],
  };
  const snap = parseReadsb(json, "adsblol", now);

  it("keeps valid aircraft only", () => {
    expect(snap.aircraft.map((a) => a.hex)).toEqual(["440c9b", "3c6444", "~2a0001"]);
  });

  it("normalises fields", () => {
    const a = snap.aircraft[0];
    expect(a.callsign).toBe("AUA123");
    expect(a.typeCode).toBe("A20N");
    expect(a.altBaroFt).toBe(34000);
    expect(a.navAltFt).toBe(37008);
    expect(a.posTime).toBe(now - 2500);
    expect(a.source).toBe("adsb");
  });

  it("understands ground and MLAT", () => {
    const g = snap.aircraft[1];
    expect(g.onGround).toBe(true);
    expect(g.altBaroFt).toBeUndefined();
    expect(g.source).toBe("mlat");
    expect(snap.aircraft[2].source).toBe("tisb");
  });

  it("accepts the older 'aircraft' key", () => {
    expect(parseReadsb({ aircraft: [{ hex: "440001", lat: 1, lon: 2 }] }, "x", now).aircraft).toHaveLength(1);
  });
});

describe("OpenSky parser", () => {
  it("converts SI units and categories", () => {
    const s = parseOpenSky(
      { time: 1000, states: [["440c9b", "AUA123  ", "Austria", 998, 999, 15.2, 48.6, 10363.2, false, 232.5, 287, 6.18, null, 10470, "2341", false, 0, 4]] },
      2_000_000,
    );
    const a = s.aircraft[0];
    expect(a.altBaroFt).toBeCloseTo(34000, -1);
    expect(a.gsKt).toBeCloseTo(452, 0);
    expect(a.baroRateFpm).toBeCloseTo(1216, -1);
    expect(a.category).toBe("A3");
    expect(a.posTime).toBe(2_000_000 - 2000);
    expect(a.originCountry).toBe("Austria");
  });
});

function state(p: Partial<AircraftState>): AircraftState {
  return { hex: "440c9b", lat: 48, lon: 16, posTime: 0, onGround: false, source: "adsb", provider: "t", ...p };
}

describe("dead reckoning", () => {
  it("moves along the track at ground speed", () => {
    const t = new Track(state({ gsKt: 400, track: 90, altBaroFt: 30000, posTime: 0 }), 0);
    const p = t.predictRaw(10_000);
    expect(distanceM({ lat: 48, lon: 16 }, p)).toBeCloseTo(400 * 0.514444 * 10, -1);
    expect(p.heading).toBeCloseTo(90, 5);
  });

  it("stops the climb at the selected altitude", () => {
    const t = new Track(state({ gsKt: 300, track: 0, altBaroFt: 36800, baroRateFpm: 2000, navAltFt: 37000 }), 0);
    expect(t.predictRaw(15_000).altFt).toBeCloseTo(37000, 0);
  });

  it("follows a turn and banks into it", () => {
    const t = new Track(state({ gsKt: 250, track: 0, trackRate: 3, altBaroFt: 8000 }), 0);
    const p = t.predictRaw(20_000);
    expect(p.heading).toBeCloseTo(60, 0);
    expect(p.roll).toBeGreaterThan(20);
  });

  it("caps extrapolation for stale fixes", () => {
    const t = new Track(state({ gsKt: 400, track: 0, altBaroFt: 30000 }), 0);
    expect(distanceM({ lat: 48, lon: 16 }, t.predictRaw(600_000))).toBeLessThan(400 * 0.514444 * 46);
  });

  it("hides small jumps with a fading correction", () => {
    const t = new Track(state({ gsKt: 400, track: 90, altBaroFt: 30000 }), 0);
    t.update(state({ gsKt: 400, track: 90, altBaroFt: 30000, posTime: 5000, lon: 16.04, lat: 48.002 }), 5000);
    const before = t.predict(5000);
    const shown = t.predict(5001);
    expect(distanceM(before, shown)).toBeLessThan(100);
    const settled = t.predict(10_000);
    const raw = t.predictRaw(10_000);
    expect(distanceM(settled, raw)).toBeLessThan(1);
  });
});

describe("tracker", () => {
  it("adds, updates, prunes stale and flags emergencies once", () => {
    const tr = new Tracker();
    const now = Date.now();
    const r1 = tr.ingest({ aircraft: [state({ posTime: now, squawk: "7700" })], receivedAt: now }, { lat: 48, lon: 16, radiusNm: 100 }, now);
    expect(r1.added).toEqual(["440c9b"]);
    expect(r1.emergencies).toHaveLength(1);
    const r2 = tr.ingest({ aircraft: [state({ posTime: now + 5000, squawk: "7700" })], receivedAt: now + 5000 }, undefined, now + 5000);
    expect(r2.emergencies).toHaveLength(0);
    const r3 = tr.ingest({ aircraft: [], receivedAt: now + 70_000 }, undefined, now + 70_000);
    expect(r3.removed).toEqual(["440c9b"]);
  });

  it("drops aircraft outside a new area but keeps the pinned one", () => {
    const tr = new Tracker();
    const now = Date.now();
    tr.ingest({ aircraft: [state({ hex: "440001", posTime: now }), state({ hex: "440002", posTime: now })], receivedAt: now }, undefined, now);
    tr.pinned.add("440002");
    const r = tr.ingest({ aircraft: [], receivedAt: now }, { lat: 51.5, lon: -0.1, radiusNm: 100 }, now);
    expect(r.removed).toEqual(["440001"]);
    expect(tr.tracks.has("440002")).toBe(true);
  });
});

describe("reference data", () => {
  it("maps ICAO addresses to states of registry", () => {
    expect(ICAO_BLOCKS_SORTED).toBe(true);
    expect(countryForHex("440c9b")?.iso).toBe("AT");
    expect(countryForHex("3c6444")?.iso).toBe("DE");
    expect(countryForHex("a1b2c3")?.iso).toBe("US");
    expect(countryForHex("4b1800")?.iso).toBe("CH");
    expect(countryForHex("06a0aa")?.iso).toBe("QA");
    expect(countryForHex("zzzzzz")).toBeUndefined();
  });

  it("knows common types with sane specs", () => {
    expect(typeInfo("a20n")?.name).toBe("Airbus A320neo");
    expect(typeInfo("B77W")?.shape).toBe("wide");
    expect(typeInfo("A388")?.wake).toBe("J");
    for (const code of KNOWN_TYPE_CODES) {
      const t = typeInfo(code)!;
      if (t.specs?.len && t.specs.span) {
        expect(t.specs.len, code).toBeGreaterThan(5);
        expect(t.specs.len, code).toBeLessThan(90);
        expect(t.specs.span / t.specs.len, code).toBeLessThan(1.6);
      }
      if (t.specs?.mtowT) {
        const w = t.specs.mtowT;
        // ICAO wake categories: L ≤ 7 t, M up to 136 t, H above.
        if (t.wake === "L") expect(w, code).toBeLessThanOrEqual(7);
        if (t.wake === "M") expect(w, code).toBeLessThanOrEqual(136);
        if (t.wake === "H") expect(w, code).toBeGreaterThan(136);
      }
    }
  });

  it("turns callsigns into flight numbers", () => {
    expect(airlineFromCallsign("AUA123")?.name).toBe("Austrian Airlines");
    expect(flightNumber("AUA123")).toBe("OS 123");
    expect(flightNumber("DLH4AB")).toBeUndefined();
  });

  it("classifies search queries", () => {
    expect(classifyQuery("440c9b")).toBe("hex");
    expect(classifyQuery("OE-LBX")).toBe("reg");
    expect(classifyQuery("N123AB")).toBe("reg");
    expect(classifyQuery("dlh400")).toBe("callsign");
    expect(classifyQuery("Wien")).toBe("callsign");
  });

  it("colours altitudes from warm to cool", () => {
    const [r0, , b0] = altitudeRgb(0);
    const [r1, , b1] = altitudeRgb(38000);
    expect(r0).toBeGreaterThan(b0);
    expect(b1).toBeGreaterThan(r1);
  });
});

describe("enrichment parsers", () => {
  it("reads adsbdb aircraft and routes", () => {
    const a = parseAdsbdbAircraft({ response: { aircraft: { type: "A320 271N", icao_type: "A20N", manufacturer: "Airbus", registration: "OE-LBX", registered_owner: "Austrian Airlines" } } });
    expect(a).toMatchObject({ typeName: "A320 271N", typeCode: "A20N", registration: "OE-LBX" });
    const r = parseAdsbdbRoute({ response: { flightroute: { callsign_iata: "OS123", airline: { name: "Austrian Airlines", iata: "OS", country_iso: "AT" },
      origin: { iata_code: "VIE", icao_code: "LOWW", name: "Vienna International Airport", latitude: 48.11, longitude: 16.57 },
      destination: { iata_code: "CDG", icao_code: "LFPG", name: "Charles de Gaulle", latitude: 49.01, longitude: 2.55 } } } });
    expect(r?.origin.iata).toBe("VIE");
    expect(r?.airline?.countryIso).toBe("AT");
    expect(parseAdsbdbRoute({ response: "unknown callsign" })).toBeUndefined();
  });

  it("rejects non-https photo links", () => {
    expect(parsePlanespotters({ photos: [{ thumbnail: { src: "https://t.plnspttrs.net/a.jpg" }, link: "javascript:alert(1)" }] })).toBeUndefined();
    expect(parsePlanespotters({ photos: [{ thumbnail: { src: "https://t.plnspttrs.net/a.jpg" }, link: "https://www.planespotters.net/photo/1", photographer: "X" }] })?.photographer).toBe("X");
  });
});

describe("demo simulation", () => {
  it("fills the sky around Vienna with plausible flights", async () => {
    const d = new DemoSimulation();
    const snap = await d.fetchArea({ lat: 48.2, lon: 16.4, radiusNm: 250 });
    expect(snap.aircraft.length).toBeGreaterThan(30);
    for (const a of snap.aircraft) {
      expect(a.hex).toMatch(/^[0-9a-f]{6}$/);
      expect(a.altBaroFt ?? 0).toBeLessThanOrEqual(43000);
      expect(typeInfo(a.typeCode), a.typeCode).toBeDefined();
    }
    const withRoute = snap.aircraft.find((a) => d.routeFor(a.callsign));
    expect(withRoute).toBeDefined();
  });
});
