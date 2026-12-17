import {
  BillboardCollection,
  Cartesian2,
  Cartesian3,
  Color,
  ColorBlendMode,
  DistanceDisplayCondition,
  HeadingPitchRoll,
  HorizontalOrigin,
  LabelCollection,
  LabelStyle,
  Material,
  Math as CesiumMath,
  Model,
  NearFarScalar,
  PolylineCollection,
  ShadowMode,
  Transforms,
  VerticalOrigin,
  type Billboard,
  type Label,
  type Polyline,
  type Viewer,
} from "cesium";
import type { Track } from "../data/tracker";
import { typeInfo, shapeForCategory, SHAPE_DEFAULT_LENGTH, type Shape } from "../data/aircraftTypes";
import { isEmergencySquawk } from "../data/model";
import { altitudeRgb, ALERT_COLOR, SELECT_COLOR } from "../util/colors";
import { FT_TO_M } from "../util/geo";
import { aircraftIcon, ringIcon } from "./silhouettes";
import { airframeGlb } from "./glb";
import type { ModelMode } from "../settings";

interface Visual {
  track: Track;
  billboard: Billboard;
  iconKey: string;
  shape: Shape;
  engines: number;
  lengthM: number;
  pos: Cartesian3;
  ground: Cartesian3;
  heading: number;
  pitch: number;
  roll: number;
  altFt: number;
  colorKey: number;
  color: Color;
  visible: boolean;
  label?: Label;
  labelText?: string;
  drop?: Polyline;
  dropKey?: string;
  trail?: Polyline;
  trailKey?: string;
  trailVersion?: number;
  model?: Model;
  modelLoading?: boolean;
  /** Bumped whenever a pending model load becomes obsolete. */
  modelToken: number;
  wantModel: boolean;
}

const ICON_SIZE: Record<Shape, number> = {
  narrow: 30, wide: 36, quad: 38, rearjet: 25, tprop: 27, light: 21,
  heli: 23, glider: 24, fighter: 24, balloon: 18, vehicle: 12, generic: 18,
};

const glbUrls = new Map<string, string>();
function glbUrl(shape: Shape, engines: number): string {
  const key = `${shape}:${engines}`;
  let url = glbUrls.get(key);
  if (!url) {
    const bytes = airframeGlb(shape, engines);
    url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: "model/gltf-binary" }));
    glbUrls.set(key, url);
  }
  return url;
}

export function shapeOf(track: Track): { shape: Shape; engines: number; lengthM: number } {
  const info = typeInfo(track.state.typeCode);
  if (info) return { shape: info.shape, engines: info.engines, lengthM: info.specs?.len ?? SHAPE_DEFAULT_LENGTH[info.shape] };
  const shape = shapeForCategory(track.state.category);
  const engines = shape === "light" ? 1 : 2;
  return { shape, engines, lengthM: SHAPE_DEFAULT_LENGTH[shape] };
}

const scratchHpr = new HeadingPitchRoll();

// PolylineCollection batches polylines whose materials have equal uniform
// values, so line colours are quantised to 1000 ft steps. Every polyline keeps
// its own Material: removing a polyline destroys its material.
const lineColorCache = new Map<string, Color>();
function lineColor(altFt: number, onGround: boolean, alpha: number): { key: string; color: Color } {
  const step = onGround ? -1 : Math.round(altFt / 1000);
  const key = `${step}:${alpha}`;
  let color = lineColorCache.get(key);
  if (!color) {
    const [r, g, b] = altitudeRgb(step * 1000, onGround);
    color = new Color(r, g, b, alpha);
    lineColorCache.set(key, color);
  }
  return { key, color };
}

export interface LayerOptions {
  exaggeration: number;
  models: ModelMode;
  trails: boolean;
  dropLines: boolean;
  labels: boolean;
}

export class AircraftLayer {
  private viewer: Viewer;
  private billboards: BillboardCollection;
  private rings: BillboardCollection;
  private labels: LabelCollection;
  private lines: PolylineCollection;
  private visuals = new Map<string, Visual>();
  private selectRing: Billboard;
  private hoverRing: Billboard;
  private alertRings = new Map<string, Billboard>();
  private lastLod = 0;
  opts: LayerOptions;
  selected: string | undefined;
  hovered: string | undefined;
  /** The followed aircraft is obvious; it needs no ring. */
  following: string | undefined;
  filter: (t: Track) => boolean = () => true;
  /** Fired with the hexes drawn as 3D models, for diagnostics. */
  stats = { visible: 0, models: 0, labels: 0 };

