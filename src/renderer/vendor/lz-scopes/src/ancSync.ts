// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Ancillary sync (#235): offset of captions, time code and signalling (SCTE 104) against picture
// and sound. Uses the flash and beep onsets of the A/V offset meter (src/audio/dsp/avsync.ts) on
// the same clock: the helper stamps every frame's ancillary packets with the stream time of the
// frame (FPTS, 1/48000 s), the same clock as picture and sound (bridge protocol 2).
//
// Needs a sync test signal that marks one moment in every essence: a flash in the picture, a beep
// in the sound, and – on the same frame – a caption that appears (pop-on EOC / 708 DSW), the
// time code at frame 00 of a second, and an SCTE 104 message. Each ancillary event is paired with
// the nearest flash and beep within ±0.5 s. Sign as BT.1359 for sound: offset = t(flash) − t(event),
// + = the ancillary data come early. Own method (no standard prescribes one; the VB440 shows
// ANC timing only for 2110-40 against the video RTP time). Resolution: one frame for the
// ancillary side (the packets ride in the frame), the flash/beep accuracy of the A/V meter.

export type AncKind = 'caption' | 'timecode' | 'signal';
export const ANC_KINDS: AncKind[] = ['caption', 'timecode', 'signal'];

export interface AncOffset { medianMs: number; minMs: number; maxMs: number; n: number }
export interface AncSyncRow { kind: AncKind; events: number; video: AncOffset | null; audio: AncOffset | null }

const HIST = 64;
const WINDOW = 0.5;

function offsets(events: readonly number[], marks: readonly number[]): AncOffset | null {
  const d: number[] = [];
  for (const e of events.slice(-10)) {
    let best: number | null = null;
    for (const m of marks) if (Math.abs(m - e) < WINDOW && (best === null || Math.abs(m - e) < Math.abs(best - e))) best = m;
    if (best !== null) d.push((best - e) * 1000);
  }
  if (!d.length) return null;
  d.sort((a, b) => a - b);
  return { medianMs: d[d.length >> 1], minMs: d[0], maxMs: d[d.length - 1], n: d.length };
}

export class AncSync {
  private events: Record<AncKind, number[]> = { caption: [], timecode: [], signal: [] };

  /** An ancillary event at stream time `pts` (s). Events closer than 0.3 s to the last one of the kind count once. */
  add(kind: AncKind, pts: number) {
    if (!Number.isFinite(pts)) return;
    const l = this.events[kind], last = l[l.length - 1];
    if (last !== undefined && pts > last && pts - last < 0.3) return;
    if (last !== undefined && pts < last - 1) l.length = 0; // the stream time restarted
    l.push(pts);
    if (l.length > HIST) l.splice(0, l.length - HIST);
  }
  count(kind: AncKind) { return this.events[kind].length; }
  reset() { for (const k of ANC_KINDS) this.events[k] = []; }

  /** Offsets of every kind with events against the flash (video) and beep (audio) onsets. */
  result(marks: { flashes: readonly number[]; beeps: readonly number[] } | null): AncSyncRow[] {
    return ANC_KINDS.filter((k) => this.events[k].length).map((kind) => ({
      kind, events: this.events[kind].length,
      video: marks ? offsets(this.events[kind], marks.flashes) : null,
      audio: marks ? offsets(this.events[kind], marks.beeps) : null,
    }));
  }
}
