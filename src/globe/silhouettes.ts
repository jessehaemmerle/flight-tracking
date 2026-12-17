import type { Shape } from "../data/aircraftTypes";
import { airframeFor, halfWidth, surfaceOutline, type Airframe } from "./airframes";

type Pt = [number, number];

interface Layout {
  cx: number;
  cy: number;
  scaleX: number; // px per unit along the fuselage
  scaleZ: number; // px per unit across
}

const toPx = (l: Layout, x: number, z: number): Pt => [l.cx + z * l.scaleZ, l.cy - x * l.scaleX];

function partsOf(a: Airframe, l: Layout) {
  const under: Pt[][] = [];
  const over: Pt[][] = [];
  const lines: Pt[][] = [];
  const circles: { c: Pt; r: number }[] = [];

  if (a.box) {
    const { len, width } = a.box;
    const x0 = a.sphere ? -len / 2 : len / 2;
    const rect: Pt[] = [toPx(l, x0, -width / 2), toPx(l, x0, width / 2), toPx(l, x0 - len, width / 2), toPx(l, x0 - len, -width / 2)];
    (a.sphere ? under : over).push(rect);
  }
  if (a.sphere) circles.push({ c: toPx(l, 0, 0), r: a.sphere.r * l.scaleZ });

  const highWing = a.wing && a.fuselage.length > 0 && a.wing.y > 0.03;
  if (a.wing) {
    for (const side of [1, -1] as const) (highWing ? over : under).push(surfaceOutline(a.wing, side).map(([x, z]) => toPx(l, x, z)));
  }
  for (const e of a.engines) {
    if (e.z === 0 && e.prop) {
      lines.push([toPx(l, e.x + 0.01, -e.prop), toPx(l, e.x + 0.01, e.prop)]);
      continue;
    }
    if (e.z === 0) continue; // tail engine hidden under the fin in top view
    const nacelle: Pt[] = [toPx(l, e.x, e.z - e.r), toPx(l, e.x, e.z + e.r), toPx(l, e.x - e.len, e.z + e.r * 0.8), toPx(l, e.x - e.len, e.z - e.r * 0.8)];
    (highWing ? over : under).push(nacelle);
    if (e.prop) lines.push([toPx(l, e.x + 0.01, e.z - e.prop), toPx(l, e.x + 0.01, e.z + e.prop)]);
  }
  const tTail = a.hstab && a.hstab.y > 0.1;
  if (a.hstab) for (const side of [1, -1] as const) (tTail ? over : under).push(surfaceOutline(a.hstab, side).map(([x, z]) => toPx(l, x, z)));
  if (a.fuselage.length) {
    const right = a.fuselage.map(([x, r]) => toPx(l, x, r));
    const left = [...a.fuselage].reverse().map(([x, r]) => toPx(l, x, -r));
    const body = [...right, ...left];
    // Body sits between the low surfaces and high-wing / T-tail parts.
    under.push(body);
  }
  if (a.rotor) {
    circles.push({ c: toPx(l, 0.18, 0), r: a.rotor.r * l.scaleZ });
    for (let i = 0; i < a.rotor.blades; i++) {
      const ang = (i / a.rotor.blades) * Math.PI * 2 + Math.PI / 4;
      lines.push([toPx(l, 0.18, 0), toPx(l, 0.18 + Math.cos(ang) * a.rotor.r * (l.scaleZ / l.scaleX), Math.sin(ang) * a.rotor.r)]);
    }
  }
  return { under, over, lines, circles };
}

function tracePoly(ctx: CanvasRenderingContext2D, poly: Pt[]) {
  ctx.beginPath();
  poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export interface DrawOptions {
  cx: number;
  cy: number;
  lengthPx: number;
  /** Real span / real length, to draw a specific type to scale. */
  aspect?: number;
  fill: string;
  outline: string;
  outlineWidth: number;
  /** Draw every part's edge instead of one merged outline (technical drawing). */
  detailed?: boolean;
  rotorFill?: string;
}

export function drawAirframe(ctx: CanvasRenderingContext2D, a: Airframe, o: DrawOptions) {
  const hw = halfWidth(a);
  const scaleZ = o.aspect && a.wing ? (o.lengthPx * o.aspect) / (2 * (a.wing.halfSpan || hw)) : o.lengthPx;
  const l: Layout = { cx: o.cx, cy: o.cy, scaleX: o.lengthPx, scaleZ };
  const { under, over, lines, circles } = partsOf(a, l);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  for (const c of circles) {
    ctx.beginPath();
    ctx.arc(c.c[0], c.c[1], c.r, 0, Math.PI * 2);
    ctx.fillStyle = o.rotorFill ?? "rgba(255,255,255,0.18)";
    ctx.fill();
    ctx.lineWidth = o.outlineWidth * 0.6;
    ctx.strokeStyle = o.outline;
    ctx.stroke();
  }

  if (o.detailed) {
    for (const poly of [...under, ...over]) {
      tracePoly(ctx, poly);
      ctx.fillStyle = o.fill;
      ctx.fill();
      ctx.lineWidth = o.outlineWidth;
      ctx.strokeStyle = o.outline;
      ctx.stroke();
    }
  } else {
    for (const group of [under, over]) {
      ctx.lineWidth = o.outlineWidth * 2;
      ctx.strokeStyle = o.outline;
      for (const poly of group) {
        tracePoly(ctx, poly);
        ctx.stroke();
      }
      ctx.fillStyle = o.fill;
      for (const poly of group) {
        tracePoly(ctx, poly);
        ctx.fill();
      }
    }
  }
  ctx.lineWidth = Math.max(1, o.outlineWidth * 0.9);
  ctx.strokeStyle = o.detailed ? o.outline : o.fill;
  for (const [a1, b1] of lines) {
    ctx.beginPath();
    ctx.moveTo(a1[0], a1[1]);
    ctx.lineTo(b1[0], b1[1]);
    ctx.stroke();
  }
}

const iconCache = new Map<string, HTMLCanvasElement>();
export const ICON_PX = 128;

/** White aircraft on a dark outline; Cesium tints it per altitude via billboard.color. */
export function aircraftIcon(shape: Shape, engines: number): HTMLCanvasElement {
  const key = `${shape}:${engines}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = ICON_PX;
  const ctx = canvas.getContext("2d")!;
  const a = airframeFor(shape, engines);
  const hw = halfWidth(a);
  const lengthPx = Math.min(ICON_PX * 0.86, (ICON_PX * 0.86) / (2 * hw));
  drawAirframe(ctx, a, {
    cx: ICON_PX / 2,
    cy: ICON_PX / 2,
    lengthPx,
    fill: "#ffffff",
    outline: "rgba(6,12,24,0.85)",
    outlineWidth: ICON_PX / 40,
    rotorFill: "rgba(255,255,255,0.22)",
  });
  iconCache.set(key, canvas);
  return canvas;
}

/** Ring drawn around the selected aircraft. */
export function ringIcon(color: string, dashed = false): HTMLCanvasElement {
  const key = `ring:${color}:${dashed}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = ICON_PX;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  if (dashed) ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(ICON_PX / 2, ICON_PX / 2, ICON_PX / 2 - 6, 0, Math.PI * 2);
  ctx.stroke();
  iconCache.set(key, c);
  return c;
}

export function dotIcon(): HTMLCanvasElement {
  const hit = iconCache.get("dot");
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "rgba(6,12,24,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(16, 16, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  iconCache.set("dot", c);
  return c;
}
