import {
  buildModuleUrl,
  Cartesian3,
  Color,
  Credit,
  ImageryLayer,
  Ion,
  JulianDate,
  Math as CesiumMath,
  ShadowMode,
  SceneMode,
  TileMapServiceImageryProvider,
  UrlTemplateImageryProvider,
  Viewer,
  WebMercatorTilingScheme,
} from "cesium";
import type { MapStyle } from "../settings";
import { CARTO_API_KEY } from "../config";

// No Cesium ion services are used; an empty token keeps it from nagging.
Ion.defaultAccessToken = "";

export interface Globe {
  viewer: Viewer;
  setMapStyle(style: MapStyle): void;
  setLighting(on: boolean): void;
}

const STYLES: Record<MapStyle, { url: string; subdomains?: string[]; credit: string; maxLevel: number; carto?: boolean }> = {
  dark: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    subdomains: ["a", "b", "c", "d"],
    carto: true,
    credit: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
    maxLevel: 18,
  },
  light: {
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    subdomains: ["a", "b", "c", "d"],
    carto: true,
    credit: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
    maxLevel: 18,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    credit: "Bilder © Esri, Maxar, Earthstar Geographics und GIS User Community",
    maxLevel: 18,
  },
};

function styleProvider(style: MapStyle, withKey: boolean) {
  const s = STYLES[style];
  const url = withKey ? `${s.url}?api_key=${encodeURIComponent(CARTO_API_KEY)}` : s.url;
  return new UrlTemplateImageryProvider({
    url,
    subdomains: s.subdomains,
    customTags: { r: () => (window.devicePixelRatio > 1.5 ? "@2x" : "") },
    tilingScheme: new WebMercatorTilingScheme(),
    maximumLevel: s.maxLevel,
    credit: new Credit(s.credit, false),
  });
}

export async function createGlobe(container: HTMLElement, style: MapStyle): Promise<Globe> {
  // Natural Earth II ships with Cesium: the globe always has a surface, even
  // when the tile servers are unreachable.
  const offline = await TileMapServiceImageryProvider.fromUrl(buildModuleUrl("Assets/Textures/NaturalEarthII"));
  const viewer = new Viewer(container, {
    baseLayer: new ImageryLayer(offline),
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shadows: false,
    terrainShadows: ShadowMode.DISABLED,
    shouldAnimate: true,
    msaaSamples: 4,
    sceneMode: SceneMode.SCENE3D,
  });
  const scene = viewer.scene;
  const globe = scene.globe;
  globe.baseColor = Color.fromCssColorString("#0b1424");
  globe.showGroundAtmosphere = true;
  globe.depthTestAgainstTerrain = false;
  globe.maximumScreenSpaceError = 1.6;
  // Show the night side from continental zoom levels upward; up close the
  // map stays fully readable.
  globe.lightingFadeOutDistance = 2.2e6;
  globe.lightingFadeInDistance = 7e6;
  scene.fog.enabled = true;
  scene.fog.density = 1.6e-4;
  scene.backgroundColor = Color.fromCssColorString("#050a14");
  scene.highDynamicRange = false;
  if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
  scene.screenSpaceCameraController.minimumZoomDistance = 150;
  scene.screenSpaceCameraController.maximumZoomDistance = 25_000_000;
  viewer.clock.currentTime = JulianDate.now();
  (viewer.cesiumWidget.creditContainer as HTMLElement).classList.add("credits");

  let styleLayer: ImageryLayer | undefined;
  let currentStyle = style;
  // If tiles requested with the CARTO key keep failing while none succeed,
  // the key is not accepted: load the tiles without it for this visit.
  let cartoKeyRejected = false;
  const setMapStyle = (s: MapStyle) => {
    currentStyle = s;
    if (styleLayer) viewer.imageryLayers.remove(styleLayer, true);
    const withKey = !!STYLES[s].carto && !!CARTO_API_KEY && !cartoKeyRejected;
    const provider = styleProvider(s, withKey);
    if (withKey) {
      let ok = 0;
      let failed = 0;
      const request = provider.requestImage.bind(provider);
      provider.requestImage = (x, y, level, req) => {
        const p = request(x, y, level, req);
        p?.then(
          () => void ok++,
          () => {
            failed++;
            if (failed >= 6 && ok === 0 && !cartoKeyRejected && currentStyle === s && styleLayer?.imageryProvider === provider) {
              cartoKeyRejected = true;
              console.warn("CARTO-Kacheln mit API-Key schlagen fehl, lade sie ohne Key.");
              setMapStyle(s);
            }
          },
        );
        return p;
      };
    }
    styleLayer = viewer.imageryLayers.addImageryProvider(provider);
    if (s === "dark") {
      styleLayer.brightness = 1.25;
      styleLayer.contrast = 1.05;
    }
    // The real-time day/night boundary darkens the night side of bright maps.
    styleLayer.nightAlpha = s === "dark" ? 1 : 0.55;
    styleLayer.dayAlpha = 1;
  };
  setMapStyle(style);

  const setLighting = (on: boolean) => {
    globe.enableLighting = on;
    globe.dynamicAtmosphereLighting = on;
    globe.dynamicAtmosphereLightingFromSun = on;
  };

  // Keep the scene clock on wall time so the terminator matches reality.
  viewer.clock.onTick.addEventListener((clock) => {
    const now = JulianDate.now();
    if (Math.abs(JulianDate.secondsDifference(now, clock.currentTime)) > 5) clock.currentTime = now;
  });

  return { viewer, setMapStyle, setLighting };
}

export function flyHome(viewer: Viewer, lat = 48.2, lon = 16.37, duration = 2.5) {
  viewer.camera.flyTo({
    destination: Cartesian3.fromDegrees(lon - 0.2, lat - 3.4, 420_000),
    orientation: { heading: CesiumMath.toRadians(6), pitch: CesiumMath.toRadians(-38), roll: 0 },
    duration,
  });
}
