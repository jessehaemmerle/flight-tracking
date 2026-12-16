import type { Track } from "../data/tracker";
import { typeInfo } from "../data/aircraftTypes";
import { airlineFromCallsign } from "../data/airlines";
import { REGIONS } from "../data/airports";
import { displayAltFt } from "../data/model";
import { aircraftIcon } from "../globe/silhouettes";
import { shapeOf } from "../globe/aircraftLayer";
import { escapeHtml as e, flightLevel, fmtAltitude, type UnitSystem } from "../util/format";
import type { LookupKind } from "../data/providers/index";

type Result =
  | { kind: "aircraft"; track: Track; score: number }
  | { kind: "region"; name: string; lat: number; lon: number }
  | { kind: "global"; lookup: LookupKind; value: string };

export interface SearchCallbacks {
  tracks(): Iterable<Track>;
  selectAircraft(hex: string): void;
  flyTo(lat: number, lon: number): void;
  globalLookup(kind: LookupKind, value: string): Promise<void>;
  units(): UnitSystem;
}

function norm(s: string | undefined) {
  return (s ?? "").toUpperCase().replace(/[\s-]/g, "");
}

/** Guess which global lookup a query means: ICAO address, registration or callsign. */
export function classifyQuery(q: string): LookupKind | undefined {
  const v = q.trim().toUpperCase();
  if (/^[0-9A-F]{6}$/.test(v) && /\d/.test(v)) return "hex";
  if (/^[A-Z0-9]{1,2}-[A-Z0-9]{2,5}$/.test(v) || /^N\d{1,5}[A-Z]{0,2}$/.test(v)) return "reg";
  if (/^[A-Z]{3}\d[A-Z0-9]{0,4}$/.test(v)) return "callsign";
  if (/^[A-Z0-9]{3,8}$/.test(v)) return "callsign";
  return undefined;
}

export class Search {
  private input: HTMLInputElement;
  private list: HTMLUListElement;
  private box: HTMLElement;
  private results: Result[] = [];
  private active = -1;
  private cb: SearchCallbacks;

