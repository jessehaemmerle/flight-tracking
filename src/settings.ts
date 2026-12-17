import type { UnitSystem } from "./util/format";

export type MapStyle = "dark" | "satellite" | "light";
export type ModelMode = "off" | "near" | "all";

export interface Settings {
  mapStyle: MapStyle;
  lighting: boolean;
  exaggeration: number;
  models: ModelMode;
  trails: boolean;
  dropLines: boolean;
  labels: boolean;
  units: UnitSystem;
  source: string;
  showGround: boolean;
  hiddenBands: number[];
}

const DEFAULTS: Settings = {
  mapStyle: "dark",
  lighting: true,
  exaggeration: 3,
  models: "near",
  trails: true,
  dropLines: true,
  labels: true,
  units: "aviation",
  source: "auto",
  showGround: true,
  hiddenBands: [],
};

const KEY = "ft:settings:v1";
type Listener = (s: Settings, changed: (keyof Settings)[]) => void;

class SettingsStore {
  value: Settings;
  private listeners: Listener[] = [];

  constructor() {
    let stored: Partial<Settings> = {};
    try {
      stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {
      /* defaults */
    }
    this.value = { ...DEFAULTS, ...stored };
  }

  set(patch: Partial<Settings>) {
    const changed = (Object.keys(patch) as (keyof Settings)[]).filter(
      (k) => JSON.stringify(patch[k]) !== JSON.stringify(this.value[k]),
    );
    if (!changed.length) return;
    this.value = { ...this.value, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* private mode */
    }
    for (const l of this.listeners) l(this.value, changed);
  }

  subscribe(fn: Listener) {
    this.listeners.push(fn);
  }
}

export const settings = new SettingsStore();
