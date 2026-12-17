import type { Track } from "../data/tracker";
import { DB_FLAG_LADD, DB_FLAG_MILITARY, DB_FLAG_PIA, displayAltFt, isEmergencySquawk, verticalRateFpm } from "../data/model";
import { CATEGORY_LABEL, ENGINE_KIND_LABEL, typeInfo, WAKE_LABEL, type TypeInfo } from "../data/aircraftTypes";
import { countryForHex, flagEmoji } from "../data/icaoCountries";
import { airlineFromCallsign, flightNumber } from "../data/airlines";
import { fetchAircraftDetails, fetchPhoto, fetchRoute, type AircraftDetails, type PhotoInfo, type RouteInfo } from "../data/enrichment";
import { demo } from "../data/providers/index";
import { airportByIcao } from "../data/airports";
import { distanceM, KT_TO_MS, routeProjection } from "../util/geo";
import { altitudeCss } from "../util/colors";
import {
  compassPoint,
  countryName,
  escapeHtml as e,
  fmtCoord,
  fmtDec,
  spacedFlightNumber,
  flightLevel,
  fmtAgo,
  fmtAltitude,
  fmtAltitudeAlt,
  fmtClock,
  fmtDistance,
  fmtDuration,
  fmtHeading,
  fmtInt,
  fmtMach,
  fmtSpeed,
  fmtSpeedAlt,
  fmtVRate,
  type UnitSystem,
} from "../util/format";
import { drawProfile, drawTypePlan } from "./drawings";
import { shapeOf } from "../globe/aircraftLayer";
import type { FollowMode } from "../globe/cameraRig";

const SQUAWK_MEANING: Record<string, string> = {
  "7500": "Entführung",
  "7600": "Funkausfall",
  "7700": "Luftnotfall",
  "7000": "VFR (Europa)",
  "1200": "VFR (Nordamerika)",
  "2000": "ohne Zuweisung",
};

const SOURCE_LABEL: Record<string, string> = {
  adsb: "ADS-B",
  mlat: "Multilateration (MLAT)",
  tisb: "TIS-B",
  adsr: "ADS-R",
  modes: "Mode S",
  adsc: "ADS-C (Satellit)",
  flarm: "FLARM",
  other: "sonstige",
  sim: "Simulation",
};

const ICON = {
  close: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12"/></svg>',
  orbit: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.5a6.5 6.5 0 1 1-6.1 4.3"/><path d="M1.6 2.2l.3 3.6 3.5-.6"/></svg>',
  chase: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l1.2 5 4.8 2.2v1.3L9.1 9.3l-.3 3.3 1.6 1.2v1L8 14.2l-2.4.6v-1l1.6-1.2-.3-3.3L2 10.5V9.2L6.8 7z"/></svg>',
  share: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2M5 5l3-3 3 3M3 8v5.5h10V8"/></svg>',
};

export interface PanelCallbacks {
  onClose(): void;
  onFollow(mode: FollowMode | undefined): void;
  onShare(track: Track): void;
  onRoute(route: RouteInfo | undefined, plausible: boolean): void;
}

type Phase = "climb" | "cruise" | "descent" | "ground";

function phaseOf(track: Track): Phase {
  const s = track.state;
  if (s.onGround) return "ground";
  const vr = verticalRateFpm(s) ?? 0;
  if (vr > 300) return "climb";
  if (vr < -300) return "descent";
  return "cruise";
}

const PHASE_LABEL: Record<Phase, string> = { climb: "Steigflug", cruise: "Reiseflug", descent: "Sinkflug", ground: "Am Boden" };

export class DetailPanel {
  private el: HTMLElement;
  private cb: PanelCallbacks;
  private track: Track | undefined;
  private ctrl: AbortController | undefined;
  private details: AircraftDetails | undefined;
  private route: RouteInfo | undefined;
  private photo: PhotoInfo | undefined;
  private routeState: "loading" | "none" | "ok" = "none";
  private lastProfile = 0;
  units: UnitSystem = "aviation";
  live = true;
  follow: FollowMode | undefined;

