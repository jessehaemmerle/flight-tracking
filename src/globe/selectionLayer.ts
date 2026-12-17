import {
  ArcType,
  Cartesian2,
  Cartesian3,
  Color,
  GeometryInstance,
  HorizontalOrigin,
  LabelStyle,
  Material,
  MaterialAppearance,
  NearFarScalar,
  PolylineColorAppearance,
  PolylineDashMaterialProperty,
  PolylineGeometry,
  Primitive,
  VerticalOrigin,
  WallGeometry,
  type Entity,
  type Viewer,
} from "cesium";
import type { Track } from "../data/tracker";
import type { RouteInfo } from "../data/enrichment";
import { altitudeRgb, SELECT_COLOR } from "../util/colors";
import { FT_TO_M } from "../util/geo";
import { airportByIcao } from "../data/airports";

function wallGradient(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  // Texture t runs bottom → top on a wall; canvas y runs top → bottom.
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, "rgba(255,63,180,0)");
  g.addColorStop(0.7, "rgba(255,63,180,0.10)");
  g.addColorStop(1, "rgba(255,63,180,0.30)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  return c;
}

/** Full-length altitude-coloured trail, the curtain below it and the route. */
export class SelectionLayer {
  private viewer: Viewer;
  private trail?: Primitive;
  private wall?: Primitive;
  private routeEntities: Entity[] = [];
  private lastKey = "";
  private gradient = wallGradient();
  private wallAppearance: MaterialAppearance | undefined;
  exaggeration = 1;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  private heightM(ft: number) {
    return ft * FT_TO_M * this.exaggeration;
  }

  clear() {
    this.clearTrail();
    this.clearRoute();
    this.lastKey = "";
  }

  private clearTrail() {
    const prims = this.viewer.scene.primitives;
    if (this.trail) prims.remove(this.trail);
    if (this.wall) prims.remove(this.wall);
    this.trail = this.wall = undefined;
  }

  clearRoute() {
    for (const e of this.routeEntities) this.viewer.entities.remove(e);
    this.routeEntities = [];
  }

  /** Rebuilds trail and curtain when the history changed. */
  updateTrail(track: Track, force = false) {
    const h = track.history;
    const key = `${track.hex}:${h.length}:${h[h.length - 1]?.t}:${this.exaggeration}`;
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    this.clearTrail();
    if (h.length < 2) return;
    const positions: Cartesian3[] = [];
    const colors: Color[] = [];
    const heights: number[] = [];
    const ground: number[] = [];
    for (const p of h) {
      const hm = this.heightM(p.renderAltFt);
      positions.push(Cartesian3.fromDegrees(p.lon, p.lat, hm));
      const [r, g, b] = altitudeRgb(p.altFt, p.onGround);
      colors.push(new Color(r, g, b, 1));
      heights.push(hm);
      ground.push(0);
    }
    const prims = this.viewer.scene.primitives;
    this.trail = prims.add(
      new Primitive({
        geometryInstances: new GeometryInstance({
          geometry: new PolylineGeometry({ positions, width: 3.5, colors, colorsPerVertex: true, arcType: ArcType.NONE }),
        }),
        appearance: new PolylineColorAppearance({ translucent: false }),
        asynchronous: false,
      }),
    );
    if (h.some((p) => !p.onGround)) {
      this.wall = prims.add(
        new Primitive({
          geometryInstances: new GeometryInstance({
            geometry: new WallGeometry({
              positions: h.map((p) => Cartesian3.fromDegrees(p.lon, p.lat, 0)),
              maximumHeights: heights,
              minimumHeights: ground,
              vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat,
            }),
          }),
          // One appearance (and texture) for every rebuild: Primitive.destroy
          // does not free appearance materials.
          appearance: (this.wallAppearance ??= new MaterialAppearance({
            material: Material.fromType("Image", { image: this.gradient, repeat: new Cartesian2(1, 1) }),
            translucent: true,
            faceForward: true,
            flat: true,
            materialSupport: MaterialAppearance.MaterialSupport.TEXTURED,
          })),
          asynchronous: false,
        }),
      );
    }
  }

  showRoute(route: RouteInfo, current?: { lat: number; lon: number }) {
    this.clearRoute();
    const magenta = Color.fromCssColorString(SELECT_COLOR);
    const o = Cartesian3.fromDegrees(route.origin.lon, route.origin.lat, 0);
    const d = Cartesian3.fromDegrees(route.destination.lon, route.destination.lat, 0);
    const add = (e: Entity.ConstructorOptions) => this.routeEntities.push(this.viewer.entities.add(e));
    // Planned great-circle route, flown part faint, remaining part bright.
    add({
      polyline: {
        positions: [o, d],
        arcType: ArcType.GEODESIC,
        width: 2,
        material: new PolylineDashMaterialProperty({ color: magenta.withAlpha(0.45), dashLength: 18 }),
      },
    });
    if (current) {
      add({
        polyline: {
          positions: [Cartesian3.fromDegrees(current.lon, current.lat, 0), d],
          arcType: ArcType.GEODESIC,
          width: 3,
          material: new PolylineDashMaterialProperty({ color: magenta, dashLength: 22, gapColor: Color.TRANSPARENT }),
        },
      });
    }
    for (const [ap, pos, role] of [
      [route.origin, o, "Abflug"],
      [route.destination, d, "Ziel"],
    ] as const) {
      add({
        position: pos,
        point: { pixelSize: 9, color: Color.fromCssColorString("#0c1626"), outlineColor: magenta, outlineWidth: 3 },
        label: {
          text: `${ap.iata ?? ap.icao ?? ""}  ${(ap.icao && airportByIcao.get(ap.icao)?.city) ?? ap.city ?? ap.name}`,
          font: '700 13px "B612", system-ui, sans-serif',
          fillColor: Color.WHITE,
          outlineColor: Color.fromCssColorString("#08101d"),
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: HorizontalOrigin.LEFT,
          verticalOrigin: VerticalOrigin.CENTER,
          pixelOffset: new Cartesian2(12, 0),
          scaleByDistance: new NearFarScalar(2e5, 1, 8e6, 0.75),
        },
        description: role,
      });
    }
  }
}
