import { describe, expect, it } from "vitest";
import { buildAirframeMesh, encodeGlb } from "../src/globe/glb";
import { airframeFor } from "../src/globe/airframes";
import type { Shape } from "../src/data/aircraftTypes";

const SHAPES: Shape[] = ["narrow", "wide", "quad", "rearjet", "tprop", "light", "heli", "glider", "fighter", "balloon", "vehicle", "generic"];

describe("procedural GLB", () => {
  it.each(SHAPES)("%s: triangle winding matches the outward vertex normals", (shape) => {
    const b = buildAirframeMesh(airframeFor(shape, shape === "quad" ? 4 : 2));
    let bad = 0;
    let total = 0;
    for (const m of b.parts) {
      for (let t = 0; t < m.idx.length; t += 3) {
        const [i0, i1, i2] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
        const p = (i: number) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
        const n = (i: number) => [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]];
        const [a, bb, c] = [p(i0), p(i1), p(i2)];
        const u = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const area = Math.hypot(g[0], g[1], g[2]);
        if (area < 1e-12) continue; // degenerate triangles at the poles of a lathe
        const avg = [0, 1, 2].map((k) => n(i0)[k] + n(i1)[k] + n(i2)[k]);
        total++;
        if (g[0] * avg[0] + g[1] * avg[1] + g[2] * avg[2] < 0) bad++;
      }
    }
    expect(total).toBeGreaterThan(10);
    expect(bad).toBe(0);
  });

  it("writes a valid GLB container", () => {
    const glb = encodeGlb(buildAirframeMesh(airframeFor("narrow", 2)));
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(dv.getUint32(0, true)).toBe(0x46546c67);
    expect(dv.getUint32(4, true)).toBe(2);
    expect(dv.getUint32(8, true)).toBe(glb.byteLength);
    const jsonLen = dv.getUint32(12, true);
    expect(jsonLen % 4).toBe(0);
    const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
    const binLen = dv.getUint32(20 + jsonLen, true);
    expect(json.buffers[0].byteLength).toBe(binLen);
    for (const v of json.bufferViews) {
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(binLen);
    }
    for (const prim of json.meshes[0].primitives) {
      const pos = json.accessors[prim.attributes.POSITION];
      expect(pos.min).toHaveLength(3);
      // Nose points along glTF +Z (Cesium's forward after axis correction).
      expect(pos.max[2]).toBeLessThanOrEqual(0.56);
    }
    const body = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    expect(body.max[2]).toBeCloseTo(0.5, 2);
    expect(glb.byteLength).toBeLessThan(200_000);
  });
});