  constructor(viewer: Viewer, opts: LayerOptions) {
    this.viewer = viewer;
    this.opts = opts;
    const scene = viewer.scene;
    this.lines = scene.primitives.add(new PolylineCollection());
    this.billboards = scene.primitives.add(new BillboardCollection({ scene }));
    this.rings = scene.primitives.add(new BillboardCollection({ scene }));
    this.labels = scene.primitives.add(new LabelCollection({ scene }));
    this.selectRing = this.rings.add({ position: Cartesian3.ZERO, show: false, width: 52, height: 52, color: Color.fromCssColorString(SELECT_COLOR) });
    this.selectRing.setImage("ring-select", ringIcon("#ffffff"));
    this.hoverRing = this.rings.add({ position: Cartesian3.ZERO, show: false, width: 44, height: 44, color: Color.WHITE.withAlpha(0.7) });
    this.hoverRing.setImage("ring-hover", ringIcon("#ffffff", true));
    scene.preRender.addEventListener(() => this.frame());
  }

  setOptions(patch: Partial<LayerOptions>) {
    this.opts = { ...this.opts, ...patch };
    if (patch.trails === false) for (const v of this.visuals.values()) this.removeTrail(v);
    if (patch.dropLines === false) for (const v of this.visuals.values()) this.removeDrop(v);
    if (patch.labels === false) for (const v of this.visuals.values()) this.removeLabel(v);
    if (patch.exaggeration !== undefined) for (const v of this.visuals.values()) v.trailVersion = -1;
    this.lastLod = 0;
  }

  sync(tracks: Map<string, Track>, removed: string[]) {
    for (const hex of removed) this.remove(hex);
    for (const [hex, track] of tracks) {
      let v = this.visuals.get(hex);
      const { shape, engines, lengthM } = shapeOf(track);
      if (!v) {
        const billboard = this.billboards.add({
          id: hex,
          position: Cartesian3.fromDegrees(track.state.lon, track.state.lat, this.heightM(track.renderAltOf(track.state))),
          alignedAxis: Cartesian3.UNIT_Z,
          scaleByDistance: new NearFarScalar(1.5e5, 1.0, 9e6, 0.42),
        });
        v = {
          track, billboard, iconKey: "", shape, engines, lengthM,
          pos: new Cartesian3(), ground: new Cartesian3(),
          heading: 0, pitch: 0, roll: 0, altFt: 0, colorKey: -1, color: new Color(),
          visible: true, wantModel: false, modelToken: 0,
        };
        this.visuals.set(hex, v);
      }
      v.track = track;
      const key = `${shape}:${engines}`;
      if (key !== v.iconKey) {
        v.iconKey = key;
        v.shape = shape;
        v.engines = engines;
        v.lengthM = lengthM;
        v.billboard.setImage(key, aircraftIcon(shape, engines));
        v.billboard.width = v.billboard.height = ICON_SIZE[shape];
        this.removeModel(v);
      }
    }
    this.lastLod = 0;
  }

  private remove(hex: string) {
    const v = this.visuals.get(hex);
    if (!v) return;
    this.billboards.remove(v.billboard);
    this.removeLabel(v);
    this.removeDrop(v);
    this.removeTrail(v);
    this.removeModel(v);
    const ring = this.alertRings.get(hex);
    if (ring) {
      this.rings.remove(ring);
      this.alertRings.delete(hex);
    }
    this.visuals.delete(hex);
  }

  clear() {
    for (const hex of [...this.visuals.keys()]) this.remove(hex);
  }

  private removeLabel(v: Visual) {
    if (v.label) this.labels.remove(v.label);
    v.label = undefined;
    v.labelText = undefined;
  }
  private removeDrop(v: Visual) {
    if (v.drop) this.lines.remove(v.drop);
    v.drop = undefined;
  }
  private removeTrail(v: Visual) {
    if (v.trail) this.lines.remove(v.trail);
    v.trail = undefined;
  }
  private removeModel(v: Visual) {
    if (v.model) this.viewer.scene.primitives.remove(v.model);
    v.model = undefined;
    v.modelLoading = false;
    v.modelToken++;
  }

  heightM(altFt: number) {
    return altFt * FT_TO_M * this.opts.exaggeration;
  }

  /** Current on-screen world position of an aircraft. */
  positionOf(hex: string): Cartesian3 | undefined {
    const v = this.visuals.get(hex);
    return v ? Cartesian3.clone(v.pos) : undefined;
  }

  headingOf(hex: string): number | undefined {
    return this.visuals.get(hex)?.heading;
  }

