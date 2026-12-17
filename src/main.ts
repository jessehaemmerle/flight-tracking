import "@fontsource/b612/400.css";
import "@fontsource/b612/700.css";
import "@fontsource-variable/instrument-sans";
import "cesium/Build/Cesium/Widgets/widgets.css";
import "./styles.css";

import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  HeadingPitchRange,
  Math as CesiumMath,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
} from "cesium";
import { settings } from "./settings";
import { createGlobe, flyHome } from "./globe/viewer";
import { AircraftLayer, shapeOf } from "./globe/aircraftLayer";
import { SelectionLayer } from "./globe/selectionLayer";
import { CameraRig } from "./globe/cameraRig";
import { Tracker, type Track } from "./data/tracker";
import { Feed, type FeedStatus } from "./data/feed";
import { displayAltFt } from "./data/model";
import { typeInfo } from "./data/aircraftTypes";
import { DetailPanel } from "./ui/panel";
import { AltitudeTape, bandOf } from "./ui/tape";
import { Search } from "./ui/search";
import { SettingsPanel } from "./ui/settingsPanel";
import { Toasts } from "./ui/toasts";
import { escapeHtml as e, flightLevel, fmtAgo, fmtAltitude, fmtSpeed, fmtInt } from "./util/format";
import { altitudeCss } from "./util/colors";
import { lastRoute } from "./data/proxy";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const veil = $("veil");
const veilMsg = $("veil-msg");

const SQUAWK_TEXT: Record<string, string> = { "7500": "Entführung", "7600": "Funkausfall", "7700": "Luftnotfall" };