  constructor(input: HTMLInputElement, list: HTMLUListElement, cb: SearchCallbacks) {
    this.input = input;
    this.list = list;
    this.box = input.closest(".search") as HTMLElement;
    this.cb = cb;
    input.addEventListener("input", () => this.refresh());
    input.addEventListener("focus", () => this.refresh());
    input.addEventListener("keydown", (ev) => this.onKey(ev));
    input.addEventListener("blur", () => setTimeout(() => this.hide(), 150));
    list.addEventListener("mousedown", (ev) => {
      const li = (ev.target as HTMLElement).closest<HTMLLIElement>("li[data-i]");
      if (!li) return;
      ev.preventDefault();
      void this.choose(Number(li.dataset.i));
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "/" && document.activeElement !== input && !(ev.target instanceof HTMLInputElement)) {
        ev.preventDefault();
        input.focus();
      }
    });
  }

  private hide() {
    this.list.hidden = true;
    this.box.setAttribute("aria-expanded", "false");
    this.active = -1;
  }

  refresh() {
    const q = this.input.value.trim();
    const nq = norm(q);
    const out: Result[] = [];
    if (nq.length === 0) {
      for (const r of REGIONS) out.push({ kind: "region", ...r });
    } else {
      const scored: { kind: "aircraft"; track: Track; score: number }[] = [];
      for (const t of this.cb.tracks()) {
        const s = t.state;
        const info = typeInfo(s.typeCode);
        const airline = airlineFromCallsign(s.callsign)?.name;
        const fields: [string, number][] = [
          [norm(s.callsign), 100],
          [norm(s.registration), 90],
          [norm(t.hex), 80],
          [norm(s.typeCode), 60],
          [norm(info?.name), 40],
          [norm(airline), 35],
        ];
        let score = 0;
        for (const [f, w] of fields) {
          if (!f) continue;
          if (f === nq) score = Math.max(score, w + 50);
          else if (f.startsWith(nq)) score = Math.max(score, w + 20);
          else if (nq.length >= 3 && f.includes(nq)) score = Math.max(score, w);
        }
        if (score) scored.push({ kind: "aircraft", track: t, score });
      }
      scored.sort((a, b) => b.score - a.score || (a.track.state.callsign ?? "").localeCompare(b.track.state.callsign ?? ""));
      out.push(...scored.slice(0, 8));
      for (const r of REGIONS) if (norm(r.name).startsWith(nq)) out.push({ kind: "region", ...r });
      const kind = classifyQuery(q);
      if (kind && !scored.some((r) => r.score >= 140)) out.push({ kind: "global", lookup: kind, value: q.trim().toUpperCase() });
    }
    this.results = out;
    this.active = out.length && nq ? 0 : -1;
    this.render(nq.length === 0);
  }

  private render(empty: boolean) {
    if (!this.results.length) {
      this.list.innerHTML = `<li class="r-heading">Keine Treffer im aktuellen Ausschnitt</li>`;
      this.list.hidden = false;
      return;
    }
    const units = this.cb.units();
    const parts: string[] = [];
    let lastKind = "";
    this.results.forEach((r, i) => {
      if (r.kind !== lastKind) {
        lastKind = r.kind;
        const heading = r.kind === "aircraft" ? "Flugzeuge im Ausschnitt" : r.kind === "region" ? (empty ? "Springe zu" : "Orte") : "Weltweit";
        parts.push(`<li class="r-heading" role="presentation">${heading}</li>`);
      }
      const sel = i === this.active ? ' aria-selected="true"' : "";
      if (r.kind === "aircraft") {
        const s = r.track.state;
        const info = typeInfo(s.typeCode);
        const alt = displayAltFt(s);
        const level = s.onGround ? "Boden" : flightLevel(alt) ?? fmtAltitude(alt, units);
        const sub = [info?.name ?? s.typeCode, s.registration, airlineFromCallsign(s.callsign)?.name].filter(Boolean).join(", ");
        parts.push(`<li role="option" data-i="${i}"${sel}><span class="r-icon" data-shape="${i}"></span><span class="r-main"><span class="r-title">${e(s.callsign ?? s.registration ?? r.track.hex.toUpperCase())}</span><span class="r-sub">${e(sub || "Unbekannter Typ")}</span></span><span class="r-meta">${e(level)}</span></li>`);
      } else if (r.kind === "region") {
        parts.push(`<li role="option" data-i="${i}"${sel}><span class="r-icon">Ort</span><span class="r-main"><span class="r-title">${e(r.name)}</span><span class="r-sub">Flüge in der Umgebung anzeigen</span></span><span></span></li>`);
      } else {
        const what = r.lookup === "hex" ? "ICAO-Adresse" : r.lookup === "reg" ? "Kennzeichen" : "Rufzeichen";
        parts.push(`<li role="option" data-i="${i}"${sel}><span class="r-icon">Welt</span><span class="r-main"><span class="r-title">${e(r.value)}</span><span class="r-sub">Weltweit als ${what} suchen</span></span><span></span></li>`);
      }
    });
    this.list.innerHTML = parts.join("");
    // Small silhouettes next to aircraft results.
    this.list.querySelectorAll<HTMLElement>(".r-icon[data-shape]").forEach((el) => {
      const r = this.results[Number(el.dataset.shape)];
      if (r?.kind !== "aircraft") return;
      const { shape, engines } = shapeOf(r.track);
      const src = aircraftIcon(shape, engines);
      const c = document.createElement("canvas");
      c.width = c.height = 52;
      c.getContext("2d")!.drawImage(src, 0, 0, 52, 52);
      el.append(c);
    });
    this.list.hidden = false;
    this.box.setAttribute("aria-expanded", "true");
  }

  private onKey(ev: KeyboardEvent) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (!this.results.length) return;
      const d = ev.key === "ArrowDown" ? 1 : -1;
      this.active = (this.active + d + this.results.length) % this.results.length;
      this.render(!this.input.value.trim());
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (this.active >= 0) void this.choose(this.active);
    } else if (ev.key === "Escape") {
      this.input.value = "";
      this.hide();
      this.input.blur();
    }
  }

  private async choose(i: number) {
    const r = this.results[i];
    if (!r) return;
    this.hide();
    this.input.blur();
    if (r.kind === "aircraft") this.cb.selectAircraft(r.track.hex);
    else if (r.kind === "region") this.cb.flyTo(r.lat, r.lon);
    else await this.cb.globalLookup(r.lookup, r.value);
    this.input.value = "";
  }
}
