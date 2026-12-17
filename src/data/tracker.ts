import type { AircraftState, AreaQuery, FeedSnapshot } from "./model";
import { displayAltFt, isEmergencySquawk, verticalRateFpm } from "./model";
import { angleDiff, destinationPoint, distanceM, KT_TO_MS, NM_TO_M } from "../util/geo";

export interface HistoryPoint {
  t: number;
  lat: number;
  lon: number;
  altFt: number; // display altitude (pressure altitude)
  renderAltFt: number; // altitude used for 3D placement (GNSS when known)
  gsKt?: number;
  vrFpm?: number;
  onGround: boolean;
}

export interface Predicted {
  lat: number;
  lon: number;
  renderAltFt: number;
  altFt: number;
  heading: number; // degrees true
  pitch: number; // degrees, nose up positive
  roll: number; // degrees, right wing down positive
}

const MAX_EXTRAPOLATION_S = 45;
const MAX_ALT_EXTRAPOLATION_S = 20;
const CORRECTION_MS = 1600;
const MAX_HISTORY = 160;
const MAX_HISTORY_SELECTED = 3000;
const STALE_MS = 60_000;
const G = 9.81;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Track {
  readonly hex: string;
  state: AircraftState;
  history: HistoryPoint[] = [];
  firstSeen: number;
  /** GNSS minus pressure altitude, remembered so gaps in alt_geom don't make the model jump. */
  private geomDelta = 0;
  private corr = { lat: 0, lon: 0, alt: 0, hdg: 0, t0: 0 };
  keepLongHistory = false;

  constructor(state: AircraftState, now: number) {
    this.hex = state.hex;
    this.state = state;
    this.firstSeen = now;
    this.updateGeomDelta(state);
    this.pushHistory(state);
  }

  get lastPositionAge() {
    return Date.now() - this.state.posTime;
  }

  private updateGeomDelta(s: AircraftState) {
    if (s.altGeomFt !== undefined && s.altBaroFt !== undefined) {
      const d = s.altGeomFt - s.altBaroFt;
      if (Math.abs(d) < 3000) this.geomDelta = d;
    }
  }

  renderAltOf(s: AircraftState): number {
    if (s.onGround) return 0;
    if (s.altGeomFt !== undefined) return s.altGeomFt;
    if (s.altBaroFt !== undefined) return s.altBaroFt + this.geomDelta;
    return 0;
  }

  private pushHistory(s: AircraftState) {
    const last = this.history[this.history.length - 1];
    if (last && s.posTime <= last.t) return;
    const altFt = displayAltFt(s) ?? 0;
    const p: HistoryPoint = {
      t: s.posTime,
      lat: s.lat,
      lon: s.lon,
      altFt,
      renderAltFt: this.renderAltOf(s),
      gsKt: s.gsKt,
      vrFpm: verticalRateFpm(s),
      onGround: s.onGround,
    };
    // Thin out points while flying straight and level to keep memory flat.
    if (last && this.history.length > 2) {
      const prev = this.history[this.history.length - 2];
      const straight = Math.abs(angleDiff(bearingOf(prev, last), bearingOf(last, p))) < 2;
      const level = Math.abs(p.altFt - last.altFt) < 50 && Math.abs(last.altFt - prev.altFt) < 50;
      if (straight && level && p.t - prev.t < 60_000) this.history.pop();
    }
    this.history.push(p);
    const cap = this.keepLongHistory ? MAX_HISTORY_SELECTED : MAX_HISTORY;
    if (this.history.length > cap) this.history.splice(0, this.history.length - cap);
  }

  update(next: AircraftState, now: number) {
    // An older fix (another receiver, out-of-order poll) must not pull the
    // aircraft back; only its non-positional fields are worth keeping.
    if (next.posTime + 250 < this.state.posTime) {
      this.state = {
        ...this.state,
        callsign: next.callsign ?? this.state.callsign,
        squawk: next.squawk ?? this.state.squawk,
        emergency: next.emergency ?? this.state.emergency,
      };
      return;
    }
    const before = this.predict(now);
    // Database fields are not repeated by every provider on every poll.
    const merged: AircraftState = {
      ...next,
      registration: next.registration ?? this.state.registration,
      typeCode: next.typeCode ?? this.state.typeCode,
      typeDesc: next.typeDesc ?? this.state.typeDesc,
      operator: next.operator ?? this.state.operator,
      year: next.year ?? this.state.year,
      callsign: next.callsign ?? this.state.callsign,
      category: next.category ?? this.state.category,
    };
    this.state = merged;
    this.updateGeomDelta(merged);
    this.pushHistory(merged);
    const after = this.predictRaw(now);
    const jumpM = distanceM(before, after);
    if (jumpM < 4000 && Math.abs(before.renderAltFt - after.renderAltFt) < 2500) {
      this.corr = {
        lat: before.lat - after.lat,
        lon: angleDiff(after.lon, before.lon),
        alt: before.renderAltFt - after.renderAltFt,
        hdg: angleDiff(after.heading, before.heading),
        t0: now,
      };
    } else {
      this.corr = { lat: 0, lon: 0, alt: 0, hdg: 0, t0: 0 };
    }
  }

  /** Dead-reckoned position from the last fix, following turns and climbs. */
  predictRaw(now: number): Predicted {
    const s = this.state;
    const dt = clamp((now - s.posTime) / 1000, 0, MAX_EXTRAPOLATION_S);
    const gsMs = (s.gsKt ?? 0) * KT_TO_MS;
    const rate = clamp(s.trackRate ?? 0, -4, 4);
    let heading = s.track ?? s.trueHeading ?? 0;
    let pos = { lat: s.lat, lon: s.lon };
    if (gsMs > 0.5 && s.track !== undefined) {
      if (Math.abs(rate) > 0.05) {
        const steps = Math.max(1, Math.ceil(dt / 2));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          pos = destinationPoint(pos, heading + (rate * h) / 2, gsMs * h);
          heading += rate * h;
        }
      } else {
        pos = destinationPoint(pos, heading, gsMs * dt);
      }
    }
    const vr = verticalRateFpm(s) ?? 0;
    const dtAlt = Math.min(dt, MAX_ALT_EXTRAPOLATION_S);
    const baseRender = this.renderAltOf(s);
    const baseDisp = displayAltFt(s) ?? 0;
    let dAlt = s.onGround ? 0 : (vr / 60) * dtAlt;
    // Don't extrapolate through the altitude selected on the autopilot.
    if (s.navAltFt !== undefined && vr !== 0 && !s.onGround) {
      const toTarget = s.navAltFt - baseDisp;
      if (Math.sign(toTarget) === Math.sign(vr)) dAlt = Math.sign(dAlt) * Math.min(Math.abs(dAlt), Math.abs(toTarget));
    }
    const pitch = gsMs > 20 ? clamp((Math.atan2((vr * 0.3048) / 60, gsMs) * 180) / Math.PI, -12, 18) : 0;
    const roll =
      s.roll ?? (Math.abs(rate) > 0.05 && gsMs > 20 ? clamp((Math.atan((gsMs * ((rate * Math.PI) / 180)) / G) * 180) / Math.PI, -35, 35) : 0);
    return {
      lat: pos.lat,
      lon: pos.lon,
      renderAltFt: Math.max(0, baseRender + dAlt),
      altFt: Math.max(0, baseDisp + dAlt),
      heading: ((heading % 360) + 360) % 360,
      pitch: s.onGround ? 0 : pitch,
      roll: s.onGround ? 0 : roll,
    };
  }

  /** Display position: dead reckoning plus a fading correction that hides jumps. */
  predict(now: number): Predicted {
    const p = this.predictRaw(now);
    if (!this.corr.t0) return p;
    const k = 1 - (now - this.corr.t0) / CORRECTION_MS;
    if (k <= 0) {
      this.corr.t0 = 0;
      return p;
    }
    const e = k * k * (3 - 2 * k); // smoothstep
    return {
      ...p,
      lat: p.lat + this.corr.lat * e,
      lon: p.lon + this.corr.lon * e,
      renderAltFt: Math.max(0, p.renderAltFt + this.corr.alt * e),
      heading: (((p.heading + this.corr.hdg * e) % 360) + 360) % 360,
    };
  }
}

