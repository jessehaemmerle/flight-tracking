import { settings, type Settings } from "../settings";
import { ALL_PROVIDERS } from "../data/providers/index";

const seg = <K extends keyof Settings>(key: K, options: [Settings[K], string][]) =>
  `<div class="segmented" role="group">${options
    .map(([v, label]) => `<button type="button" data-set="${key}" data-value="${v}" aria-pressed="${settings.value[key] === v}">${label}</button>`)
    .join("")}</div>`;

const toggle = (key: keyof Settings, label: string, hint?: string) => `
  <div class="setting">
    <div class="setting-row"><label for="set-${key}">${label}</label><input class="switch" type="checkbox" id="set-${key}" data-toggle="${key}" ${settings.value[key] ? "checked" : ""}></div>
    ${hint ? `<p class="hint">${hint}</p>` : ""}
  </div>`;

export class SettingsPanel {
  constructor(private el: HTMLElement, private button: HTMLButtonElement) {
    button.addEventListener("click", () => this.toggle());
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !el.hidden) this.toggle(false);
    });
    document.addEventListener("pointerdown", (ev) => {
      if (el.hidden) return;
      const t = ev.target as Node;
      if (!el.contains(t) && !button.contains(t) && !(t as HTMLElement).closest?.("#status")) this.toggle(false);
    });
    el.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-set]");
      if (!b) return;
      settings.set({ [b.dataset.set!]: b.dataset.value } as Partial<Settings>);
      this.render();
    });
    el.addEventListener("change", (ev) => {
      const t = ev.target as HTMLInputElement | HTMLSelectElement;
      if (t.dataset.toggle) settings.set({ [t.dataset.toggle]: (t as HTMLInputElement).checked } as Partial<Settings>);
      if (t.id === "set-source") settings.set({ source: t.value });
    });
    el.addEventListener("input", (ev) => {
      const t = ev.target as HTMLInputElement;
      if (t.id === "set-exaggeration") {
        const v = Number(t.value);
        (el.querySelector("#out-exaggeration") as HTMLOutputElement).value = `${v}×`;
        settings.set({ exaggeration: v });
      }
    });
  }

  toggle(force?: boolean) {
    const open = force ?? this.el.hidden === true;
    if (open) this.render();
    this.el.hidden = !open;
    this.button.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("settings-open", open);
  }

  render() {
    const s = settings.value;
    this.el.innerHTML = `
      <h2>Einstellungen</h2>
      <div class="setting"><span class="label">Kartenstil</span>${seg("mapStyle", [["dark", "Dunkel"], ["light", "Hell"], ["satellite", "Satellit"]])}</div>
      ${toggle("lighting", "Tag und Nacht", "Zeigt die aktuelle Tag-Nacht-Grenze auf dem Globus.")}
      <div class="setting">
        <label class="label" for="set-exaggeration">Höhenüberhöhung</label>
        <div class="range-row"><input type="range" id="set-exaggeration" min="1" max="10" step="0.5" value="${s.exaggeration}"><output id="out-exaggeration">${s.exaggeration}×</output></div>
        <p class="hint">Bei 1× stehen die Flugzeuge in echter Höhe. Höhere Werte machen die Höhenstaffelung aus der Ferne sichtbar.</p>
      </div>
      <div class="setting"><span class="label">3D-Modelle</span>${seg("models", [["off", "Aus"], ["near", "In der Nähe"], ["all", "Alle"]])}<p class="hint">„Alle“ braucht eine schnelle Grafikkarte.</p></div>
      ${toggle("trails", "Flugspuren")}
      ${toggle("dropLines", "Höhenlote zum Boden")}
      ${toggle("labels", "Rufzeichen anzeigen")}
      ${toggle("showGround", "Flugzeuge am Boden anzeigen")}
      <div class="setting"><span class="label">Einheiten</span>${seg("units", [["aviation", "Luftfahrt (ft, kt)"], ["metric", "Metrisch (m, km/h)"]])}</div>
      <div class="setting">
        <label class="label" for="set-source">Datenquelle</label>
        <select id="set-source">
          <option value="auto" ${s.source === "auto" ? "selected" : ""}>Automatisch (beste erreichbare)</option>
          ${ALL_PROVIDERS.map((p) => `<option value="${p.id}" ${s.source === p.id ? "selected" : ""}>${p.name}</option>`).join("")}
        </select>
        <p class="hint">Automatisch wechselt bei Ausfall zur nächsten Quelle und zeigt simulierte Flüge, solange keine erreichbar ist.</p>
      </div>
      <div class="setting">
        <p class="about">Live-Positionen von freiwilligen ADS-B-Empfängernetzen (<a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>, <a href="https://airplanes.live" target="_blank" rel="noopener">airplanes.live</a>, <a href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>, <a href="https://opensky-network.org" target="_blank" rel="noopener">OpenSky</a>). Flugzeug- und Routendaten von <a href="https://www.adsbdb.com" target="_blank" rel="noopener">adsbdb</a> und <a href="https://hexdb.io" target="_blank" rel="noopener">hexdb.io</a>, Fotos von <a href="https://www.planespotters.net" target="_blank" rel="noopener">planespotters.net</a>. Keine Garantie für Vollständigkeit oder Richtigkeit, nicht für die Flugnavigation.</p>
        <p class="about">Tastatur: <kbd>/</kbd> Suche, <kbd>Esc</kbd> Auswahl aufheben, <kbd>F</kbd> Folgen, <kbd>H</kbd> Startansicht, <kbd>N</kbd> Norden, <kbd>V</kbd> 3D/Draufsicht.</p>
      </div>`;
  }
}