  private frame() {
    const now = Date.now();
    let visible = 0;
    for (const v of this.visuals.values()) {
      const t = v.track;
      const shown = this.filter(t) || t.hex === this.selected;
      v.visible = shown;
      if (!shown) {
        v.billboard.show = false;
        if (v.model) v.model.show = false;
        if (v.label) v.label.show = false;
        if (v.drop) v.drop.show = false;
        if (v.trail) v.trail.show = false;
        const hiddenRing = this.alertRings.get(t.hex);
        if (hiddenRing) hiddenRing.show = false;
        continue;
      }
      visible++;
      const p = t.predict(now);
      v.heading = p.heading;
      v.pitch = p.pitch;
      v.roll = p.roll;
      v.altFt = p.altFt;
      Cartesian3.fromDegrees(p.lon, p.lat, this.heightM(p.renderAltFt), undefined, v.pos);
      const onGround = t.state.onGround;
      const colorKey = onGround ? -2 : Math.round(p.altFt / 250);
      if (colorKey !== v.colorKey) {
        v.colorKey = colorKey;
        const [r, g, b] = altitudeRgb(p.altFt, onGround);
        v.color = new Color(r, g, b, 1);
      }
      const isSel = t.hex === this.selected;
      const isHover = t.hex === this.hovered;
      const useModel = !!v.model && v.wantModel;
      const bb = v.billboard;
      bb.show = !useModel;
      bb.position = v.pos;
      bb.rotation = -CesiumMath.toRadians(p.heading);
      bb.color = isSel ? Color.WHITE : v.color;
      bb.scale = isSel ? 1.3 : isHover ? 1.18 : 1;
      if (v.model) {
        v.model.show = useModel;
        if (useModel) {
          scratchHpr.heading = CesiumMath.toRadians(p.heading - 90);
          scratchHpr.pitch = CesiumMath.toRadians(p.pitch);
          scratchHpr.roll = CesiumMath.toRadians(p.roll);
          // Written into the model's own matrix: Model.modelMatrix is a plain field.
          Transforms.headingPitchRollToFixedFrame(v.pos, scratchHpr, undefined, undefined, v.model.modelMatrix);
          v.model.color = isSel ? Color.WHITE : v.color;
          v.model.colorBlendAmount = isSel ? 0.05 : 0.42;
          v.model.silhouetteSize = isSel ? 2.5 : isHover ? 1.5 : 0;
        }
      }
      if (v.label) {
        v.label.show = true;
        v.label.position = v.pos;
      }
      if (v.drop) {
        v.drop.show = !onGround;
        Cartesian3.fromDegrees(p.lon, p.lat, 0, undefined, v.ground);
        v.drop.positions = [v.pos, v.ground];
      }
      if (v.trail) v.trail.show = true;
      // Emergency squawks get a pulsing red ring.
      const emergency = isEmergencySquawk(t.state.squawk) || (t.state.emergency && t.state.emergency !== "none");
      const ring = this.alertRings.get(t.hex);
      if (emergency) {
        const r =
          ring ??
          (() => {
            const b = this.rings.add({ position: v.pos, width: 60, height: 60, color: Color.fromCssColorString(ALERT_COLOR) });
            b.setImage("ring-alert", ringIcon("#ffffff"));
            this.alertRings.set(t.hex, b);
            return b;
          })();
        r.show = true;
        r.position = v.pos;
        r.scale = 1 + 0.25 * Math.sin(now / 180);
      } else if (ring) {
        this.rings.remove(ring);
        this.alertRings.delete(t.hex);
      }
    }
    this.stats.visible = visible;

    const sel = this.selected ? this.visuals.get(this.selected) : undefined;
    this.selectRing.show = !!sel && sel.visible && this.following !== sel.track.hex;
    if (sel) {
      this.selectRing.position = sel.pos;
      this.selectRing.scale = 1 + 0.06 * Math.sin(now / 300);
    }
    const hov = this.hovered && this.hovered !== this.selected ? this.visuals.get(this.hovered) : undefined;
    this.hoverRing.show = !!hov && hov.visible;
    if (hov) this.hoverRing.position = hov.pos;

    if (now - this.lastLod > 450) {
      this.lastLod = now;
      this.levelOfDetail();
    }
  }

