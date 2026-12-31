// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Production-local subject IDs. This module has no browser, detector or camera-control dependency.
// Detector track IDs are only valid for a contiguous stream of observations on one source.
export type Tint = readonly [number, number, number];
export interface Observation { track: number; tint?: Tint; ambiguous?: boolean }
export interface Preference { id: number; trackingWanted: boolean }
export type TrackingState = 'tracking' | 'off' | 'lost' | 'reacquiring' | 'uncertain';
interface Sighting { track: number; continuity: number; visible: boolean; lastSeen: number; tint?: Tint }
interface Person extends Preference {
  sources: Map<string, Sighting>;
  tint?: Tint;
}
interface Candidate extends Observation {
  suggestion?: number; uncertain?: boolean;
  // A stale click must not survive the reuse of a detector slot.
  continuity: number;
}
const distance = (a: Tint, b: Tint) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const MAX_PEOPLE = 128;

export class ProductionPeople {
  readonly people = new Map<number, Person>();
  private frames = new Map<string, Map<number, Candidate>>();
  private next = 1;
  private continuity = 0;
  private undoAssignment?: () => void;

  reset(saved: Preference[] = []) {
    this.people.clear();
    this.frames.clear();
    this.next = 1;
    this.undoAssignment = undefined;
    for (const { id, trackingWanted } of saved) {
      this.people.set(id, { id, trackingWanted, sources: new Map() });
      this.next = Math.max(this.next, id + 1);
    }
  }

  // No source IDs, colour hints, detection data, names or images leave the session.
  preferences(): Preference[] {
    return Array.from(this.people.values(), ({ id, trackingWanted }) => ({ id, trackingWanted }));
  }

  observe(source: string, observations: Observation[], now: number) {
    const frame = new Map<number, Candidate>();
    for (const o of observations) {
      const old = this.candidate(source, o.track);
      const same = old && !old.ambiguous && !o.ambiguous
        && (!old.tint || !o.tint || distance(old.tint, o.tint) <= 0.25);
      frame.set(o.track, { ...o, continuity: same ? old.continuity : ++this.continuity });
    }
    this.frames.set(source, frame);
    for (const person of this.people.values()) {
      const previous = person.sources.get(source);
      if (!previous?.visible) continue;
      const current = frame.get(previous.track);
      // Once lost, even the same short-lived detector ID must be confirmed again.
      if (!current || current.continuity !== previous.continuity || current.ambiguous || (previous.tint && current.tint && distance(previous.tint, current.tint) > 0.25)) {
        previous.visible = false;
      } else {
        previous.lastSeen = now;
        previous.tint ??= current.tint;
      }
    }
    const proposed = new Map<number, Candidate[]>();
    for (const candidate of frame.values()) {
      if (this.bound(source, candidate.track) || !candidate.tint || candidate.ambiguous) continue;
      const tint = candidate.tint;
      const possible = Array.from(this.people.values()).filter(p => !p.sources.get(source)?.visible && p.tint && distance(p.tint, tint) < 0.10);
      // Colour is a weak cue. Never turn a suggestion into an assignment automatically.
      for (const p of possible) {
        const matches = proposed.get(p.id) ?? [];
        matches.push(candidate);
        proposed.set(p.id, matches);
      }
      if (possible.length > 1) candidate.uncertain = true;
    }
    for (const [id, matches] of proposed) {
      if (matches.length === 1 && !matches[0].uncertain) matches[0].suggestion = id;
      else for (const c of matches) c.uncertain = true;
    }
  }

  detach(source: string) {
    if (!this.frames.delete(source)) return;
    for (const p of this.people.values()) p.sources.delete(source);
    this.undoAssignment = undefined;
  }

  hasObservations(source: string) { return !!this.frames.get(source)?.size; }
  candidate(source: string, track: number) { return this.frames.get(source)?.get(track); }
  bound(source: string, track: number) {
    for (const p of this.people.values()) {
      const seen = p.sources.get(source);
      if (seen?.visible && seen.track === track) return p;
    }
    return undefined;
  }

  state(id: number, source: string): TrackingState {
    const person = this.people.get(id);
    if (!person) return 'lost';
    if (person.sources.get(source)?.visible) return person.trackingWanted ? 'tracking' : 'off';
    for (const c of this.frames.get(source)?.values() ?? []) {
      if (this.bound(source, c.track)) continue;
      if (c.suggestion === id) return 'reacquiring';
      if ((c.uncertain || c.ambiguous) && (!c.tint || !person.tint || distance(person.tint, c.tint) < 0.10)) return 'uncertain';
    }
    return 'lost';
  }

  // A click is valid only for a currently visible, unoccluded box. A stale dialog
  // cannot evict a new occupant of the slot, nor assign two IDs to one person.
  confirm(source: string, track: number, now: number, id?: number, continuity?: number) {
    const candidate = this.candidate(source, track);
    if (!candidate || candidate.ambiguous || this.bound(source, track)
        || (continuity !== undefined && continuity !== candidate.continuity)) return;
    if (id === undefined && (this.people.size >= MAX_PEOPLE || !Number.isSafeInteger(this.next))) return;
    const person: Person | undefined = id === undefined ? { id: this.next++, trackingWanted: false, sources: new Map() } : this.people.get(id);
    if (!person || person.sources.get(source)?.visible) return;
    const old = person.sources.get(source), oldTint = person.tint;
    this.people.set(person.id, person);
    person.tint ??= candidate.tint;
    person.sources.set(source, { track, continuity: candidate.continuity, visible: true, lastSeen: now, tint: candidate.tint });
    this.undoAssignment = () => {
      if (id === undefined) this.remove(person.id);
      else {
        person.tint = oldTint;
        if (old) person.sources.set(source, old);
        else person.sources.delete(source);
      }
    };
    return person.id;
  }
  get canUndo() { return !!this.undoAssignment; }
  undo() { this.undoAssignment?.(); this.undoAssignment = undefined; }
  unlink(id: number, source: string) {
    this.people.get(id)?.sources.delete(source);
    this.undoAssignment = undefined;
  }
  remove(id: number) {
    this.people.delete(id);
    for (const frame of this.frames.values()) for (const c of frame.values()) if (c.suggestion === id) delete c.suggestion;
    this.undoAssignment = undefined;
  }
  want(id: number, on: boolean) {
    const p = this.people.get(id);
    if (p) p.trackingWanted = on;
  }
  stop() { for (const p of this.people.values()) p.trackingWanted = false; }
  selected(source: string) {
    const ids = new Set<number>();
    for (const p of this.people.values()) {
      const s = p.sources.get(source);
      if (p.trackingWanted && s?.visible) ids.add(s.track);
    }
    return ids;
  }
}
