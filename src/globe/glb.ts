// Builds small low-poly glTF 2.0 binaries (GLB) from the parametric airframes.
// glTF space: +Z forward (nose), +Y up, X across. Cesium turns +Z into its
// model-forward +X axis on load.
import { airframeFor, surfaceOutline, type Airframe, type Fin, type Surface } from "./airframes";
import type { Shape } from "../data/aircraftTypes";

type V3 = [number, number, number];

const MATERIALS = [
  { name: "body", color: [0.93, 0.94, 0.96, 1], metallic: 0.15, roughness: 0.42 },
  { name: "wing", color: [0.78, 0.8, 0.84, 1], metallic: 0.3, roughness: 0.38 },
  { name: "dark", color: [0.13, 0.16, 0.21, 1], metallic: 0.2, roughness: 0.55 },
  { name: "glass", color: [0.1, 0.15, 0.22, 1], metallic: 0.6, roughness: 0.15 },
] as const;
type Mat = 0 | 1 | 2 | 3;

class MeshData {
  pos: number[] = [];
  nrm: number[] = [];
  idx: number[] = [];
  get count() {
    return this.pos.length / 3;
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Our airframe frame (x along body, y up, z across) → glTF frame. */
const G = (x: number, y: number, z: number): V3 => [z, y, x];

class Builder {
  parts: MeshData[] = MATERIALS.map(() => new MeshData());

  /** Flat-shaded convex polygon, oriented away from `inside`. */
  face(mat: Mat, pts: V3[], inside: V3) {
    const m = this.parts[mat];
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    const c = pts.reduce<V3>((acc, p) => [acc[0] + p[0] / pts.length, acc[1] + p[1] / pts.length, acc[2] + p[2] / pts.length], [0, 0, 0]);
    let ordered = pts;
    if (dot(n, sub(c, inside)) < 0) {
      n = [-n[0], -n[1], -n[2]];
      ordered = [...pts].reverse();
    }
    const base = m.count;
    for (const p of ordered) {
      m.pos.push(...p);
      m.nrm.push(...n);
    }
    for (let i = 1; i < ordered.length - 1; i++) m.idx.push(base, base + i, base + i + 1);
  }

  /** Prism from a planform outline (in body x/z), thickness along y. */
  slab(mat: Mat, outline: [number, number][], yAt: (x: number, z: number) => number, thickness: number) {
    const top = outline.map(([x, z]) => G(x, yAt(x, z) + thickness / 2, z));
    const bot = outline.map(([x, z]) => G(x, yAt(x, z) - thickness / 2, z));
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const inside = G(cx, yAt(cx, cz), cz);
    this.face(mat, top, inside);
    this.face(mat, bot, inside);
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      this.face(mat, [top[i], top[j], bot[j], bot[i]], inside);
    }
  }

  surface(mat: Mat, s: Surface) {
    for (const side of [1, -1] as const) {
      const outline = surfaceOutline(s, side);
      this.slab(mat, outline, (_x, z) => s.y + (Math.abs(z) / s.halfSpan) * s.dihedral, s.thickness);
    }
  }

  fin(mat: Mat, f: Fin) {
    // Vertical planform in the x/y plane, thickness across.
    const pts: [number, number][] = [
      [f.rootX, f.y],
      [f.rootX - f.sweep, f.y + f.height],
      [f.rootX - f.sweep - f.tipChord, f.y + f.height],
      [f.rootX - f.rootChord, f.y],
    ];
    const t = 0.012;
    const a = pts.map(([x, y]) => G(x, y, t / 2));
    const b = pts.map(([x, y]) => G(x, y, -t / 2));
    const inside = G(f.rootX - f.rootChord / 2, f.y + f.height / 3, 0);
    this.face(mat, a, inside);
    this.face(mat, b, inside);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face(mat, [a[i], a[j], b[j], b[i]], inside);
    }
  }

