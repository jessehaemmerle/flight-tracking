import type { AircraftState, AreaQuery, FeedSnapshot } from "./model";
import { demo, HttpError, LIVE_PROVIDERS, providerById, type LookupKind, type Provider } from "./providers/index";

export type FeedState = "connecting" | "live" | "demo" | "paused" | "error";

export interface FeedStatus {
  state: FeedState;
  provider: Provider;
  lastUpdate?: number;
  message?: string;
  latencyMs?: number;
}

export interface FeedEvents {
  snapshot: (snap: FeedSnapshot, area: AreaQuery) => void;
  status: (status: FeedStatus) => void;
  providerChanged: (provider: Provider) => void;
}

/**
 * Polls one provider at a time for the aircraft around the camera.
 * In "auto" mode it fails over through the live providers and finally to the
 * demo simulation, while probing the live ones again in the background.
 */
export class Feed {
  private mode: string;
  private provider: Provider;
  private area: AreaQuery = { lat: 48.2, lon: 16.4, radiusNm: 200 };
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inflight: AbortController | undefined;
  private running = false;
  private downUntil = new Map<string, number>();
  private failures = new Map<string, number>();
  private lastProbe = 0;
  private gotFirstLiveData = false;
  private listeners: { [K in keyof FeedEvents]: FeedEvents[K][] } = { snapshot: [], status: [], providerChanged: [] };
  extraHex: string | undefined;
  status: FeedStatus;

  constructor(mode = "auto") {
    this.mode = mode;
    this.provider = mode === "auto" ? LIVE_PROVIDERS[0] : providerById(mode) ?? LIVE_PROVIDERS[0];
    this.status = { state: "connecting", provider: this.provider };
    document.addEventListener("visibilitychange", () => {
      if (!this.running) return;
      if (document.hidden) {
        this.inflight?.abort();
        clearTimeout(this.timer);
        this.setStatus({ ...this.status, state: "paused", message: "Pausiert, solange der Tab im Hintergrund ist" });
      } else this.schedule(0);
    });
  }

  on<K extends keyof FeedEvents>(event: K, fn: FeedEvents[K]) {
    this.listeners[event].push(fn);
  }

  private emit<K extends keyof FeedEvents>(event: K, ...args: Parameters<FeedEvents[K]>) {
    for (const fn of this.listeners[event]) (fn as (...a: Parameters<FeedEvents[K]>) => void)(...args);
  }

  private setStatus(s: FeedStatus) {
    this.status = s;
    this.emit("status", s);
  }

  get currentProvider() {
    return this.provider;
  }

  get currentArea() {
    return this.area;
  }

  get currentMode() {
    return this.mode;
  }

  start() {
    this.running = true;
    this.schedule(0);
  }

  setArea(area: AreaQuery, immediate = true) {
    this.area = { ...area, radiusNm: Math.min(area.radiusNm, this.provider.maxRadiusNm) };
    if (immediate && this.running) {
      this.inflight?.abort();
      this.schedule(150);
    }
  }

  setMode(mode: string) {
    this.mode = mode;
    this.failures.clear();
    this.downUntil.clear();
    this.switchTo(mode === "auto" ? LIVE_PROVIDERS[0] : providerById(mode) ?? LIVE_PROVIDERS[0]);
    this.refreshNow();
  }

  refreshNow() {
    this.inflight?.abort();
    this.schedule(0);
  }