  /** Decides which aircraft get labels, drop lines, trails and 3D models. */
  private levelOfDetail() {
    const camera = this.viewer.camera;
    const camPos = camera.positionWC;
    const camHeight = this.viewer.scene.globe.ellipsoid.cartesianToCartographic(camPos)?.height ?? 1e6;
    const detailRange = Math.max(250_000, camHeight * 2.6);
    const modelRange = this.opts.models === "all" ? Math.max(400_000, camHeight * 3) : Math.max(60_000, Math.min(260_000, camHeight * 1.4));
    const maxModels = this.opts.models === "all" ? 250 : 70;
    const ranked: { v: Visual; d: number }[] = [];
    for (const v of this.visuals.values()) {
      if (!v.visible) continue;
      ranked.push({ v, d: Cartesian3.distance(camPos, v.pos) });
    }
    ranked.sort((a, b) => a.d - b.d);
    const detailLimit = ranked.length > 500 ? 140 : 220;
    let models = 0;
    let labels = 0;
    ranked.forEach(({ v, d }, i) => {
      const isSel = v.track.hex === this.selected;
      const detailed = isSel || (i < detailLimit && d < detailRange);
      // Labels
      if (this.opts.labels && detailed) {
        const text = v.track.state.callsign ?? v.track.state.registration ?? v.track.hex.toUpperCase();
        if (!v.label) {
          v.label = this.labels.add({
            id: v.track.hex,
            position: v.pos,
            text,
            font: '700 13px "B612", system-ui, sans-serif',
            fillColor: Color.fromCssColorString("#eef3f9"),
            outlineColor: Color.fromCssColorString("#08101d").withAlpha(0.9),
            outlineWidth: 3,
            style: LabelStyle.FILL_AND_OUTLINE,
            horizontalOrigin: HorizontalOrigin.LEFT,
            verticalOrigin: VerticalOrigin.CENTER,
            pixelOffset: new Cartesian2(17, -2),
            scaleByDistance: new NearFarScalar(1e5, 1, 3e6, 0.7),
            distanceDisplayCondition: new DistanceDisplayCondition(0, Math.max(detailRange, 2e6)),
          });
          v.labelText = text;
        } else if (v.labelText !== text) {
          v.label.text = text;
          v.labelText = text;
        }
        labels++;
      } else if (v.label) this.removeLabel(v);
      // Drop lines show how high each aircraft flies above the ground.
      if (this.opts.dropLines && detailed && !v.track.state.onGround) {
        const { key, color } = lineColor(v.altFt, false, isSel ? 0.8 : 0.35);
        if (!v.drop) {
          v.drop = this.lines.add({ positions: [v.pos, v.ground], width: 1, material: Material.fromType("Color", { color }) });
          v.dropKey = key;
        } else if (v.dropKey !== key) {
          v.drop.material.uniforms.color = color;
          v.dropKey = key;
        }
      } else if (v.drop) this.removeDrop(v);
      // Short trails for context; the selected aircraft gets a richer one elsewhere.
      if (this.opts.trails && detailed && !isSel) this.updateTrail(v);
      else if (v.trail) this.removeTrail(v);
      // 3D models up close.
      const want = this.opts.models !== "off" && (isSel || (models < maxModels && d < modelRange));
      v.wantModel = want;
      if (want) {
        models++;
        if (!v.model && !v.modelLoading) void this.loadModel(v);
      } else if (v.model && d > modelRange * 1.3) this.removeModel(v);
    });
    this.stats.models = models;
    this.stats.labels = labels;
  }

  private updateTrail(v: Visual) {
    const h = v.track.history;
    if (h.length < 2) return;
    const version = h.length * 1e13 + h[h.length - 1].t;
    if (v.trail && v.trailVersion === version) return;
    v.trailVersion = version;
    const start = Math.max(0, h.length - 40);
    const positions: Cartesian3[] = [];
    for (let i = start; i < h.length; i++) positions.push(Cartesian3.fromDegrees(h[i].lon, h[i].lat, this.heightM(h[i].renderAltFt)));
    const { key, color } = lineColor(v.altFt, v.track.state.onGround, 0.5);
    if (!v.trail) {
      v.trail = this.lines.add({ positions, width: 1.6, material: Material.fromType("Color", { color }) });
      v.trailKey = key;
    } else {
      v.trail.positions = positions;
      if (v.trailKey !== key) {
        v.trail.material.uniforms.color = color;
        v.trailKey = key;
      }
    }
  }

  private async loadModel(v: Visual) {
    v.modelLoading = true;
    const token = ++v.modelToken;
    const hex = v.track.hex;
    try {
      const model = await Model.fromGltfAsync({
        url: glbUrl(v.shape, v.engines),
        id: hex,
        scale: v.lengthM,
        minimumPixelSize: 54,
        maximumScale: 20_000,
        colorBlendMode: ColorBlendMode.MIX,
        colorBlendAmount: 0.42,
        color: v.color,
        silhouetteColor: Color.fromCssColorString(SELECT_COLOR),
        silhouetteSize: 0,
        shadows: ShadowMode.DISABLED,
        show: false,
      });
      if (this.visuals.get(hex) !== v || token !== v.modelToken || v.model) {
        model.destroy();
        return;
      }
      v.model = this.viewer.scene.primitives.add(model);
      v.modelLoading = false;
    } catch (e) {
      console.warn("3D-Modell konnte nicht geladen werden", e);
      if (token === v.modelToken) v.modelLoading = false;
    }
  }
}