  /** Smooth body of revolution around the x axis (nose → tail profile). */
  lathe(mat: Mat, profile: [number, number][], seg = 18, yOff = 0, zOff = 0, squashY = 1) {
    const m = this.parts[mat];
    const base = m.count;
    for (const [x, r] of profile) {
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const cy = Math.cos(a);
        const cz = Math.sin(a);
        m.pos.push(...G(x, yOff + r * cy * squashY, zOff + r * cz));
        m.nrm.push(...norm(G(0, cy / squashY, cz)));
      }
    }
    const ring = seg + 1;
    for (let p = 0; p < profile.length - 1; p++) {
      for (let i = 0; i < seg; i++) {
        const a = base + p * ring + i;
        const b = a + ring;
        // Winding chosen so faces point outwards in glTF's right-handed frame.
        m.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  box(mat: Mat, c: [number, number, number], size: [number, number, number]) {
    const [x, y, z] = c;
    const [lx, ly, lz] = size.map((v) => v / 2);
    const P = (dx: number, dy: number, dz: number) => G(x + dx * lx, y + dy * ly, z + dz * lz);
    const inside = G(x, y, z);
    this.face(mat, [P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), P(-1, 1, 1)], inside);
    this.face(mat, [P(1, -1, 1), P(1, -1, -1), P(-1, -1, -1), P(-1, -1, 1)], inside);
    this.face(mat, [P(1, 1, 1), P(1, -1, 1), P(1, -1, -1), P(1, 1, -1)], inside);
    this.face(mat, [P(-1, 1, 1), P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1)], inside);
    this.face(mat, [P(1, 1, 1), P(-1, 1, 1), P(-1, -1, 1), P(1, -1, 1)], inside);
    this.face(mat, [P(1, 1, -1), P(-1, 1, -1), P(-1, -1, -1), P(1, -1, -1)], inside);
  }

  sphere(mat: Mat, c: [number, number, number], r: number, seg = 16) {
    const profile: [number, number][] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI;
      profile.push([c[0] + Math.cos(a) * r, Math.sin(a) * r]);
    }
    this.lathe(mat, profile, seg, c[1], c[2]);
  }
}

export function buildAirframeMesh(a: Airframe): Builder {
  const b = new Builder();
  if (a.fuselage.length) {
    b.lathe(0, a.fuselage, 20);
    // Cockpit windows as a dark band near the nose.
    const r = a.fuselage.find(([x]) => x < 0.42)?.[1] ?? 0.04;
    if (a.shape !== "heli" && a.shape !== "fighter" && a.shape !== "glider") {
      b.box(3, [0.445, r * 0.38, 0], [0.03, r * 0.35, r * 1.35]);
    } else {
      b.lathe(3, [[0.42, 0], [0.36, r * 0.55], [0.26, r * 0.6], [0.2, 0]], 12, r * 0.55);
    }
  }
  if (a.wing) b.surface(1, a.wing);
  if (a.hstab) b.surface(1, a.hstab);
  if (a.fin) b.fin(0, a.fin);
  for (const e of a.engines) {
    const prof: [number, number][] = [
      [e.x, e.r * 0.82],
      [e.x - 0.005, e.r],
      [e.x - e.len * 0.75, e.r * 0.95],
      [e.x - e.len, e.r * 0.6],
    ];
    if (!(e.z === 0 && e.prop && a.shape === "light")) b.lathe(1, prof, 14, e.y, e.z);
    // Intake / spinner face.
    b.lathe(2, [[e.x + 0.002, 0], [e.x + 0.001, e.r * 0.8]], 14, e.y, e.z);
    if (e.prop) {
      b.lathe(2, [[e.x + 0.035, 0], [e.x + 0.004, e.r * 0.45], [e.x, e.r * 0.45]], 10, e.y, e.z);
      b.box(2, [e.x + 0.01, e.y, e.z], [0.006, e.prop * 2, e.prop * 0.14]);
      b.box(2, [e.x + 0.01, e.y, e.z], [0.006, e.prop * 0.14, e.prop * 2]);
    }
  }
  if (a.rotor) {
    b.lathe(2, [[0.2, 0], [0.2, 0.025], [0.16, 0.025], [0.16, 0]], 10, a.rotor.y - 0.02);
    for (let i = 0; i < a.rotor.blades; i++) {
      const ang = (i / a.rotor.blades) * Math.PI;
      const dx = Math.cos(ang) * a.rotor.r;
      const dz = Math.sin(ang) * a.rotor.r;
      // Two opposite blades per step, as thin slabs.
      b.slab(2, [
        [0.18 + dx + Math.sin(ang) * 0.015, dz - Math.cos(ang) * 0.015],
        [0.18 + dx - Math.sin(ang) * 0.015, dz + Math.cos(ang) * 0.015],
        [0.18 - dx - Math.sin(ang) * 0.015, -dz + Math.cos(ang) * 0.015],
        [0.18 - dx + Math.sin(ang) * 0.015, -dz - Math.cos(ang) * 0.015],
      ], () => a.rotor!.y, 0.006);
    }
    // Skids.
    for (const z of [0.07, -0.07]) b.box(2, [0.12, -0.12, z], [0.42, 0.012, 0.012]);
  }
  if (a.sphere) {
    b.sphere(0, [0, a.sphere.y, 0], a.sphere.r);
    if (a.box) b.box(2, [0, a.box.height / 2, 0], [a.box.len, a.box.height, a.box.width]);
  } else if (a.box) {
    b.box(0, [0, a.box.height / 2, 0], [a.box.len, a.box.height, a.box.width]);
    b.box(3, [0.25, a.box.height * 0.85, 0], [0.18, a.box.height * 0.3, a.box.width * 0.9]);
  }
  return b;
}