  constructor(el: HTMLElement, cb: PanelCallbacks) {
    this.el = el;
    this.cb = cb;
    el.addEventListener("click", (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-action]");
      if (!btn || !this.track) return;
      const action = btn.dataset.action;
      if (action === "close") this.cb.onClose();
      else if (action === "orbit" || action === "chase") {
        this.follow = this.follow === action ? undefined : action;
        this.cb.onFollow(this.follow);
        this.renderActions();
      } else if (action === "share") this.cb.onShare(this.track);
    });
  }

  get hex() {
    return this.track?.hex;
  }

  get isOpen() {
    return !this.el.hidden;
  }

  open(track: Track, live: boolean) {
    const same = this.track?.hex === track.hex;
    this.track = track;
    this.live = live;
    if (!same) {
      this.ctrl?.abort();
      this.ctrl = new AbortController();
      this.details = this.route = this.photo = undefined;
      this.follow = undefined;
      this.routeState = live && track.state.callsign ? "loading" : "none";
      this.renderSkeleton();
      void this.enrich(track);
    }
    this.el.hidden = false;
    document.body.classList.add("panel-open");
    this.update();
  }

  close() {
    this.ctrl?.abort();
    this.track = undefined;
    this.follow = undefined;
    this.el.hidden = true;
    this.el.innerHTML = "";
    document.body.classList.remove("panel-open");
  }

  setFollow(mode: FollowMode | undefined) {
    this.follow = mode;
    this.renderActions();
  }

  private async enrich(track: Track) {
    const signal = this.ctrl!.signal;
    const hex = track.hex;
    const cs = track.state.callsign;
    if (!this.live) {
      const r = demo.routeFor(cs);
      if (r) {
        this.route = {
          origin: { icao: r.origin.icao, iata: r.origin.iata, name: r.origin.name, city: r.origin.city, countryIso: r.origin.country, lat: r.origin.lat, lon: r.origin.lon },
          destination: { icao: r.dest.icao, iata: r.dest.iata, name: r.dest.name, city: r.dest.city, countryIso: r.dest.country, lat: r.dest.lat, lon: r.dest.lon },
          source: "Simulation",
        };
        this.routeState = "ok";
      }
      this.renderAll();
      this.emitRoute();
      return;
    }
    this.routeState = cs ? "loading" : "none";
    const guard = <T,>(p: Promise<T>) => p.catch(() => undefined);
    const detailsP = guard(fetchAircraftDetails(hex, signal)).then((d) => {
      if (signal.aborted) return;
      this.details = d;
      this.renderAll();
      return d;
    });
    const routeP = cs
      ? guard(fetchRoute(cs, signal)).then((r) => {
          if (signal.aborted) return;
          this.route = r;
          this.routeState = r ? "ok" : "none";
          this.renderAll();
          this.emitRoute();
        })
      : Promise.resolve();
    // Photos by ICAO address first, then by registration once that is known.
    const photoP = detailsP.then(async (d) => {
      const p = await guard(fetchPhoto(hex, d?.registration ?? track.state.registration, signal));
      if (signal.aborted) return;
      this.photo = p;
      this.renderPhoto();
    });
    await Promise.all([detailsP, routeP, photoP]);
  }

  private routePlausibility(): { plausible: boolean; alongM: number; totalM: number } | undefined {
    const r = this.route;
    const t = this.track;
    if (!r || !t) return undefined;
    const totalM = distanceM(r.origin, r.destination);
    const { alongM, crossM } = routeProjection(r.origin, r.destination, t.state);
    // Callsign-based route data can be stale; flag it when the aircraft is far off.
    const plausible = crossM < Math.max(120_000, totalM * 0.22) && alongM > -150_000 && alongM < totalM + 150_000;
    return { plausible, alongM: Math.max(0, Math.min(totalM, alongM)), totalM };
  }

  private emitRoute() {
    const p = this.routePlausibility();
    this.cb.onRoute(this.route, p?.plausible ?? false);
  }

  // ---------------------------------------------------------------- rendering

  private renderSkeleton() {
    this.el.innerHTML = `
      <button class="panel-close" type="button" data-action="close" aria-label="Details schließen">${ICON.close}</button>
      <div class="panel-scroll">
        <figure class="photo" data-k="photo"></figure>
        <div class="strip" data-k="strip"></div>
        <div class="panel-body">
          <div data-k="airline"></div>
          <div data-k="badges" class="badges"></div>
          <section class="section" data-k="route"></section>
          <section class="section">
            <h3>Live-Daten</h3>
            <dl class="telemetry" data-k="telemetry"></dl>
          </section>
          <section class="section">
            <h3>Höhen- und Geschwindigkeitsverlauf</h3>
            <canvas class="chart" data-k="chart"></canvas>
            <div class="chart-legend"><span class="l-alt">Höhe</span><span class="l-spd">Geschwindigkeit über Grund</span></div>
          </section>
          <section class="section" data-k="aircraft"></section>
          <div class="actions" data-k="actions"></div>
          <div class="links" data-k="links"></div>
        </div>
      </div>`;
    this.renderAll();
    this.renderPhoto();
  }

  private q<T extends HTMLElement = HTMLElement>(k: string): T | null {
    return this.el.querySelector<T>(`[data-k="${k}"]`);
  }

  private renderAll() {
    if (!this.track) return;
    this.renderStrip();
    this.renderAirline();
    this.renderBadges();
    this.renderRoute();
    this.renderTelemetry();
    this.renderAircraft();
    this.renderActions();
    this.renderLinks();
  }

  /** Called every second and on new data. */
  update() {
    if (!this.track || this.el.hidden) return;
    const t = this.track;
    this.el.dataset.phase = phaseOf(t);
    this.el.dataset.alert = String(isEmergencySquawk(t.state.squawk));
    this.renderStrip();
    this.renderTelemetry();
    this.renderBadges();
    if (this.route) this.renderRouteProgress();
    const now = Date.now();
    if (now - this.lastProfile > 4000) {
      this.lastProfile = now;
      const c = this.q<HTMLCanvasElement>("chart");
      if (c) drawProfile(c, t.history);
    }
  }

  private typeCode() {
    return this.details?.typeCode ?? this.track?.state.typeCode;
  }

  private typeInfo(): TypeInfo | undefined {
    return typeInfo(this.typeCode());
  }

  private registration() {
    return this.track?.state.registration ?? this.details?.registration;
  }

  private renderStrip() {
    const el = this.q("strip");
    const t = this.track;
    if (!el || !t) return;
    const s = t.state;
    const p = t.predict(Date.now());
    const alt = s.onGround ? undefined : p.altFt;
    const vr = verticalRateFpm(s) ?? 0;
    const arrow = s.onGround ? "" : vr > 300 ? "↑" : vr < -300 ? "↓" : "→";
    const levelText = s.onGround ? "Boden" : flightLevel(alt) ?? fmtAltitude(alt, this.units);
    const target = s.navAltFt !== undefined && Math.abs(s.navAltFt - (alt ?? 0)) > 150 ? flightLevel(s.navAltFt) ?? fmtAltitude(s.navAltFt, this.units) : undefined;
    const info = this.typeInfo();
    const fn = spacedFlightNumber(this.route?.flightNumberIata) ?? flightNumber(s.callsign, this.route?.airline?.iata);
    const ident = s.callsign ?? this.registration() ?? t.hex.toUpperCase();
    el.innerHTML = `
      <div><span class="s-big">${e(ident)}</span><span class="s-small">${e(fn ?? (s.callsign ? this.registration() ?? "" : t.hex.toUpperCase()))}</span></div>
      <div><span class="s-mid">${e(this.typeCode() ?? "????")}${info ? `/${info.wake}` : ""}</span><span class="s-small">${e(this.registration() ?? "–")}</span></div>
      <div><span class="s-mid"><span class="s-arrow" aria-hidden="true">${arrow}</span>${e(levelText)}</span><span class="s-small">${target ? `Ziel ${e(target)}` : PHASE_LABEL[phaseOf(t)]}</span></div>
      <div><span class="s-mid">${e(s.squawk ?? "––––")}</span><span class="s-small">${e(fmtHeading(p.heading))}</span></div>`;
  }

  private renderAirline() {
    const el = this.q("airline");
    const t = this.track;
    if (!el || !t) return;
    const fallback = airlineFromCallsign(t.state.callsign);
    const al: RouteInfo["airline"] = this.route?.airline ?? (fallback ? { name: fallback.name, iata: fallback.iata, icao: fallback.icao } : undefined);
    const owner = this.details?.owner ?? t.state.operator;
    if (!al && !owner) {
      el.innerHTML = "";
      return;
    }
    const iata = al?.iata;
    const logo = iata && this.live ? `<img src="https://pics.avs.io/120/40/${encodeURIComponent(iata)}.png" alt="" loading="lazy" onerror="this.remove()">` : "";
    const alCountry = countryName(al?.countryIso, al?.country);
    const sub = al && owner && owner.toLowerCase() !== al.name.toLowerCase() ? `Halter: ${e(owner)}` : alCountry ? e(alCountry) : "";
    el.className = "airline";
    el.innerHTML = `${logo}<div><div class="airline-name">${e(al?.name ?? owner ?? "")}</div>${sub ? `<div class="airline-sub">${sub}</div>` : ""}</div>`;
  }

  private renderBadges() {
    const el = this.q("badges");
    const t = this.track;
    if (!el || !t) return;
    const s = t.state;
    const out: string[] = [];
    if (isEmergencySquawk(s.squawk)) out.push(`<span class="badge" data-kind="alert">Squawk ${e(s.squawk!)}: ${SQUAWK_MEANING[s.squawk!]}</span>`);
    else if (s.emergency && s.emergency !== "none") out.push(`<span class="badge" data-kind="alert">Notfall gemeldet (${e(s.emergency)})</span>`);
    if ((s.dbFlags ?? 0) & DB_FLAG_MILITARY) out.push('<span class="badge" data-kind="mil">Militär</span>');
    if ((s.dbFlags ?? 0) & DB_FLAG_PIA) out.push('<span class="badge">Anonymisierte Adresse (PIA)</span>');
    if ((s.dbFlags ?? 0) & DB_FLAG_LADD) out.push('<span class="badge">Datensperre (LADD)</span>');
    if (s.source === "sim") out.push('<span class="badge" data-kind="sim">Simulierter Flug</span>');
    if (s.source === "mlat") out.push('<span class="badge">Position per MLAT</span>');
    out.push(`<span class="badge">${PHASE_LABEL[phaseOf(t)]}</span>`);
    const html = out.join("");
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  private renderRoute() {
    const el = this.q("route");
    if (!el) return;
    if (this.routeState === "loading") {
      el.innerHTML = `<h3>Route</h3><p class="muted"><span class="skeleton"></span></p>`;
      return;
    }
    const r = this.route;
    if (!r) {
      el.innerHTML = `<h3>Route</h3><p class="muted">${this.track?.state.callsign ? "Für dieses Rufzeichen sind keine Routendaten bekannt." : "Ohne Rufzeichen lässt sich keine Route zuordnen."}</p>`;
      return;
    }
    const ap = (a: RouteInfo["origin"], cls: string) => `
      <div class="route-ap ${cls}">
        <div class="code">${e(a.iata ?? a.icao ?? "–")}</div>
        <div class="city">${e((a.icao && airportByIcao.get(a.icao)?.city) ?? a.city ?? a.name)} ${a.countryIso ? flagEmoji(a.countryIso.toUpperCase()) : ""}</div>
        <div class="name">${e(a.name)}${a.icao ? ` (${e(a.icao)})` : ""}</div>
      </div>`;
    el.innerHTML = `
      <h3>Route</h3>
      <div class="route-ends">${ap(r.origin, "orig")}<div class="route-mid" data-k="route-dist"></div>${ap(r.destination, "dest")}</div>
      <div class="progress" aria-hidden="true"><div class="progress-fill" data-k="pfill"></div>
        <svg class="progress-plane" data-k="pplane" viewBox="0 0 32 32"><path d="M16 4l2.2 9.5 9.3 4.2v2.4l-9.2-2.3-.6 6.6 3.1 2.4v1.9L16 27.5l-4.8 1.2v-1.9l3.1-2.4-.6-6.6-9.2 2.3v-2.4l9.3-4.2z"/></svg></div>
      <div class="route-stats" data-k="route-stats"></div>
      <p class="route-note" data-k="route-note" hidden></p>`;
    this.renderRouteProgress();
  }

  private renderRouteProgress() {
    const t = this.track;
    const p = this.routePlausibility();
    if (!t || !p) return;
    const frac = p.totalM ? p.alongM / p.totalM : 0;
    const fill = this.q("pfill");
    const plane = this.q("pplane") as unknown as SVGElement | null;
    if (fill) fill.style.width = `${(frac * 100).toFixed(1)}%`;
    if (plane) plane.style.left = `${(frac * 100).toFixed(1)}%`;
    const dist = this.q("route-dist");
    if (dist) dist.textContent = fmtDistance(p.totalM, this.units === "metric" ? "metric" : "aviation");
    const stats = this.q("route-stats");
    const remaining = p.totalM - p.alongM;
    const gs = (t.state.gsKt ?? 0) * KT_TO_MS;
    if (stats) {
      const eta = gs > 40 && !t.state.onGround ? `Ankunft ca. ${fmtClock(Date.now() + (remaining / gs) * 1000 + 6 * 60_000)}` : "";
      stats.innerHTML = `<span>${fmtDistance(p.alongM, this.units)} geflogen</span><span>${eta}</span><span>noch ${fmtDistance(remaining, this.units)}${gs > 40 ? ` (${fmtDuration(remaining / gs)})` : ""}</span>`;
    }
    const note = this.q("route-note");
    if (note) {
      note.hidden = p.plausible;
      note.textContent = p.plausible ? "" : `Die Position passt nicht zur hinterlegten Route (${this.route?.source}). Das Rufzeichen wird vermutlich für eine andere Strecke genutzt.`;
    }
  }

  private renderTelemetry() {
    const el = this.q("telemetry");
    const t = this.track;
    if (!el || !t) return;
    const s = t.state;
    const u = this.units;
    const p = t.predict(Date.now());
    const rows: [string, string][] = [];
    const alt = s.onGround ? undefined : p.altFt;
    rows.push(["Höhe (barometrisch)", s.onGround ? "Am Boden" : `${fmtAltitude(alt, u)}<small>${fmtAltitudeAlt(alt, u)}</small>`]);
    if (s.altGeomFt !== undefined && !s.onGround) rows.push(["Höhe (GNSS)", `${fmtAltitude(s.altGeomFt, u)}<small>${fmtAltitudeAlt(s.altGeomFt, u)}</small>`]);
    const vr = verticalRateFpm(s);
    if (vr !== undefined) rows.push(["Vertikalrate", fmtVRate(vr, u)]);
    rows.push(["Geschwindigkeit (Grund)", `${fmtSpeed(s.gsKt, u)}<small>${fmtSpeedAlt(s.gsKt, u)}</small>`]);
    if (s.iasKt !== undefined) rows.push(["Angezeigte Fahrt (IAS)", fmtSpeed(s.iasKt, u)]);
    if (s.tasKt !== undefined) rows.push(["Wahre Fahrt (TAS)", fmtSpeed(s.tasKt, u)]);
    if (s.mach !== undefined) rows.push(["Machzahl", fmtMach(s.mach)]);
    rows.push(["Kurs über Grund", `${fmtHeading(p.heading)}<small>${compassPoint(p.heading)}</small>`]);
    if (s.navAltFt !== undefined) rows.push(["Gewählte Höhe (Autopilot)", fmtAltitude(s.navAltFt, u)]);
    if (s.navHeading !== undefined) rows.push(["Gewählter Steuerkurs", fmtHeading(s.navHeading)]);
    if (s.windDir !== undefined && s.windKt !== undefined) rows.push(["Wind", `${fmtHeading(s.windDir)} / ${fmtSpeed(s.windKt, u)}`]);
    if (s.oatC !== undefined) rows.push(["Außentemperatur", `${fmtInt(s.oatC)} °C`]);
    if (s.navQnh !== undefined) rows.push(["Eingestelltes QNH", `${fmtInt(s.navQnh)} hPa`]);
    rows.push(["Squawk", s.squawk ? `${e(s.squawk)}${SQUAWK_MEANING[s.squawk] ? `<small>${SQUAWK_MEANING[s.squawk]}</small>` : ""}` : "–"]);
    rows.push(["Position", fmtCoord(p.lat, p.lon)]);
    rows.push(["Quelle", `${SOURCE_LABEL[s.source] ?? s.source}<small>${fmtAgo(Date.now() - s.posTime)}</small>`]);
    if (s.rssi !== undefined) rows.push(["Signalstärke", `${fmtDec(s.rssi)} dBFS`]);
    const html = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    el.innerHTML = html;
    const altDd = el.querySelector<HTMLElement>("div:first-child dd");
    if (altDd) altDd.style.color = altitudeCss(alt, s.onGround);
  }

  private renderAircraft() {
    const el = this.q("aircraft");
    const t = this.track;
    if (!el || !t) return;
    const s = t.state;
    const info = this.typeInfo();
    const d = this.details;
    const { shape, engines } = shapeOf(t);
    const country = countryForHex(t.hex);
    const typeName = info?.name ?? d?.manufacturer ? `${info?.name ?? `${d?.manufacturer ?? ""} ${d?.typeName ?? ""}`.trim()}` : s.typeDesc ?? (s.typeCode ? `Typ ${s.typeCode}` : "Unbekannter Typ");
    const variant = [d?.manufacturer && d?.typeName ? `${d.manufacturer} ${d.typeName}` : d?.typeName, s.typeDesc && s.typeDesc !== info?.name ? s.typeDesc : undefined]
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i);
    const facts: [string, string, boolean?][] = [];
    if (this.typeCode()) facts.push(["ICAO-Typcode", e(this.typeCode()!), true]);
    if (info) facts.push(["Hersteller", e(info.mfr)]);
    if (this.registration()) facts.push(["Kennzeichen", e(this.registration()!), true]);
    facts.push(["ICAO-Adresse", e(t.hex.toUpperCase()), true]);
    if (country) facts.push(["Registriert in", `${country.flag} ${e(country.name)}`]);
    else if (s.originCountry) facts.push(["Registriert in", e(s.originCountry)]);
    const owner = d?.owner ?? s.operator;
    if (owner) facts.push(["Halter / Betreiber", e(owner)]);
    if (s.year) facts.push(["Baujahr", e(s.year), true]);
    if (info) {
      facts.push(["Triebwerke", `${info.engines ? `${info.engines} × ` : ""}${ENGINE_KIND_LABEL[info.engineKind]}${info.specs?.eng ? `<br><span class="muted">${e(info.specs.eng)}</span>` : ""}`]);
      facts.push(["Wirbelschleppe", `${info.wake} (${WAKE_LABEL[info.wake]})`]);
    }
    if (s.category && CATEGORY_LABEL[s.category]) facts.push(["ADS-B-Kategorie", `${e(s.category)}: ${CATEGORY_LABEL[s.category]}`]);
    const sp = info?.specs;
    const specs: [string, string][] = [];
    if (sp?.len) specs.push(["Länge", `${sp.len.toLocaleString("de-AT")} m`]);
    if (sp?.span) specs.push(["Spannweite", `${sp.span.toLocaleString("de-AT")} m`]);
    if (sp?.seats) specs.push(["Sitzplätze", e(sp.seats)]);
    if (sp?.rangeKm) specs.push(["Reichweite", `${fmtInt(sp.rangeKm)} km`]);
    if (sp?.mtowT) specs.push(["Max. Startmasse", `${sp.mtowT.toLocaleString("de-AT")} t`]);
    if (sp?.cruiseMach) specs.push(["Reisegeschwindigkeit", fmtMach(sp.cruiseMach)]);
    if (sp?.ff) specs.push(["Erstflug", String(sp.ff)]);
    el.innerHTML = `
      <h3>Flugzeug</h3>
      <p class="type-name">${e(typeName)}</p>
      ${variant.length ? `<p class="type-variant">${variant.map((v) => e(v!)).join("<br>")}</p>` : ""}
      <canvas class="type-drawing" data-k="plan" role="img" aria-label="Draufsicht ${e(typeName)}"></canvas>
      <dl class="facts">${facts.map(([k, v, data]) => `<dt>${k}</dt><dd${data ? ' class="data"' : ""}>${v}</dd>`).join("")}</dl>
      ${specs.length ? `<h3 style="margin-top:16px">Typdaten</h3><dl class="facts">${specs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl><p class="spec-note">Typische Herstellerangaben, gerundet. Einzelne Flugzeuge weichen je nach Version und Kabine ab.</p>` : ""}
      ${d ? `<p class="spec-note">Flugzeugdaten: ${e(d.source)}</p>` : ""}`;
    const plan = this.q<HTMLCanvasElement>("plan");
    if (plan) requestAnimationFrame(() => drawTypePlan(plan, info, shape, engines, "#c9d6e6"));
  }

  private renderActions() {
    const el = this.q("actions");
    if (!el) return;
    el.innerHTML = `
      <button class="btn" type="button" data-action="orbit" aria-pressed="${this.follow === "orbit"}">${ICON.orbit}Folgen</button>
      <button class="btn" type="button" data-action="chase" aria-pressed="${this.follow === "chase"}">${ICON.chase}Verfolgerkamera</button>
      <button class="btn" type="button" data-action="share">${ICON.share}Link teilen</button>`;
  }

  private renderLinks() {
    const el = this.q("links");
    const t = this.track;
    if (!el || !t) return;
    if (!this.live) {
      el.innerHTML = "";
      return;
    }
    const reg = this.registration();
    const links = [
      `<a href="https://globe.adsb.lol/?icao=${encodeURIComponent(t.hex)}" target="_blank" rel="noopener">Verlauf auf globe.adsb.lol</a>`,
      reg ? `<a href="https://www.planespotters.net/search?q=${encodeURIComponent(reg)}" target="_blank" rel="noopener">Flugzeug auf planespotters.net</a>` : "",
    ];
    el.innerHTML = links.join("");
  }

  private renderPhoto() {
    const fig = this.q("photo");
    const t = this.track;
    if (!fig || !t) return;
    const p = this.photo;
    if (p) {
      fig.innerHTML = `<img alt="Foto von ${e(this.registration() ?? t.hex)}" referrerpolicy="no-referrer"><figcaption>Foto: ${e(p.photographer ?? "unbekannt")}, <a href="${e(p.link)}" target="_blank" rel="noopener">planespotters.net</a></figcaption>`;
      const img = fig.querySelector("img")!;
      const hex = t.hex;
      img.addEventListener("load", () => img.classList.add("loaded"));
      img.addEventListener("error", () => {
        // A late error from a previous aircraft's photo must not clear this one.
        if (this.track?.hex !== hex || this.photo !== p) return;
        this.photo = undefined;
        this.renderPhoto();
      });
      img.src = p.large ?? p.thumb;
      return;
    }
    // Without a photo the header shows the type's plan view instead.
    const info = this.typeInfo();
    const { shape, engines } = shapeOf(t);
    fig.innerHTML = `<canvas class="photo-drawing" aria-hidden="true"></canvas><figcaption>${this.live ? "Kein Foto gefunden" : "Simulierter Flug, kein Foto"}</figcaption>`;
    const c = fig.querySelector("canvas")!;
    requestAnimationFrame(() => drawTypePlan(c, info, shape, engines, altitudeCss(displayAltFt(t.state), t.state.onGround)));
  }
}
