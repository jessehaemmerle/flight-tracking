import type { Track } from "../data/tracker";
import { displayAltFt } from "../data/model";
import { altitudeCss } from "../util/colors";
import { fmtInt, type UnitSystem } from "../util/format";
import { FT_TO_M } from "../util/geo";

// Band 0 is "on the ground", the rest are pressure-altitude bands in feet.
export const BANDS: { from: number; to: number }[] = [
  { from: -1, to: -1 },
  { from: 0, to: 2000 },
  { from: 2000, to: 5000 },
  { from: 5000, to: 10000 },
  { from: 10000, to: 15000 },
  { from: 15000, to: 20000 },
  { from: 20000, to: 25000 },
  { from: 25000, to: 30000 },
  { from: 30000, to: 35000 },
  { from: 35000, to: 40000 },
  { from: 40000, to: Infinity },
];

export function bandOf(t: Track): number {
  if (t.state.onGround) return 0;
  const alt = displayAltFt(t.state) ?? 0;
  for (let i = 1; i < BANDS.length; i++) if (alt < BANDS[i].to) return i;
  return BANDS.length - 1;
}

/**
 * The altitude legend doubles as a histogram of the traffic per band and as
 * a filter: clicking a band hides or shows it.
 */
export class AltitudeTape {
  private el: HTMLElement;
  private hidden = new Set<number>();
  private counts = new Array(BANDS.length).fill(0);
  units: UnitSystem = "aviation";
  exaggeration = 1;
  onToggle: (hidden: number[]) => void = () => {};

  constructor(el: HTMLElement, hidden: number[]) {
    this.el = el;
    this.hidden = new Set(hidden);
    this.render();
    el.addEventListener("click", (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>(".tape-band");
      if (!btn) return;
      const i = Number(btn.dataset.band);
      if (ev.altKey || ev.metaKey) {
        // Solo this band, or restore all when it already is the only one.
        const solo = this.hidden.size === BANDS.length - 1 && !this.hidden.has(i);
        this.hidden = new Set(solo ? [] : BANDS.map((_, k) => k).filter((k) => k !== i));
      } else if (this.hidden.has(i)) this.hidden.delete(i);
      else this.hidden.add(i);
      this.render();
      this.onToggle([...this.hidden]);
    });
  }

  isHidden(band: number) {
    return this.hidden.has(band);
  }

  setHidden(hidden: number[]) {
    this.hidden = new Set(hidden);
    this.render();
  }

  private label(i: number): string {
    const b = BANDS[i];
    if (i === 0) return "Boden";
    const v = (ft: number) => (this.units === "metric" ? fmtInt(Math.round((ft * FT_TO_M) / 100) * 100) : fmtInt(ft));
    if (b.to === Infinity) return `${v(b.from)}+`;
    if (b.from === 0) return `< ${v(b.to)}`;
    return v(b.from);
  }

  update(tracks: Iterable<Track>, selected?: Track) {
    const counts = new Array(BANDS.length).fill(0);
    for (const t of tracks) counts[bandOf(t)]++;
    this.counts = counts;
    const max = Math.max(1, ...counts);
    this.el.querySelectorAll<HTMLElement>(".tape-band").forEach((btn) => {
      const i = Number(btn.dataset.band);
      const bar = btn.querySelector<HTMLElement>(".tape-bar")!;
      bar.style.width = `${Math.max(2, (counts[i] / max) * 100)}%`;
      btn.querySelector<HTMLElement>(".tape-count")!.textContent = String(counts[i]);
      const unit = i === 0 ? "" : this.units === "metric" ? " m" : " ft";
      btn.setAttribute("aria-label", `${this.label(i)}${unit}: ${counts[i]} Flugzeuge${this.hidden.has(i) ? ", ausgeblendet" : ""}`);
    });
    const marker = this.el.querySelector<HTMLElement>(".tape-marker")!;
    if (selected) {
      const i = bandOf(selected);
      const btn = this.el.querySelector<HTMLElement>(`.tape-band[data-band="${i}"]`);
      const scale = this.el.querySelector<HTMLElement>(".tape-scale")!;
      if (btn) {
        const b = BANDS[i];
        const alt = displayAltFt(selected.state) ?? 0;
        const frac = i === 0 ? 0.5 : b.to === Infinity ? 0.5 : (alt - b.from) / (b.to - b.from);
        const bottom = scale.clientHeight - (btn.offsetTop + btn.offsetHeight) + frac * btn.offsetHeight;
        marker.style.bottom = `${bottom - 5}px`;
        marker.hidden = false;
      }
    } else marker.hidden = true;
  }

  render() {
    const rows = BANDS.map((b, i) => {
      const mid = i === 0 ? undefined : b.to === Infinity ? b.from + 3000 : (b.from + b.to) / 2;
      const color = altitudeCss(mid, i === 0);
      return `<button class="tape-band" type="button" data-band="${i}" aria-pressed="${!this.hidden.has(i)}">
        <span class="tape-swatch" style="background:${color}"></span>
        <span class="tape-label">${this.label(i)}</span>
        <span class="tape-bar-wrap"><span class="tape-bar" style="background:${color}"></span></span>
        <span class="tape-count">${this.counts[i]}</span>
      </button>`;
    }).join("");
    this.el.innerHTML = `
      <p class="tape-title"><span>Flughöhe</span><span>${this.units === "metric" ? "m" : "ft"}</span></p>
      <div class="tape-scale">${rows}<span class="tape-marker" hidden></span></div>
      <p class="tape-foot">${this.exaggeration !== 1 ? `Höhen ${String(this.exaggeration).replace(".", ",")}-fach überhöht. ` : ""}Klick blendet aus.</p>`;
  }
}
