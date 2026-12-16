import type { AircraftState, AreaQuery, FeedSnapshot } from "../model";
import { AIRPORTS, airportByIcao, type Airport } from "../airports";
import { bearingDeg, destinationPoint, distanceM, NM_TO_M, type LatLon } from "../../util/geo";
import type { LookupKind, Provider } from "./index";

/** Deterministic PRNG so the demo sky looks the same on every reload. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Carrier {
  icao: string;
  hexBase: number;
  regPrefix: string;
  types: string[];
}

const CARRIERS: Record<string, Carrier[]> = {
  AT: [
    { icao: "AUA", hexBase: 0x440100, regPrefix: "OE-L", types: ["A20N", "A320", "A321", "E195", "DH8D", "B772", "B763"] },
    { icao: "LDM", hexBase: 0x4d2300, regPrefix: "9H-L", types: ["A320"] },
  ],
  DE: [
    { icao: "DLH", hexBase: 0x3c4800, regPrefix: "D-A", types: ["A20N", "A321", "A359", "B748", "A388", "CRJ9", "A333"] },
    { icao: "EWG", hexBase: 0x3c5600, regPrefix: "D-A", types: ["A320", "A319", "A20N"] },
    { icao: "CFG", hexBase: 0x3c6600, regPrefix: "D-A", types: ["A21N", "A339"] },
  ],
  CH: [{ icao: "SWR", hexBase: 0x4b1800, regPrefix: "HB-J", types: ["BCS3", "BCS1", "A20N", "A333", "B77W"] }],
  GB: [
    { icao: "BAW", hexBase: 0x400800, regPrefix: "G-E", types: ["A320", "A20N", "B77W", "B789", "A35K"] },
    { icao: "EZY", hexBase: 0x406000, regPrefix: "G-U", types: ["A20N", "A319", "A320"] },
  ],
  IE: [{ icao: "RYR", hexBase: 0x4ca800, regPrefix: "EI-D", types: ["B738", "B38M"] }],
  FR: [{ icao: "AFR", hexBase: 0x392000, regPrefix: "F-H", types: ["A20N", "A359", "B77W", "BCS3"] }],
  NL: [{ icao: "KLM", hexBase: 0x484000, regPrefix: "PH-B", types: ["B738", "E295", "B789", "B77W"] }],
  BE: [{ icao: "BEL", hexBase: 0x44d000, regPrefix: "OO-S", types: ["A320", "A333"] }],
  ES: [
    { icao: "IBE", hexBase: 0x343000, regPrefix: "EC-N", types: ["A20N", "A359"] },
    { icao: "VLG", hexBase: 0x345000, regPrefix: "EC-M", types: ["A320", "A20N"] },
  ],
  PT: [{ icao: "TAP", hexBase: 0x495000, regPrefix: "CS-T", types: ["A20N", "A339"] }],
  IT: [{ icao: "ITY", hexBase: 0x300400, regPrefix: "EI-D", types: ["A20N", "A359"] }],
  DK: [{ icao: "SAS", hexBase: 0x45a000, regPrefix: "OY-K", types: ["A20N", "CRJ9"] }],
  SE: [{ icao: "SAS", hexBase: 0x4aa000, regPrefix: "SE-R", types: ["A20N"] }],
  NO: [{ icao: "NAX", hexBase: 0x478400, regPrefix: "LN-N", types: ["B738", "B38M"] }],
  FI: [{ icao: "FIN", hexBase: 0x461f00, regPrefix: "OH-L", types: ["A321", "E190", "A359"] }],
  PL: [{ icao: "LOT", hexBase: 0x489000, regPrefix: "SP-L", types: ["B38M", "E195", "B789"] }],
  CZ: [{ icao: "TVS", hexBase: 0x49d000, regPrefix: "OK-S", types: ["B38M", "B738"] }],
  HU: [{ icao: "WZZ", hexBase: 0x471f00, regPrefix: "HA-L", types: ["A21N", "A321", "A20N"] }],
  HR: [{ icao: "CTN", hexBase: 0x501d00, regPrefix: "9A-C", types: ["BCS3", "DH8D"] }],
  RS: [{ icao: "ASL", hexBase: 0x4c0100, regPrefix: "YU-A", types: ["A320", "AT76"] }],
  RO: [{ icao: "ROT", hexBase: 0x4a0800, regPrefix: "YR-B", types: ["B38M", "AT76"] }],
  GR: [{ icao: "AEE", hexBase: 0x468400, regPrefix: "SX-N", types: ["A20N", "A21N"] }],
  TR: [
    { icao: "THY", hexBase: 0x4bb000, regPrefix: "TC-L", types: ["A21N", "B38M", "A359", "B77W"] },
    { icao: "PGT", hexBase: 0x4bc800, regPrefix: "TC-N", types: ["A20N", "A21N"] },
  ],
  CY: [{ icao: "CYP", hexBase: 0x4c8100, regPrefix: "5B-D", types: ["A20N"] }],
  AE: [{ icao: "UAE", hexBase: 0x896100, regPrefix: "A6-E", types: ["A388", "B77W"] }],
  QA: [{ icao: "QTR", hexBase: 0x06a000, regPrefix: "A7-A", types: ["A359", "B77W", "B788"] }],
  US: [
    { icao: "UAL", hexBase: 0xa10000, regPrefix: "N", types: ["B789", "B763", "B772"] },
    { icao: "DAL", hexBase: 0xa20000, regPrefix: "N", types: ["A339", "B764", "A359"] },
  ],
};

const CRUISE_KT: Record<string, number> = { DH8D: 300, AT76: 280, CRJ9: 440, E195: 440, E190: 440, E295: 450 };
const CRUISE_FT: Record<string, number> = { DH8D: 25000, AT76: 23000 };
const WIDEBODY = new Set(["B772", "B763", "B764", "A359", "A35K", "B748", "A388", "A333", "A339", "B77W", "B789", "B788"]);

interface DemoFlight {
  hex: string;
  callsign: string;
  registration: string;
  typeCode: string;
  category: string;
  origin: Airport;
  dest: Airport;
  distM: number;
  cruiseFt: number;
  cruiseKt: number;
  durationS: number;
  periodS: number;
  offsetS: number;
  squawk: string;
}

interface LocalFlight {
  hex: string;
  callsign: string;
  registration: string;
  typeCode: string;
  category: string;
  center: LatLon;
  radiusM: number;
  altFt: number;
  speedKt: number;
  phase: number;
  clockwise: boolean;
}

export interface DemoRoute {
  origin: Airport;
  dest: Airport;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** "D-A" → D-AXYZ, "OE-L" → OE-LXY: one-letter nationality marks take four letters. */
