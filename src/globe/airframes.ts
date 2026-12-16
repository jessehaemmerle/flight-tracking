// Parametric airframes, normalised to a length of 1 (x: tail -0.5 → nose +0.5,
// y: up, z: right wing). The same description drives the 2D silhouettes on the
// map, the type drawing in the detail panel and the 3D models.
import type { Shape } from "../data/aircraftTypes";

export interface Surface {
  rootX: number; // leading edge at the root
  rootChord: number;
  tipChord: number;
  halfSpan: number;
  sweep: number; // how far the tip leading edge sits behind the root's
  y: number;
  dihedral: number;
  thickness: number;
}

export interface Fin {
  rootX: number;
  rootChord: number;
  tipChord: number;
  height: number;
  sweep: number;
  y: number;
}

export interface Engine {
  x: number; // front of the nacelle
  z: number;
  y: number;
  r: number;
  len: number;
  prop?: number; // propeller radius
}

export interface Airframe {
  shape: Shape;
  fuselage: [x: number, r: number][]; // nose → tail
  wing?: Surface;
  hstab?: Surface;
  fin?: Fin;
  engines: Engine[];
  rotor?: { r: number; y: number; blades: number };
  sphere?: { r: number; y: number };
  box?: { len: number; width: number; height: number };
}

const airlinerBody = (r: number): [number, number][] => [
  [0.5, 0], [0.49, r * 0.45], [0.47, r * 0.72], [0.44, r * 0.9], [0.4, r],
  [-0.22, r], [-0.32, r * 0.82], [-0.42, r * 0.5], [-0.5, r * 0.12],
];

function wingEngines(count: number, opts: { x: number; z: number[]; y: number; r: number; len: number; prop?: number }): Engine[] {
  const out: Engine[] = [];
  opts.z.slice(0, Math.max(1, Math.floor(count / 2))).forEach((z, i) => {
    const x = opts.x - i * 0.08;
    out.push({ x, z, y: opts.y, r: opts.r, len: opts.len, prop: opts.prop }, { x, z: -z, y: opts.y, r: opts.r, len: opts.len, prop: opts.prop });
  });
  return out;
}