  private switchTo(p: Provider) {
    if (p === this.provider) return;
    this.provider = p;
    this.area = { ...this.area, radiusNm: Math.min(this.area.radiusNm, p.maxRadiusNm) };
    this.emit("providerChanged", p);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    if (!this.running || document.hidden) return;
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private nextLiveProvider(after?: Provider): Provider | undefined {
    const now = Date.now();
    const start = after ? LIVE_PROVIDERS.indexOf(after) + 1 : 0;
    for (let i = start; i < LIVE_PROVIDERS.length; i++) {
      const p = LIVE_PROVIDERS[i];
      if ((this.downUntil.get(p.id) ?? 0) <= now) return p;
    }
    return undefined;
  }

  private async tick() {
    const provider = this.provider;
    const area = this.area;
    const ctrl = new AbortController();
    this.inflight = ctrl;
    if (this.status.state !== "live" && this.status.state !== "demo") {
      this.setStatus({ state: "connecting", provider, message: `Verbinde mit ${provider.name} …` });
    }
    const started = performance.now();
    try {
      const snap = await provider.fetchArea(area, ctrl.signal);
      if (ctrl.signal.aborted || provider !== this.provider) return;
      await this.appendExtra(provider, snap, area, ctrl.signal);
      // The extra lookup swallows aborts; an area or source change wins.
      if (ctrl.signal.aborted || provider !== this.provider) return;
      this.failures.set(provider.id, 0);
      if (provider.live) this.gotFirstLiveData = true;
      this.emit("snapshot", snap, area);
      this.setStatus({
        state: provider.live ? "live" : "demo",
        provider,
        lastUpdate: Date.now(),
        latencyMs: Math.round(performance.now() - started),
        message: provider.live ? undefined : this.mode === "auto" ? "Live-Quellen nicht erreichbar, zeige simulierte Flüge" : "Simulierte Flüge",
      });
      if (!provider.live && this.mode === "auto") this.maybeProbeLive();
      this.schedule(provider.intervalMs);
    } catch (err) {
      if (ctrl.signal.aborted && !(err instanceof DOMException && err.name === "TimeoutError")) return;
      this.handleFailure(provider, err);
    }
  }

  /** Keeps the selected aircraft updated after it leaves the query area. */
  private async appendExtra(provider: Provider, snap: FeedSnapshot, area: AreaQuery, signal: AbortSignal) {
    const hex = this.extraHex;
    if (!hex || !provider.lookup || snap.aircraft.some((a) => a.hex === hex)) return;
    try {
      const extra = await provider.lookup("hex", hex, signal);
      snap.aircraft.push(...extra.aircraft.filter((a) => a.hex === hex));
    } catch {
      /* the area data is still good */
    }
    void area;
  }

  private handleFailure(provider: Provider, err: unknown) {
    const n = (this.failures.get(provider.id) ?? 0) + 1;
    this.failures.set(provider.id, n);
    const rateLimited = err instanceof HttpError && (err.status === 429 || err.status === 403);
    // A TypeError from fetch means CORS, DNS or offline: retrying soon won't help.
    const networkLevel = err instanceof TypeError;
    const reason = rateLimited
      ? "Anfragelimit erreicht"
      : networkLevel
        ? "nicht erreichbar"
        : err instanceof HttpError
          ? `Fehler ${err.status}`
          : err instanceof DOMException && err.name === "TimeoutError"
            ? "Zeitüberschreitung"
            : "Fehler beim Laden";
    if (this.mode !== "auto") {
      const delay = Math.min(60_000, provider.intervalMs * 2 ** Math.min(n, 4));
      this.setStatus({ state: "error", provider, message: `${provider.name}: ${reason}. Neuer Versuch in ${Math.round(delay / 1000)} s` });
      this.schedule(delay);
      return;
    }
    if (rateLimited || networkLevel || n >= 2) {
      this.downUntil.set(provider.id, Date.now() + (rateLimited ? 120_000 * Math.min(n, 5) : 300_000));
      const next = this.nextLiveProvider(provider.live ? provider : undefined);
      if (next && next !== provider) {
        this.switchTo(next);
        this.setStatus({ state: "connecting", provider: next, message: `${provider.name} ${reason}, wechsle zu ${next.name} …` });
        this.schedule(300);
        return;
      }
      if (!next) {
        this.switchTo(demo);
        this.schedule(0);
        return;
      }
    }
    this.setStatus({ ...this.status, message: `${provider.name}: ${reason}, neuer Versuch …` });
    this.schedule(Math.min(30_000, provider.intervalMs * 2 ** n));
  }

  /** In demo fallback, quietly test once a minute whether a live source is back. */
  private maybeProbeLive() {
    const now = Date.now();
    if (now - this.lastProbe < 60_000) return;
    this.lastProbe = now;
    const candidate = this.nextLiveProvider() ?? LIVE_PROVIDERS[0];
    const ctrl = new AbortController();
    candidate
      .fetchArea(this.area, ctrl.signal)
      .then(() => {
        if (this.provider === demo && this.mode === "auto") {
          this.downUntil.delete(candidate.id);
          this.switchTo(candidate);
          this.refreshNow();
        }
      })
      .catch(() => {
        /* still down */
      });
  }

  get hasLiveData() {
    return this.gotFirstLiveData;
  }

  async lookup(kind: LookupKind, value: string): Promise<AircraftState[]> {
    const ctrl = new AbortController();
    const providers = this.provider.live ? [this.provider, ...LIVE_PROVIDERS.filter((p) => p !== this.provider)] : [demo];
    for (const p of providers) {
      if (!p.lookup) continue;
      try {
        const snap = await p.lookup(kind, value, ctrl.signal);
        return snap.aircraft;
      } catch {
        /* try the next provider */
      }
    }
    return [];
  }
}