function makeRegistration(prefix: string, letter: () => string): string {
  const [nation, start = ""] = prefix.split("-");
  const suffixLen = nation.length === 1 ? 4 : 3;
  let suffix = start;
  while (suffix.length < suffixLen) suffix += letter();
  return `${nation}-${suffix}`;
}

export class DemoSimulation implements Provider {
  id = "demo";
  name = "Demo-Simulation";
  homepage = "";
  attribution = "Simulierte Flüge";
  intervalMs = 2_000;
  maxRadiusNm = 250;
  live = false;

  private flights: DemoFlight[] = [];
  private locals: LocalFlight[] = [];
  private routes = new Map<string, DemoRoute>();

  constructor() {
    const rnd = mulberry32(20261216);
    const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
    const pairs: [string, string][] = [];
    const vie = airportByIcao.get("LOWW")!;
    // Hub traffic out of Vienna plus a dense web of European pairs.
    for (const a of AIRPORTS) if (a.icao !== "LOWW") pairs.push(["LOWW", a.icao], [a.icao, "LOWW"]);
    for (let i = 0; i < 220; i++) {
      const a = pick(AIRPORTS);
      const b = pick(AIRPORTS);
      if (a.icao !== b.icao) pairs.push([a.icao, b.icao]);
    }
    const used = new Set<string>();
    let serial = 0;
    for (const [o, d] of pairs) {
      const origin = airportByIcao.get(o)!;
      const dest = airportByIcao.get(d)!;
      const carriers = CARRIERS[origin.country] ?? CARRIERS[dest.country];
      if (!carriers) continue;
      const carrier = pick(carriers);
      const distM = distanceM(origin, dest);
      if (distM < 150_000) continue;
      let typeCode = pick(carrier.types);
      if (distM > 4_500_000 && !WIDEBODY.has(typeCode)) typeCode = carrier.types.find((t) => WIDEBODY.has(t)) ?? typeCode;
      if (distM < 2_000_000 && WIDEBODY.has(typeCode) && rnd() < 0.8) typeCode = carrier.types[0];
      const cruiseKt = CRUISE_KT[typeCode] ?? (WIDEBODY.has(typeCode) ? 490 : 450);
      const distNm = distM / NM_TO_M;
      // Short hops never reach the long-haul flight levels.
      const cruiseFt = Math.min(CRUISE_FT[typeCode] ?? 37000 + Math.round(rnd() * 4) * 1000, Math.max(9000, Math.round(distNm * 110 / 1000) * 1000));
      const durationS = (distNm / (cruiseKt * 0.88)) * 3600 + 600;
      let num = 100 + Math.floor(rnd() * 1800);
      while (used.has(`${carrier.icao}${num}`)) num++;
      used.add(`${carrier.icao}${num}`);
      serial++;
      const hexNum = carrier.hexBase + serial * 7 + Math.floor(rnd() * 5);
      this.flights.push({
        hex: hexNum.toString(16).padStart(6, "0"),
        callsign: `${carrier.icao}${num}`,
        registration: carrier.regPrefix === "N"
          ? `N${100 + Math.floor(rnd() * 899)}${pick([...LETTERS])}${pick([...LETTERS])}`
          : makeRegistration(carrier.regPrefix, () => pick([...LETTERS])),
        typeCode,
        category: typeCode === "A388" || typeCode === "B748" || WIDEBODY.has(typeCode) ? "A5" : typeCode === "DH8D" || typeCode === "AT76" ? "A2" : "A3",
        origin,
        dest,
        distM,
        cruiseFt,
        cruiseKt,
        durationS,
        periodS: durationS + 2400 + rnd() * 3600,
        offsetS: rnd() * 100_000,
        squawk: String(1000 + Math.floor(rnd() * 6777)).replace(/[89]/g, "1"),
      });
      this.routes.set(`${carrier.icao}${num}`, { origin, dest });
    }
    // Light aircraft and helicopters around Vienna so low levels are populated.
    const locals: [string, string, string, number, number][] = [
      ["DA40", "OEDXA", "A1", 3500, 115],
      ["C172", "OEKSB", "A1", 2500, 100],
      ["DA42", "OEFTW", "A1", 6500, 150],
      ["EC35", "OEXCH", "A7", 1800, 120],
      ["PC12", "OEELF", "A1", 14000, 250],
      ["C25B", "OEGBA", "A2", 24000, 380],
    ];
    locals.forEach(([typeCode, reg, category, altFt, speedKt], i) => {
      const center = destinationPoint(vie, rnd() * 360, 20_000 + rnd() * 90_000);
      this.locals.push({
        hex: (0x440a00 + i * 13).toString(16),
        callsign: reg,
        registration: `${reg.slice(0, 2)}-${reg.slice(2)}`,
        typeCode,
        category,
        center,
        radiusM: 6_000 + rnd() * 18_000,
        altFt,
        speedKt,
        phase: rnd() * Math.PI * 2,
        clockwise: rnd() < 0.5,
      });
    });
  }

