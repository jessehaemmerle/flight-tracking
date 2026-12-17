// Altitude colour scale, shared by markers, trails, models and the altitude
// tape. Warm near the ground, cool and violet at cruise levels. Magenta stays
// reserved for the selected aircraft and its route, as on a navigation display.
export const ALT_STOPS: [ft: number, hex: string][] = [
  [0, "#f39a2b"],
  [3000, "#e9c93a"],
  [8000, "#8bd45a"],
  [14000, "#3cc88a"],
  [22000, "#26bfd0"],
  [30000, "#4c8df6"],
  [38000, "#8c6ff7"],
  [45000, "#b57af0"],
];
export const GROUND_COLOR = "#a39684";
export const SELECT_COLOR = "#ff3fb4";
export const ALERT_COLOR = "#ff4d5e";

const hexToRgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

const STOPS_RGB = ALT_STOPS.map(([ft, h]) => [ft, hexToRgb(h)] as const);
const cache = new Map<number, [number, number, number]>();

/** RGB (0–1) for an altitude in feet; undefined → ground colour. */
export function altitudeRgb(altFt: number | undefined, onGround = false): [number, number, number] {
  if (onGround || altFt === undefined) return hexToRgb(GROUND_COLOR);
  const key = Math.round(Math.max(0, altFt) / 250);
  const hit = cache.get(key);
  if (hit) return hit;
  const ft = key * 250;
  let rgb: [number, number, number] = STOPS_RGB[STOPS_RGB.length - 1][1];
  for (let i = 0; i < STOPS_RGB.length - 1; i++) {
    const [f0, c0] = STOPS_RGB[i];
    const [f1, c1] = STOPS_RGB[i + 1];
    if (ft <= f1) {
      const t = Math.max(0, (ft - f0) / (f1 - f0));
      rgb = [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
      break;
    }
  }
  cache.set(key, rgb);
  return rgb;
}

export function altitudeCss(altFt: number | undefined, onGround = false): string {
  const [r, g, b] = altitudeRgb(altFt, onGround);
  return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`;
}