function bearingOf(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin(((b.lon - a.lon) * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180);
  const x =
    Math.cos((a.lat * Math.PI) / 180) * Math.sin((b.lat * Math.PI) / 180) -
    Math.sin((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.cos(((b.lon - a.lon) * Math.PI) / 180);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export interface EmergencyEvent {
  hex: string;
  squawk?: string;
  emergency?: string;
  callsign?: string;
}

export interface IngestResult {
  added: string[];
  removed: string[];
  emergencies: EmergencyEvent[];
}

export class Tracker {
  readonly tracks = new Map<string, Track>();
  private alerted = new Map<string, string>();
  pinned = new Set<string>();

  ingest(snap: FeedSnapshot, area: AreaQuery | undefined, now = Date.now()): IngestResult {
    const added: string[] = [];
    const emergencies: EmergencyEvent[] = [];
    const seen = new Set<string>();
    for (const s of snap.aircraft) {
      seen.add(s.hex);
      const t = this.tracks.get(s.hex);
      if (t) t.update(s, now);
      else {
        this.tracks.set(s.hex, new Track(s, now));
        added.push(s.hex);
      }
      const em = s.emergency && s.emergency !== "none" ? s.emergency : undefined;
      if (isEmergencySquawk(s.squawk) || em) {
        const key = `${s.squawk}|${em}`;
        if (this.alerted.get(s.hex) !== key) {
          this.alerted.set(s.hex, key);
          emergencies.push({ hex: s.hex, squawk: s.squawk, emergency: em, callsign: s.callsign });
        }
      } else this.alerted.delete(s.hex);
    }
    const removed = this.prune(now, area, seen);
    return { added, removed, emergencies };
  }

  /** Drops stale aircraft and, after an area change, those outside the new area. */
  prune(now: number, area?: AreaQuery, seen?: Set<string>): string[] {
    const removed: string[] = [];
    const radiusM = area ? area.radiusNm * NM_TO_M * 1.05 : Infinity;
    for (const [hex, t] of this.tracks) {
      if (this.pinned.has(hex)) {
        if (now - t.state.posTime > STALE_MS * 3) {
          this.tracks.delete(hex);
          removed.push(hex);
        }
        continue;
      }
      const stale = now - t.state.posTime > STALE_MS;
      const outside = area && seen && !seen.has(hex) && distanceM(area, t.state) > radiusM;
      if (stale || outside) {
        this.tracks.delete(hex);
        removed.push(hex);
      }
    }
    return removed;
  }

  clear() {
    const removed = [...this.tracks.keys()];
    this.tracks.clear();
    this.alerted.clear();
    return removed;
  }
}
