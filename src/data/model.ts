export type PositionSource = "adsb" | "mlat" | "tisb" | "adsr" | "modes" | "adsc" | "flarm" | "other" | "sim";

/** One aircraft as reported by a live feed, normalised across providers. */
export interface AircraftState {
  hex: string; // ICAO 24-bit address, lower-case; "~" prefix = non-ICAO (TIS-B)
  callsign?: string;
  registration?: string;
  typeCode?: string; // ICAO type designator, e.g. A20N
  typeDesc?: string; // provider description, e.g. "AIRBUS A-320neo"
  operator?: string; // registered owner / operator from the provider DB
  year?: string;
  category?: string; // ADS-B emitter category A0…D7
  lat: number;
  lon: number;
  posTime: number; // epoch ms (local clock) of the position fix
  onGround: boolean;
  altBaroFt?: number; // pressure altitude (1013.25 hPa reference)
  altGeomFt?: number; // GNSS altitude above the WGS84 ellipsoid
  gsKt?: number;
  track?: number; // degrees true
  trackRate?: number; // degrees per second, + = right turn
  roll?: number; // degrees, + = right wing down
  baroRateFpm?: number;
  geomRateFpm?: number;
  squawk?: string;
  emergency?: string;
  iasKt?: number;
  tasKt?: number;
  mach?: number;
  oatC?: number;
  windDir?: number;
  windKt?: number;
  navAltFt?: number; // selected altitude (MCP/FCU)
  navHeading?: number;
  navQnh?: number;
  trueHeading?: number;
  source: PositionSource;
  dbFlags?: number; // bit 1 military, 2 interesting, 4 PIA, 8 LADD
  rssi?: number;
  messages?: number;
  originCountry?: string; // OpenSky reports this directly
  provider: string;
}

export interface FeedSnapshot {
  aircraft: AircraftState[];
  receivedAt: number;
}

export interface AreaQuery {
  lat: number;
  lon: number;
  radiusNm: number;
}

export const DB_FLAG_MILITARY = 1;
export const DB_FLAG_INTERESTING = 2;
export const DB_FLAG_PIA = 4;
export const DB_FLAG_LADD = 8;

/** Altitude used for display and filtering: pressure altitude, else GNSS. */
export function displayAltFt(s: AircraftState): number | undefined {
  if (s.onGround) return 0;
  return s.altBaroFt ?? s.altGeomFt;
}

export function verticalRateFpm(s: AircraftState): number | undefined {
  return s.baroRateFpm ?? s.geomRateFpm;
}

export function isEmergencySquawk(squawk?: string): boolean {
  return squawk === "7500" || squawk === "7600" || squawk === "7700";
}
