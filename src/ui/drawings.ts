import type { HistoryPoint } from "../data/tracker";
import type { TypeInfo } from "../data/aircraftTypes";
import { airframeFor, halfWidth } from "../globe/airframes";
import { drawAirframe } from "../globe/silhouettes";
import { altitudeCss, ALT_STOPS } from "../util/colors";
import { fmtClock, fmtDec } from "../util/format";

function setupCanvas(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || canvas.width;
  const h = canvas.clientHeight || canvas.height;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/** Altitude (area, coloured by the altitude scale) and ground speed over time. */
export function drawProfile(canvas: HTMLCanvasElement, history: HistoryPoint[]) {
  const { ctx, w, h } = setupCanvas(canvas);
  const pts = history.filter((p) => Number.isFinite(p.altFt));
  ctx.font = '10px "B612", system-ui';
  if (pts.length < 2) {
    ctx.fillStyle = "#63768f";
    ctx.fillText("Verlauf wird aufgezeichnet …", 4, h / 2);
    return;
  }
  const padL = 34, padR = 34, padT = 8, padB = 16;
  const t0 = pts[0].t;
  const t1 = pts[pts.length - 1].t;
  const span = Math.max(1, t1 - t0);
  const maxAlt = Math.max(5000, ...pts.map((p) => p.altFt)) * 1.08;
  const maxSpd = Math.max(100, ...pts.map((p) => p.gsKt ?? 0)) * 1.1;
  const X = (t: number) => padL + ((t - t0) / span) * (w - padL - padR);
  const YA = (a: number) => padT + (1 - a / maxAlt) * (h - padT - padB);
  const YS = (s: number) => padT + (1 - s / maxSpd) * (h - padT - padB);

  // Grid every 10 000 ft.
  ctx.strokeStyle = "rgba(150,182,220,0.12)";
  ctx.fillStyle = "#63768f";
  ctx.lineWidth = 1;
  for (let a = 0; a <= maxAlt; a += maxAlt > 25000 ? 10000 : 5000) {
    const y = Math.round(YA(a)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(a ? `${a / 1000}k` : "0", 4, y + 3);
  }
  // Altitude area with the same colour scale as the map.
  const grad = ctx.createLinearGradient(0, YA(0), 0, YA(Math.min(maxAlt, 45000)));
  for (const [ft, col] of ALT_STOPS) if (ft <= maxAlt) grad.addColorStop(Math.min(1, ft / Math.min(maxAlt, 45000)), col);
  ctx.beginPath();
  ctx.moveTo(X(pts[0].t), YA(0));
  for (const p of pts) ctx.lineTo(X(p.t), YA(p.altFt));
  ctx.lineTo(X(t1), YA(0));
  ctx.closePath();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(X(p.t), YA(p.altFt)) : ctx.moveTo(X(p.t), YA(p.altFt))));
  ctx.strokeStyle = "#6fb6f2";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Ground speed.
  const spd = pts.filter((p) => p.gsKt !== undefined);
  if (spd.length > 1) {
    ctx.beginPath();
    spd.forEach((p, i) => (i ? ctx.lineTo(X(p.t), YS(p.gsKt!)) : ctx.moveTo(X(p.t), YS(p.gsKt!))));
    ctx.strokeStyle = "#ffd27a";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#8a7a52";
    ctx.textAlign = "right";
    ctx.fillText(`${Math.round(maxSpd / 1.1)} kt`, w - 2, YS(maxSpd / 1.1) + 3);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = "#63768f";
  ctx.fillText(fmtClock(t0), padL, h - 3);
  ctx.textAlign = "right";
  ctx.fillText(fmtClock(t1), w - padR, h - 3);
  ctx.textAlign = "left";
  // Current point.
  const last = pts[pts.length - 1];
  ctx.beginPath();
  ctx.arc(X(last.t), YA(last.altFt), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = altitudeCss(last.altFt, last.onGround);
  ctx.fill();
}

/** Plan view of the type, to scale when dimensions are known, with dimension lines. */
export function drawTypePlan(canvas: HTMLCanvasElement, info: TypeInfo | undefined, shapeFallback: TypeInfo["shape"], engines: number, color: string) {
  const { ctx, w, h } = setupCanvas(canvas);
  const shape = info?.shape ?? shapeFallback;
  const a = airframeFor(shape, info?.engines ?? engines);
  const len = info?.specs?.len;
  const span = info?.specs?.span;
  const aspect = len && span ? span / len : undefined;
  const hw = aspect ? aspect / 2 : halfWidth(a);
  const margin = 30;
  const lengthPx = Math.min(h - margin * 1.3, (w - margin * 2.4) / (2 * hw));
  const cx = w / 2 - 6;
  const cy = h / 2 - 4;
  drawAirframe(ctx, a, {
    cx,
    cy,
    lengthPx,
    aspect,
    fill: "rgba(150,182,220,0.10)",
    outline: color,
    outlineWidth: 1.3,
    detailed: true,
    rotorFill: "rgba(150,182,220,0.06)",
  });
  if (!len || !span) return;
  ctx.strokeStyle = "rgba(150,182,220,0.55)";
  ctx.fillStyle = "#93a6be";
  ctx.lineWidth = 1;
  ctx.font = '11px "B612", system-ui';
  // Length, along the right side.
  const xL = cx + (lengthPx * aspect!) / 2 + 14;
  const yTop = cy - lengthPx / 2;
  const yBot = cy + lengthPx / 2;
  const tick = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  tick(xL, yTop, xL, yBot);
  tick(xL - 4, yTop, xL + 4, yTop);
  tick(xL - 4, yBot, xL + 4, yBot);
  ctx.save();
  ctx.translate(xL + 13, cy);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillText(`${fmtDec(len)} m`, 0, 0);
  ctx.restore();
  // Span, along the bottom.
  const yS = yBot + 12;
  const xLft = cx - (lengthPx * aspect!) / 2;
  const xRgt = cx + (lengthPx * aspect!) / 2;
  tick(xLft, yS, xRgt, yS);
  tick(xLft, yS - 4, xLft, yS + 4);
  tick(xRgt, yS - 4, xRgt, yS + 4);
  ctx.textAlign = "center";
  ctx.fillText(`${fmtDec(span)} m`, cx, yS + 13);
  ctx.textAlign = "left";
}
