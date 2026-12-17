import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  Cartographic,
  HeadingPitchRange,
  HeadingPitchRoll,
  Math as CesiumMath,
  Matrix4,
  Transforms,
  type Viewer,
} from "cesium";
import type { AircraftLayer } from "./aircraftLayer";
import type { AreaQuery } from "../data/model";

export type FollowMode = "orbit" | "chase";

const scratchHpr = new HeadingPitchRoll();
const scratchTransform = new Matrix4();

/** Camera behaviour: following an aircraft and deriving the query area. */
export class CameraRig {
  private viewer: Viewer;
  private layer: AircraftLayer;
  following: { hex: string; mode: FollowMode } | undefined;
  private started = false;
  onFollowChange: (f: { hex: string; mode: FollowMode } | undefined) => void = () => {};

  constructor(viewer: Viewer, layer: AircraftLayer) {
    this.viewer = viewer;
    this.layer = layer;
    // preRender runs after the aircraft layer has moved this frame's models
    // (it registered first), so the camera never trails by a frame.
    viewer.scene.preRender.addEventListener(() => this.tick());
  }

  private transformFor(hex: string, mode: FollowMode): Matrix4 | undefined {
    const pos = this.layer.positionOf(hex);
    if (!pos) return undefined;
    if (mode === "orbit") return Transforms.eastNorthUpToFixedFrame(pos, undefined, scratchTransform);
    scratchHpr.heading = CesiumMath.toRadians((this.layer.headingOf(hex) ?? 0) - 90);
    scratchHpr.pitch = 0;
    scratchHpr.roll = 0;
    return Transforms.headingPitchRollToFixedFrame(pos, scratchHpr, undefined, undefined, scratchTransform);
  }

  follow(hex: string, mode: FollowMode, lengthM = 40) {
    const pos = this.layer.positionOf(hex);
    if (!pos) return;
    this.stop(false);
    this.following = { hex, mode };
    this.layer.following = hex;
    this.started = false;
    const range = mode === "chase" ? Math.max(90, lengthM * 4.5) : Math.max(500, lengthM * 22);
    const heading = CesiumMath.toRadians((this.layer.headingOf(hex) ?? 0) + (mode === "chase" ? 0 : 140));
    this.viewer.camera.flyToBoundingSphere(new BoundingSphere(pos, lengthM), {
      offset: new HeadingPitchRange(heading, CesiumMath.toRadians(mode === "chase" ? -8 : -24), range),
      duration: 1.6,
      complete: () => {
        if (this.following?.hex !== hex) return;
        const t = this.transformFor(hex, mode);
        if (!t) return;
        const offset =
          mode === "chase"
            ? new Cartesian3(-range * Math.cos(0.14), 0, range * Math.sin(0.14))
            : new HeadingPitchRange(heading, CesiumMath.toRadians(-24), range);
        this.viewer.camera.lookAtTransform(t, offset);
        this.started = true;
      },
    });
    this.onFollowChange(this.following);
  }

  stop(notify = true) {
    const was = this.following;
    this.following = undefined;
    this.layer.following = undefined;
    this.started = false;
    this.viewer.camera.lookAtTransform(Matrix4.IDENTITY);
    if (notify && was) this.onFollowChange(undefined);
  }

  private tick() {
    const f = this.following;
    if (!f || !this.started) return;
    const t = this.transformFor(f.hex, f.mode);
    if (!t) {
      this.stop();
      return;
    }
    // Camera position is expressed in the target's frame while following, so
    // re-applying it with the moved frame keeps the user's orbit and zoom.
    const offset = Cartesian3.clone(this.viewer.camera.position);
    this.viewer.camera.lookAtTransform(t, offset);
  }

  /** Centre and radius of what the camera shows, for the feed query. */
  viewArea(maxRadiusNm = 250): AreaQuery {
    const scene = this.viewer.scene;
    const canvas = scene.canvas;
    const camera = this.viewer.camera;
    const ellipsoid = scene.globe.ellipsoid;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pick = (x: number, y: number) => camera.pickEllipsoid(new Cartesian2(x, y), ellipsoid);
    const camCarto = Cartographic.fromCartesian(camera.positionWC);
    let center = pick(w / 2, h / 2);
    if (!center) center = Cartesian3.fromRadians(camCarto.longitude, camCarto.latitude, 0);
    const c = Cartographic.fromCartesian(center);
    let maxD = 0;
    let misses = 0;
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, 0], [w / 2, h], [0, h / 2], [w, h / 2]]) {
      const p = pick(x, y);
      if (p) maxD = Math.max(maxD, Cartesian3.distance(center, p));
      else misses++;
    }
    if (misses > 0) maxD = Math.max(maxD, camCarto.height * 1.6);
    const radiusNm = Math.max(25, Math.min(maxRadiusNm, (maxD / 1852) * 0.9));
    return { lat: CesiumMath.toDegrees(c.latitude), lon: CesiumMath.toDegrees(c.longitude), radiusNm: Math.round(radiusNm) };
  }

  flyTo(lat: number, lon: number, height = 420_000, duration = 2) {
    this.stop();
    this.viewer.camera.flyTo({
      destination: Cartesian3.fromDegrees(lon, lat - (height / 111_000) * 0.75, height),
      orientation: { heading: 0, pitch: CesiumMath.toRadians(-40), roll: 0 },
      duration,
    });
  }
}