export function airframeFor(shape: Shape, engines = 2): Airframe {
  switch (shape) {
    case "narrow":
      return {
        shape,
        fuselage: airlinerBody(0.052),
        wing: { rootX: 0.1, rootChord: 0.19, tipChord: 0.05, halfSpan: 0.47, sweep: 0.22, y: -0.028, dihedral: 0.035, thickness: 0.018 },
        hstab: { rootX: -0.31, rootChord: 0.1, tipChord: 0.04, halfSpan: 0.17, sweep: 0.1, y: 0.005, dihedral: 0.01, thickness: 0.01 },
        fin: { rootX: -0.28, rootChord: 0.14, tipChord: 0.06, height: 0.17, sweep: 0.13, y: 0.035 },
        engines: wingEngines(engines, { x: 0.13, z: [0.16, 0.29], y: -0.062, r: 0.027, len: 0.11 }),
      };
    case "wide":
      return {
        shape,
        fuselage: airlinerBody(0.046),
        wing: { rootX: 0.11, rootChord: 0.2, tipChord: 0.045, halfSpan: 0.49, sweep: 0.25, y: -0.026, dihedral: 0.04, thickness: 0.018 },
        hstab: { rootX: -0.31, rootChord: 0.1, tipChord: 0.04, halfSpan: 0.18, sweep: 0.1, y: 0.005, dihedral: 0.012, thickness: 0.01 },
        fin: { rootX: -0.28, rootChord: 0.14, tipChord: 0.06, height: 0.16, sweep: 0.13, y: 0.03 },
        engines: [
          ...wingEngines(2, { x: 0.13, z: [0.17], y: -0.066, r: 0.034, len: 0.1 }),
          ...(engines === 3 ? [{ x: -0.3, z: 0, y: 0.075, r: 0.03, len: 0.12 }] : []),
        ],
      };
    case "quad":
      return {
        shape,
        fuselage: airlinerBody(0.048),
        wing: { rootX: 0.12, rootChord: 0.21, tipChord: 0.05, halfSpan: 0.47, sweep: 0.26, y: -0.026, dihedral: 0.04, thickness: 0.018 },
        hstab: { rootX: -0.32, rootChord: 0.1, tipChord: 0.04, halfSpan: 0.18, sweep: 0.1, y: 0.005, dihedral: 0.012, thickness: 0.01 },
        fin: { rootX: -0.28, rootChord: 0.15, tipChord: 0.06, height: 0.16, sweep: 0.14, y: 0.03 },
        engines: wingEngines(4, { x: 0.11, z: [0.15, 0.28], y: -0.058, r: 0.024, len: 0.09 }),
      };
    case "rearjet":
      return {
        shape,
        fuselage: [[0.5, 0], [0.48, 0.022], [0.45, 0.036], [0.4, 0.044], [-0.2, 0.044], [-0.34, 0.034], [-0.46, 0.016], [-0.5, 0.006]],
        wing: { rootX: 0.03, rootChord: 0.17, tipChord: 0.05, halfSpan: 0.37, sweep: 0.15, y: -0.03, dihedral: 0.03, thickness: 0.016 },
        hstab: { rootX: -0.42, rootChord: 0.09, tipChord: 0.045, halfSpan: 0.15, sweep: 0.08, y: 0.2, dihedral: 0, thickness: 0.01 },
        fin: { rootX: -0.29, rootChord: 0.16, tipChord: 0.1, height: 0.17, sweep: 0.13, y: 0.03 },
        engines: [
          { x: -0.15, z: 0.078, y: 0.03, r: 0.03, len: 0.13 },
          { x: -0.15, z: -0.078, y: 0.03, r: 0.03, len: 0.13 },
          ...(engines === 3 ? [{ x: -0.3, z: 0, y: 0.07, r: 0.026, len: 0.12 }] : []),
        ],
      };
    case "tprop":
      return {
        shape,
        fuselage: [[0.5, 0], [0.48, 0.028], [0.45, 0.04], [0.4, 0.048], [-0.15, 0.048], [-0.32, 0.036], [-0.46, 0.016], [-0.5, 0.008]],
        wing: { rootX: 0.08, rootChord: 0.11, tipChord: 0.06, halfSpan: 0.5, sweep: 0.015, y: 0.045, dihedral: 0.01, thickness: 0.016 },
        hstab: { rootX: -0.42, rootChord: 0.09, tipChord: 0.05, halfSpan: 0.17, sweep: 0.04, y: 0.19, dihedral: 0, thickness: 0.01 },
        fin: { rootX: -0.27, rootChord: 0.17, tipChord: 0.1, height: 0.18, sweep: 0.12, y: 0.03 },
        engines: wingEngines(engines, { x: 0.15, z: [0.15, 0.3], y: 0.03, r: 0.022, len: 0.17, prop: 0.075 }),
      };
    case "light":
      return {
        shape,
        fuselage: [[0.5, 0.03], [0.46, 0.06], [0.3, 0.068], [0.05, 0.06], [-0.2, 0.035], [-0.44, 0.018], [-0.5, 0.012]],
        wing: { rootX: 0.14, rootChord: 0.18, tipChord: 0.14, halfSpan: 0.68, sweep: 0.02, y: 0.06, dihedral: 0.015, thickness: 0.02 },
        hstab: { rootX: -0.4, rootChord: 0.1, tipChord: 0.07, halfSpan: 0.22, sweep: 0.02, y: 0.01, dihedral: 0, thickness: 0.012 },
        fin: { rootX: -0.36, rootChord: 0.14, tipChord: 0.07, height: 0.17, sweep: 0.08, y: 0.03 },
        engines:
          engines >= 2
            ? wingEngines(2, { x: 0.22, z: [0.2], y: 0.03, r: 0.035, len: 0.2, prop: 0.11 })
            : [{ x: 0.51, z: 0, y: 0, r: 0.02, len: 0.02, prop: 0.13 }],
      };
    case "heli":
      return {
        shape,
        fuselage: [[0.42, 0.02], [0.38, 0.08], [0.25, 0.1], [0.05, 0.09], [-0.05, 0.05], [-0.12, 0.022], [-0.45, 0.016], [-0.5, 0.012]],
        fin: { rootX: -0.4, rootChord: 0.1, tipChord: 0.06, height: 0.14, sweep: 0.05, y: 0.01 },
        hstab: { rootX: -0.33, rootChord: 0.06, tipChord: 0.05, halfSpan: 0.09, sweep: 0, y: 0.02, dihedral: 0, thickness: 0.008 },
        engines: [],
        rotor: { r: 0.5, y: 0.17, blades: 4 },
      };
    case "glider":
      return {
        shape,
        fuselage: [[0.5, 0], [0.45, 0.04], [0.3, 0.045], [0.05, 0.035], [-0.3, 0.015], [-0.5, 0.01]],
        wing: { rootX: 0.18, rootChord: 0.1, tipChord: 0.04, halfSpan: 1.1, sweep: 0.04, y: 0.04, dihedral: 0.06, thickness: 0.012 },
        hstab: { rootX: -0.45, rootChord: 0.06, tipChord: 0.035, halfSpan: 0.16, sweep: 0.02, y: 0.17, dihedral: 0, thickness: 0.008 },
        fin: { rootX: -0.38, rootChord: 0.1, tipChord: 0.07, height: 0.17, sweep: 0.06, y: 0.01 },
        engines: [],
      };
    case "fighter":
      return {
        shape,
        fuselage: [[0.5, 0], [0.42, 0.03], [0.3, 0.05], [0.1, 0.07], [-0.4, 0.07], [-0.5, 0.05]],
        wing: { rootX: 0.12, rootChord: 0.5, tipChord: 0.05, halfSpan: 0.34, sweep: 0.42, y: 0, dihedral: 0, thickness: 0.015 },
        hstab: { rootX: 0.3, rootChord: 0.08, tipChord: 0.03, halfSpan: 0.14, sweep: 0.06, y: 0.02, dihedral: 0, thickness: 0.008 },
        fin: { rootX: -0.2, rootChord: 0.22, tipChord: 0.07, height: 0.2, sweep: 0.2, y: 0.05 },
        engines: [],
      };
    case "balloon":
      return { shape, fuselage: [], engines: [], sphere: { r: 0.45, y: 0.55 }, box: { len: 0.12, width: 0.12, height: 0.1 } };
    case "vehicle":
      return { shape, fuselage: [], engines: [], box: { len: 1, width: 0.42, height: 0.32 } };
    default:
      return {
        shape: "generic",
        fuselage: [[0.5, 0], [0.3, 0.06], [-0.3, 0.06], [-0.5, 0.02]],
        wing: { rootX: 0.1, rootChord: 0.25, tipChord: 0.08, halfSpan: 0.4, sweep: 0.2, y: 0, dihedral: 0, thickness: 0.02 },
        engines: [],
      };
  }
}

/** Planform corners of one half of a surface (side = +1 right, -1 left). */
export function surfaceOutline(s: Surface, side: 1 | -1, rootZ = 0): [x: number, z: number][] {
  return [
    [s.rootX, rootZ * side],
    [s.rootX - s.sweep, s.halfSpan * side],
    [s.rootX - s.sweep - s.tipChord, s.halfSpan * side],
    [s.rootX - s.rootChord, rootZ * side],
  ];
}

/** Largest half-width of the planform, used to fit drawings. */
export function halfWidth(a: Airframe): number {
  return Math.max(
    a.wing?.halfSpan ?? 0,
    a.hstab?.halfSpan ?? 0,
    a.rotor?.r ?? 0,
    a.sphere?.r ?? 0,
    (a.box?.width ?? 0) / 2,
    ...a.fuselage.map(([, r]) => r),
    ...a.engines.map((e) => Math.abs(e.z) + Math.max(e.r, e.prop ?? 0)),
  );
}