function pad4(n: number) {
  return (n + 3) & ~3;
}

/** Serialises the mesh into a GLB container. */
export function encodeGlb(b: Builder): Uint8Array {
  const used = b.parts.map((p, i) => ({ p, i })).filter(({ p }) => p.idx.length > 0);
  const chunks: Uint8Array[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const pushView = (data: ArrayBufferView, target: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const padded = new Uint8Array(pad4(bytes.length));
    padded.set(bytes);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    chunks.push(padded);
    offset += padded.length;
    return bufferViews.length - 1;
  };
  const primitives = used.map(({ p, i }) => {
    const pos = new Float32Array(p.pos);
    const nrm = new Float32Array(p.nrm);
    const big = p.count > 65535;
    const idx = big ? new Uint32Array(p.idx) : new Uint16Array(p.idx);
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < pos.length; k += 3) {
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], pos[k + c]);
        max[c] = Math.max(max[c], pos[k + c]);
      }
    }
    const vPos = pushView(pos, 34962);
    const vNrm = pushView(nrm, 34962);
    const vIdx = pushView(idx, 34963);
    accessors.push({ bufferView: vPos, componentType: 5126, count: p.count, type: "VEC3", min, max });
    accessors.push({ bufferView: vNrm, componentType: 5126, count: p.count, type: "VEC3" });
    accessors.push({ bufferView: vIdx, componentType: big ? 5125 : 5123, count: p.idx.length, type: "SCALAR" });
    const a0 = accessors.length - 3;
    return { attributes: { POSITION: a0, NORMAL: a0 + 1 }, indices: a0 + 2, material: i, mode: 4 };
  });
  const json = {
    asset: { version: "2.0", generator: "flight-tracking airframe generator" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "aircraft" }],
    meshes: [{ primitives }],
    materials: MATERIALS.map((m) => ({
      name: m.name,
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metallic, roughnessFactor: m.roughness },
    })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(jsonBytes.length);
  const total = 12 + 8 + jsonLen + 8 + offset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // "glTF"
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(jsonBytes, 20);
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonLen);
  let o = 20 + jsonLen;
  dv.setUint32(o, offset, true);
  dv.setUint32(o + 4, 0x004e4942, true); // "BIN\0"
  o += 8;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export function airframeGlb(shape: Shape, engines = 2): Uint8Array {
  return encodeGlb(buildAirframeMesh(airframeFor(shape, engines)));
}