  routeFor(callsign?: string): DemoRoute | undefined {
    return callsign ? this.routes.get(callsign) : undefined;
  }

  private stateAt(f: DemoFlight, nowMs: number): AircraftState | undefined {
    const t = ((nowMs / 1000 + f.offsetS) % f.periodS) - 300; // 5 min taxi out
    if (t < 0 || t > f.durationS - 300) return undefined;
    const frac = t / (f.durationS - 600);
    const s = Math.min(1, Math.max(0, frac)) * f.distM;
    const distNm = f.distM / NM_TO_M;
    const sNm = s / NM_TO_M;
    // Roughly 3.3 NM per 1000 ft in the climb, 3 NM per 1000 ft in the descent.
    const climbFt = (sNm / 3.3) * 1000;
    const descFt = ((distNm - sNm) / 3.0) * 1000;
    const altFt = Math.max(0, Math.min(f.cruiseFt, climbFt, descFt));
    const pos = destinationPoint(f.origin, bearingDeg(f.origin, f.dest), s);
    const ahead = destinationPoint(f.origin, bearingDeg(f.origin, f.dest), Math.min(f.distM, s + 2000));
    const track = s >= f.distM - 2000 ? bearingDeg(f.origin, f.dest) : bearingDeg(pos, ahead);
    const speedFrac = f.cruiseFt ? altFt / f.cruiseFt : 0;
    const gsKt = Math.round(150 + speedFrac * (f.cruiseKt - 150));
    const climbing = climbFt < f.cruiseFt && climbFt <= descFt;
    const descending = descFt < f.cruiseFt && descFt < climbFt;
    const rate = climbing ? (gsKt / 3.3 / 60) * 1000 : descending ? -(gsKt / 3.0 / 60) * 1000 : 0;
    const onGround = altFt < 50;
    return {
      hex: f.hex,
      callsign: f.callsign,
      registration: f.registration,
      typeCode: f.typeCode,
      category: f.category,
      lat: pos.lat,
      lon: pos.lon,
      posTime: nowMs,
      onGround,
      altBaroFt: onGround ? undefined : Math.round(altFt / 25) * 25,
      altGeomFt: onGround ? undefined : Math.round(altFt + 350),
      gsKt: onGround ? 20 : gsKt,
      track,
      baroRateFpm: Math.round(rate / 64) * 64,
      squawk: f.squawk,
      navAltFt: climbing ? f.cruiseFt : descending ? 3000 : f.cruiseFt,
      mach: altFt > 24000 ? Number((gsKt / 573).toFixed(3)) : undefined,
      iasKt: Math.round(gsKt * (1 - (altFt / 1000) * 0.016)),
      tasKt: gsKt,
      oatC: Math.round(15 - Math.min(altFt, 36089) * 0.0019812),
      source: "sim",
      provider: this.id,
    };
  }