async function main() {
  const s = settings.value;
  // Labels are rasterised by Cesium once; the font has to be there first.
  const fonts = Promise.all([document.fonts.load('700 13px "B612"'), document.fonts.load('400 13px "B612"')]).catch(() => undefined);

  let globe;
  try {
    globe = await createGlobe($("globe"), s.mapStyle);
  } catch (err) {
    console.error(err);
    veilMsg.textContent = "Der 3D-Globus braucht WebGL. Bitte einen aktuellen Browser mit Hardwarebeschleunigung verwenden.";
    return;
  }
  await fonts;
  const { viewer } = globe;
  globe.setLighting(s.lighting);

  const params = new URLSearchParams(location.search);
  const startLat = Number(params.get("lat"));
  const startLon = Number(params.get("lon"));
  if (Number.isFinite(startLat) && Number.isFinite(startLon) && params.has("lat")) flyHome(viewer, startLat, startLon, 0);
  else flyHome(viewer, undefined, undefined, 0);

  const tracker = new Tracker();
  const layer = new AircraftLayer(viewer, {
    exaggeration: s.exaggeration,
    models: s.models,
    trails: s.trails,
    dropLines: s.dropLines,
    labels: s.labels,
  });
  const selection = new SelectionLayer(viewer);
  selection.exaggeration = s.exaggeration;
  const rig = new CameraRig(viewer, layer);
  const toasts = new Toasts($("toasts"));
  const tape = new AltitudeTape($("tape"), s.hiddenBands);
  tape.units = s.units;
  tape.exaggeration = s.exaggeration;
  tape.render();
  const feed = new Feed(s.source);
  new SettingsPanel($("settings"), $<HTMLButtonElement>("settings-btn"));

  const isShown = (t: Track) => !tape.isHidden(bandOf(t)) && (settings.value.showGround || !t.state.onGround);
  layer.filter = isShown;

  // ------------------------------------------------------------ selection

  let selected: Track | undefined;

  const panel = new DetailPanel($("panel"), {
    onClose: () => select(undefined),
    onFollow: (mode) => {
      if (!selected) return;
      if (mode) rig.follow(selected.hex, mode, shapeOf(selected).lengthM);
      else rig.stop();
    },
    onShare: (t) => void share(t),
    onRoute: (route, plausible) => {
      if (route && plausible && selected) selection.showRoute(route, selected.state);
      else selection.clearRoute();
    },
  });
  panel.units = s.units;
  rig.onFollowChange = (f) => panel.setFollow(f?.mode);

  function updateUrl() {
    const url = new URL(location.href);
    url.searchParams.delete("lat");
    url.searchParams.delete("lon");
    if (selected) url.searchParams.set("flug", selected.hex);
    else url.searchParams.delete("flug");
    history.replaceState(null, "", url);
  }

  function select(hex: string | undefined, opts: { fly?: boolean } = {}) {
    if (selected && selected.hex !== hex) {
      selected.keepLongHistory = false;
      rig.stop();
    }
    const t = hex ? tracker.tracks.get(hex) : undefined;
    const changed = t !== selected;
    selected = t;
    tracker.pinned.clear();
    if (changed) selection.clear();
    if (!t) {
      layer.selected = undefined;
      feed.extraHex = undefined;
      panel.close();
      updateUrl();
      tape.update(visibleTracks());
      return;
    }
    t.keepLongHistory = true;
    tracker.pinned.add(t.hex);
    feed.extraHex = t.hex;
    layer.selected = t.hex;
    panel.open(t, feed.currentProvider.live);
    selection.updateTrail(t, true);
    tape.update(visibleTracks(), t);
    updateUrl();
    if (opts.fly) {
      const alt = layer.heightM(displayAltFt(t.state) ?? 0);
      const range = 160_000;
      const heading = viewer.camera.heading;
      // On phones the bottom sheet covers the lower half: aim at a point
      // between camera and aircraft so the aircraft sits in the upper half.
      const shift = matchMedia("(max-width: 760px)").matches ? range * 0.32 : 0;
      const dLat = (-Math.cos(heading) * shift) / 111_320;
      const dLon = (-Math.sin(heading) * shift) / (111_320 * Math.cos((t.state.lat * Math.PI) / 180));
      const target = Cartesian3.fromDegrees(t.state.lon + dLon, t.state.lat + dLat, alt);
      viewer.camera.flyToBoundingSphere(new BoundingSphere(target, 2000), {
        offset: new HeadingPitchRange(heading, CesiumMath.toRadians(-32), range),
        duration: 1.8,
      });
    }
  }

  async function share(t: Track) {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("flug", t.hex);
    const title = `${t.state.callsign ?? t.state.registration ?? t.hex.toUpperCase()} live verfolgen`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title, url: url.toString() });
      else {
        await navigator.clipboard.writeText(url.toString());
        toasts.show("Link in die Zwischenablage kopiert.");
      }
    } catch {
      /* user cancelled */
    }
  }

  // ------------------------------------------------------------ data flow

  const visibleTracks = () => [...tracker.tracks.values()].filter(isShown);
  let firstData = true;
  let pendingDeepLink = params.get("flug")?.toLowerCase();

  feed.on("snapshot", (snap, area) => {
    const res = tracker.ingest(snap, area);
    layer.sync(tracker.tracks, res.removed);
    if (selected && !tracker.tracks.has(selected.hex)) {
      const name = selected.state.callsign ?? selected.hex.toUpperCase();
      select(undefined);
      toasts.show(`<strong>${e(name)}</strong> sendet keine Positionsdaten mehr.`);
    }
    if (selected) {
      panel.update();
      selection.updateTrail(selected);
    }
    tape.update(visibleTracks(), selected);
    renderCount();
    if (feed.currentProvider.live) {
      for (const em of res.emergencies) {
        const text = em.squawk && SQUAWK_TEXT[em.squawk] ? `squawkt ${em.squawk} (${SQUAWK_TEXT[em.squawk]})` : `meldet einen Notfall (${e(em.emergency ?? "")})`;
        toasts.show(`Notfall: <strong>${e(em.callsign ?? em.hex.toUpperCase())}</strong> ${text}.`, {
          kind: "alert",
          action: { label: "Anzeigen", run: () => select(em.hex, { fly: true }) },
        });
      }
    }
    if (pendingDeepLink && tracker.tracks.has(pendingDeepLink)) {
      select(pendingDeepLink, { fly: true });
      pendingDeepLink = undefined;
    }
    if (firstData) {
      firstData = false;
      veil.classList.add("done");
    }
  });

  let wasLive = feed.currentProvider.live;
  feed.on("providerChanged", (p) => {
    // Live and simulated aircraft must never be mixed on screen. Failing over
    // between live sources keeps everything: ICAO addresses are global.
    if (p.live !== wasLive) {
      select(undefined);
      layer.sync(tracker.tracks, tracker.clear());
    }
    wasLive = p.live;
    renderAttribution();
  });

  feed.on("status", (st) => {
    renderStatus(st);
    if (st.state === "connecting") veilMsg.textContent = st.message ?? "Flugdaten werden abgerufen …";
  });

  function renderCount() {
    const shown = visibleTracks().length;
    const total = tracker.tracks.size;
    const hidden = total - shown;
    const area = feed.currentArea;
    $("count").innerHTML =
      `<strong>${fmtInt(shown)}</strong>Flugzeuge im Umkreis von ${fmtInt(area.radiusNm)} NM` +
      (hidden > 0 ? `, ${fmtInt(hidden)} ausgeblendet` : "");
  }

  function renderAttribution() {
    const p = feed.currentProvider;
    $("attribution").innerHTML = p.live
      ? `Positionsdaten: <a href="${p.homepage}" target="_blank" rel="noopener">${e(p.attribution)}</a>`
      : "Simulierte Flüge, keine echten Positionen";
  }

  function renderStatus(st: FeedStatus) {
    const btn = $("status");
    btn.dataset.state = st.state;
    const main = $("status-main");
    const sub = $("status-sub");
    if (st.state === "live") {
      main.textContent = "Live";
      sub.textContent = `${st.provider.name}${lastRoute() === "proxy" ? " über Proxy" : ""}, ${fmtAgo(Date.now() - (st.lastUpdate ?? Date.now()))}`;
    } else if (st.state === "demo") {
      main.textContent = "Demo-Daten";
      sub.textContent = feed.currentMode === "auto" ? "Live-Quellen nicht erreichbar" : "Simulation";
    } else if (st.state === "paused") {
      main.textContent = "Pausiert";
      sub.textContent = "Tab im Hintergrund";
    } else if (st.state === "error") {
      main.textContent = "Keine Verbindung";
      sub.textContent = st.message ?? "";
    } else {
      main.textContent = "Verbinde …";
      sub.textContent = st.provider.name;
    }
    btn.title = st.message ?? "";
  }
  $("status").addEventListener("click", () => $("settings-btn").click());

  // ------------------------------------------------------------ camera & area

  let areaTimer: ReturnType<typeof setTimeout> | undefined;
  const pushArea = () => {
    clearTimeout(areaTimer);
    areaTimer = setTimeout(() => {
      if (rig.following) return;
      const area = rig.viewArea(feed.currentProvider.maxRadiusNm);
      const cur = feed.currentArea;
      const moved = Math.hypot(area.lat - cur.lat, (area.lon - cur.lon) * Math.cos((cur.lat * Math.PI) / 180)) * 60;
      if (moved > cur.radiusNm * 0.15 || Math.abs(area.radiusNm - cur.radiusNm) > cur.radiusNm * 0.2) {
        feed.setArea(area);
        renderCount();
      }
    }, 350);
  };
  viewer.camera.moveEnd.addEventListener(pushArea);
  // While following, re-centre the query on the aircraft from time to time.
  setInterval(() => {
    if (!rig.following || !selected) return;
    const cur = feed.currentArea;
    const moved = Math.hypot(selected.state.lat - cur.lat, (selected.state.lon - cur.lon) * Math.cos((cur.lat * Math.PI) / 180)) * 60;
    if (moved > cur.radiusNm * 0.3) feed.setArea({ lat: selected.state.lat, lon: selected.state.lon, radiusNm: Math.max(cur.radiusNm, 120) });
  }, 10_000);

  feed.setArea(rig.viewArea(feed.currentProvider.maxRadiusNm), false);
  renderAttribution();
  feed.start();

  // Fallback: drop the veil even if the first request hangs.
  setTimeout(() => veil.classList.add("done"), 9000);

  // ------------------------------------------------------------ picking

  const tooltip = $("tooltip");
  const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
  const pickHex = (pos: Cartesian2): string | undefined => {
    const picked = viewer.scene.pick(pos, 9, 9);
    const id = picked?.id;
    return typeof id === "string" && tracker.tracks.has(id) ? id : undefined;
  };
  handler.setInputAction((ev: { position: Cartesian2 }) => {
    const hex = pickHex(ev.position);
    if (hex) select(hex);
    else if (selected && !rig.following) select(undefined);
  }, ScreenSpaceEventType.LEFT_CLICK);

  let hoverPos: Cartesian2 | undefined;
  let hoverQueued = false;
  handler.setInputAction((ev: { endPosition: Cartesian2 }) => {
    hoverPos = Cartesian2.clone(ev.endPosition);
    if (hoverQueued) return;
    hoverQueued = true;
    setTimeout(() => {
      hoverQueued = false;
      if (!hoverPos) return;
      const hex = pickHex(hoverPos);
      layer.hovered = hex;
      viewer.scene.canvas.style.cursor = hex ? "pointer" : "";
      const t = hex ? tracker.tracks.get(hex) : undefined;
      if (!t || matchMedia("(pointer: coarse)").matches) {
        tooltip.hidden = true;
        return;
      }
      const st = t.state;
      const p = t.predict(Date.now());
      const info = typeInfo(st.typeCode);
      const level = st.onGround ? "Am Boden" : flightLevel(p.altFt) ?? fmtAltitude(p.altFt, settings.value.units);
      tooltip.innerHTML = `
        <div class="tt-cs" style="color:${altitudeCss(p.altFt, st.onGround)}">${e(st.callsign ?? st.registration ?? t.hex.toUpperCase())}</div>
        <div>${e(info?.name ?? st.typeDesc ?? st.typeCode ?? "Unbekannter Typ")}</div>
        <div class="tt-row"><span>${e(level)}</span><span>${fmtSpeed(st.gsKt, settings.value.units)}</span></div>`;
      const rect = viewer.scene.canvas.getBoundingClientRect();
      tooltip.style.left = `${rect.left + hoverPos.x}px`;
      tooltip.style.top = `${rect.top + hoverPos.y}px`;
      tooltip.hidden = false;
    }, 70);
  }, ScreenSpaceEventType.MOUSE_MOVE);
  viewer.scene.canvas.addEventListener("mouseleave", () => {
    tooltip.hidden = true;
    layer.hovered = undefined;
  });

  // ------------------------------------------------------------ search

  new Search($<HTMLInputElement>("search"), $<HTMLUListElement>("search-results"), {
    tracks: () => tracker.tracks.values(),
    selectAircraft: (hex) => select(hex, { fly: true }),
    flyTo: (lat, lon) => {
      select(undefined);
      rig.flyTo(lat, lon);
    },
    units: () => settings.value.units,
    globalLookup: async (kind, value) => {
      toasts.show(`Suche <strong>${e(value)}</strong> weltweit …`, { timeoutMs: 2500 });
      const found = await feed.lookup(kind, value);
      const a = found[0];
      if (!a) {
        toasts.show(`Kein Flugzeug mit <strong>${e(value)}</strong> gefunden. Es ist vermutlich nicht in der Luft oder außerhalb der Empfangsreichweite.`, { timeoutMs: 7000 });
        return;
      }
      const res = tracker.ingest({ aircraft: [a], receivedAt: Date.now() }, undefined);
      layer.sync(tracker.tracks, res.removed);
      feed.setArea({ lat: a.lat, lon: a.lon, radiusNm: 150 });
      select(a.hex, { fly: true });
    },
  });

  // Deep link to an aircraft outside the initial view.
  if (pendingDeepLink && /^[0-9a-f]{6}$/.test(pendingDeepLink)) {
    const hex = pendingDeepLink;
    void feed.lookup("hex", hex).then((found) => {
      const a = found.find((x) => x.hex === hex);
      if (!a || !pendingDeepLink) return;
      const res = tracker.ingest({ aircraft: [a], receivedAt: Date.now() }, undefined);
      layer.sync(tracker.tracks, res.removed);
      feed.setArea({ lat: a.lat, lon: a.lon, radiusNm: 150 });
      select(hex, { fly: true });
      pendingDeepLink = undefined;
    });
  }

  // ------------------------------------------------------------ controls

  const home = () => {
    select(undefined);
    rig.stop();
    flyHome(viewer);
  };
  $("btn-home").addEventListener("click", home);

  const north = () => {
    const center = viewer.camera.pickEllipsoid(new Cartesian2(viewer.canvas.clientWidth / 2, viewer.canvas.clientHeight / 2));
    if (!center) {
      viewer.camera.setView({ orientation: { heading: 0, pitch: viewer.camera.pitch, roll: 0 } });
      return;
    }
    const range = Cartesian3.distance(viewer.camera.positionWC, center);
    viewer.camera.flyToBoundingSphere(new BoundingSphere(center, 1), {
      offset: new HeadingPitchRange(0, viewer.camera.pitch, range),
      duration: 0.8,
    });
  };
  $("btn-north").addEventListener("click", north);

  const viewBtn = $("btn-view");
  const toggleView = () => {
    rig.stop();
    const topDown = viewer.camera.pitch < CesiumMath.toRadians(-80);
    const center = viewer.camera.pickEllipsoid(new Cartesian2(viewer.canvas.clientWidth / 2, viewer.canvas.clientHeight / 2));
    if (!center) return;
    const range = Cartesian3.distance(viewer.camera.positionWC, center);
    viewer.camera.flyToBoundingSphere(new BoundingSphere(center, 1), {
      offset: new HeadingPitchRange(viewer.camera.heading, CesiumMath.toRadians(topDown ? -38 : -90), topDown ? range : range * 0.85),
      duration: 1,
    });
  };
  viewBtn.addEventListener("click", toggleView);

  $("btn-locate").addEventListener("click", () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        select(undefined);
        rig.flyTo(pos.coords.latitude, pos.coords.longitude, 260_000);
      },
      () => toasts.show("Standort nicht verfügbar. Bitte den Zugriff im Browser erlauben."),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  });

  const needle = $("north-needle");
  viewer.scene.postRender.addEventListener(() => {
    needle.style.transform = `rotate(${-CesiumMath.toDegrees(viewer.camera.heading)}deg)`;
    const topDown = viewer.camera.pitch < CesiumMath.toRadians(-80);
    const label = topDown ? "2D" : "3D";
    if (viewBtn.textContent !== label) viewBtn.textContent = label;
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === "Escape" && $("settings").hidden) {
      if (rig.following) rig.stop();
      else select(undefined);
    } else if (ev.key === "f" && selected) {
      if (rig.following) rig.stop();
      else rig.follow(selected.hex, "orbit", shapeOf(selected).lengthM);
    } else if (ev.key === "h") home();
    else if (ev.key === "n") north();
    else if (ev.key === "v") toggleView();
  });

  // ------------------------------------------------------------ settings

  settings.subscribe((v, changed) => {
    if (changed.includes("mapStyle")) globe.setMapStyle(v.mapStyle);
    if (changed.includes("lighting")) globe.setLighting(v.lighting);
    if (changed.some((k) => ["exaggeration", "models", "trails", "dropLines", "labels"].includes(k))) {
      layer.setOptions({ exaggeration: v.exaggeration, models: v.models, trails: v.trails, dropLines: v.dropLines, labels: v.labels });
    }
    if (changed.includes("exaggeration")) {
      selection.exaggeration = v.exaggeration;
      if (selected) selection.updateTrail(selected, true);
      tape.exaggeration = v.exaggeration;
      tape.render();
      tape.update(visibleTracks(), selected);
    }
    if (changed.includes("units")) {
      panel.units = v.units;
      tape.units = v.units;
      tape.render();
      tape.update(visibleTracks(), selected);
    }
    if (changed.includes("source")) feed.setMode(v.source);
    if (changed.includes("showGround")) {
      tape.update(visibleTracks(), selected);
      renderCount();
    }
  });
  tape.onToggle = (hidden) => {
    settings.set({ hiddenBands: hidden });
    tape.update(visibleTracks(), selected);
    renderCount();
  };

  setInterval(() => {
    panel.update();
    if (feed.status.state === "live") renderStatus(feed.status);
  }, 1000);

  // Exposed for debugging in the browser console and for end-to-end tests.
  Object.assign(window, { __luftlage: { viewer, tracker, feed, layer, select, rig } });
}

void main();
