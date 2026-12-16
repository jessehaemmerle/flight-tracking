import { FT_TO_M } from "./geo";

const LOCALE = "de-AT";
const nf0 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const nf3 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export type UnitSystem = "aviation" | "metric";

/** German grouping and decimal comma, with a real minus sign. */
export const fmtInt = (v: number) => nf0.format(v).replace("-", "−");
export const fmtDec = (v: number) => nf1.format(v).replace("-", "−");

export function fmtCoord(lat: number, lon: number): string {
  const f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  return `${f.format(Math.abs(lat))}° ${lat >= 0 ? "N" : "S"}, ${f.format(Math.abs(lon))}° ${lon >= 0 ? "O" : "W"}`;
}

const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["de"], { type: "region" }) : undefined;
/** German country name for an ISO code, falling back to the given name. */
export function countryName(iso?: string, fallback?: string): string | undefined {
  if (iso && /^[A-Z]{2}$/i.test(iso)) {
    try {
      return regionNames?.of(iso.toUpperCase()) ?? fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/** "OS123" → "OS 123". */
export function spacedFlightNumber(fn?: string): string | undefined {
  if (!fn) return undefined;
  const m = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(fn.trim().toUpperCase());
  return m ? `${m[1]} ${m[2]}` : fn;
}

export function fmtAltitude(ft: number | undefined, units: UnitSystem, onGround = false): string {
  if (onGround) return "Am Boden";
  if (ft === undefined) return "–";
  return units === "metric" ? `${nf0.format(ft * FT_TO_M)} m` : `${nf0.format(ft)} ft`;
}

/** Secondary unit, shown smaller next to the primary one. */
export function fmtAltitudeAlt(ft: number | undefined, units: UnitSystem): string {
  if (ft === undefined) return "";
  return units === "metric" ? `${nf0.format(ft)} ft` : `${nf0.format(ft * FT_TO_M)} m`;
}

/** Flight level for pressure altitudes above the transition altitude. */
export function flightLevel(ft: number | undefined): string | undefined {
  if (ft === undefined || ft < 6000) return undefined;
  return `FL${String(Math.round(ft / 100)).padStart(3, "0")}`;
}

export function fmtSpeed(kt: number | undefined, units: UnitSystem): string {
  if (kt === undefined) return "–";
  return units === "metric" ? `${nf0.format(kt * 1.852)} km/h` : `${nf0.format(kt)} kt`;
}

export function fmtSpeedAlt(kt: number | undefined, units: UnitSystem): string {
  if (kt === undefined) return "";
  return units === "metric" ? `${nf0.format(kt)} kt` : `${nf0.format(kt * 1.852)} km/h`;
}

export function fmtVRate(fpm: number | undefined, units: UnitSystem): string {
  if (fpm === undefined) return "–";
  const sign = fpm > 0 ? "+" : fpm < 0 ? "−" : "±";
  const v = Math.abs(fpm);
  return units === "metric" ? `${sign}${nf1.format((v * FT_TO_M) / 60)} m/s` : `${sign}${nf0.format(v)} ft/min`;
}

export function fmtDistance(m: number, units: UnitSystem): string {
  if (units === "metric") return m >= 10_000 ? `${nf0.format(m / 1000)} km` : `${nf1.format(m / 1000)} km`;
  return `${nf0.format(m / 1852)} NM`;
}

export function fmtMach(m: number | undefined) {
  return m === undefined ? "–" : `M ${nf3.format(m)}`;
}

export function fmtHeading(deg: number | undefined) {
  return deg === undefined ? "–" : `${String(Math.round(deg) % 360).padStart(3, "0")}°`;
}

const COMPASS = ["N", "NNO", "NO", "ONO", "O", "OSO", "SO", "SSO", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export function compassPoint(deg: number) {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

export function fmtClock(ms: number) {
  return new Date(ms).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
}

export function fmtAgo(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 2) return "gerade eben";
  if (s < 60) return `vor ${s} s`;
  return `vor ${Math.round(s / 60)} min`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