  private localAt(f: LocalFlight, nowMs: number): AircraftState {
    const circumference = 2 * Math.PI * f.radiusM;
    const speedMs = f.speedKt * 0.514444;
    const angle = f.phase + ((nowMs / 1000) * speedMs * 2 * Math.PI) / circumference * (f.clockwise ? 1 : -1);
    const bearingFromCenter = (angle * 180) / Math.PI;
    const pos = destinationPoint(f.center, bearingFromCenter, f.radiusM);
    const track = (bearingFromCenter + (f.clockwise ? 90 : -90) + 360) % 360;
    return {
      hex: f.hex,
      callsign: f.callsign,
      registration: f.registration,
      typeCode: f.typeCode,
      category: f.category,
      lat: pos.lat,
      lon: pos.lon,
      posTime: nowMs,
      onGround: false,
      altBaroFt: f.altFt,
      altGeomFt: f.altFt + 300,
      gsKt: f.speedKt,
      track,
      trackRate: ((f.clockwise ? 1 : -1) * (speedMs / f.radiusM) * 180) / Math.PI,
      baroRateFpm: 0,
      squawk: "7000",
      source: "sim",
      provider: this.id,
    };
  }

  snapshot(nowMs = Date.now()): AircraftState[] {
    const out: AircraftState[] = [];
    for (const f of this.flights) {
      const s = this.stateAt(f, nowMs);
      if (s) out.push(s);
    }
    for (const f of this.locals) out.push(this.localAt(f, nowMs));
    return out;
  }

  async fetchArea(q: AreaQuery): Promise<FeedSnapshot> {
    const now = Date.now();
    const radiusM = q.radiusNm * NM_TO_M;
    const aircraft = this.snapshot(now).filter((a) => distanceM(q, a) <= radiusM);
    return { aircraft, receivedAt: now };
  }

  async lookup(kind: LookupKind, value: string): Promise<FeedSnapshot> {
    const v = value.toUpperCase().replace(/-/g, "");
    const now = Date.now();
    const aircraft = this.snapshot(now).filter((a) =>
      kind === "hex" ? a.hex.toUpperCase() === v : kind === "callsign" ? a.callsign === v : a.registration?.replace(/-/g, "").toUpperCase() === v,
    );
    return { aircraft, receivedAt: now };
  }
}
