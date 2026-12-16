// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
/// <reference lib="webworker" />
// Frame reception off the main thread (#16): the WebSocket of a bridge stream lives here.
// Video frames are handed over latest-first – while the main thread still works on the
// previous one, a newer frame replaces the waiting one instead of queueing up. Sound
// packets always pass. H.264 access units (LZHK/LZHD) are decoded with WebCodecs and
// converted to R′G′B′ with the bridge's matrix (src/yuv.ts), so the main thread sees the
// same LZV1 frames as with raw transport. Latency stamps (server/stamp.mjs) are read here,
// and with sound the mean luma of every frame for the A/V offset (#24), so replaced frames
// still count there.

import { readStamp } from '../server/stamp.mjs';
import { readAvCode } from '../server/avcode.mjs';
import { meanLuma } from './luma';
import { decodedFullRange, yuv420ToRgba } from './yuv';
import { t as tr } from './i18n';
import { DelayBuffer } from './delayBuffer';
import { v210At, v210Bytes, v210Message, v210MeanLuma } from './v210';

export interface FrameMeta {
  /** Date.now() when the frame arrived here (raw) or left the decoder (H.264) */
  arrive: number;
  /** bridge wall clock when the frame left ffmpeg (LZHK/LZHD header value, H.264 only), NaN = unknown */
  bridge: number;
  /** time stamp read from the picture (server/stamp.mjs), Date.now() mod 2^32 at the source */
  stamp: number | null;
  /** H.264 decode time in ms */
  decodeMs?: number;
  /** frames replaced in this worker because the main thread was busy (running total) */
  replaced: number;
  /** [PTS s, mean luma] of every raw frame since the last handover, this one included (only with sound, A/V offset #24) */
  av?: [number, number, (number | null)?][];
}

type In = { type: 'open'; url: string; delayMs?: number; unpackV210?: boolean } | { type: 'ack' } | { type: 'tileAck' } | { type: 'close' } | { type: 'send'; data: string | ArrayBuffer };
export type Out =
  | { type: 'text'; data: string }
  | { type: 'bin'; data: ArrayBuffer; meta?: FrameMeta }
  /** a tile picture (#217, server/tiles.mjs): acknowledged with 'tileAck' like a frame with 'ack' */
  | { type: 'tile'; data: ArrayBuffer }
  | { type: 'error' } | { type: 'close' };

const post = (m: Out, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

let ws: WebSocket | null = null;
let info: { width: number; height: number; depth: number; proto?: number; decodeMatrix?: string; range?: string; transport?: string; format?: string; pack?: string; audio?: unknown } | null = null;
let waiting: { data: ArrayBuffer; meta: FrameMeta } | null = null;
let inflight = false, replaced = 0;
/** debug switch {"v210":"worker"}: unpack v210 here as before #258 step 2, instead of in the shader */
let unpackV210 = false;
/** fixed playout delay (#244): pictures wait here until their slot; null = newest at once */
let delay: DelayBuffer<{ data: ArrayBuffer; meta: Omit<FrameMeta, 'replaced'> }> | null = null;
let delayTimer: ReturnType<typeof setTimeout> | null = null;
function pump() {
  delayTimer = null;
  if (!delay) return;
  const now = Date.now();
  const f = delay.take(now);
  if (f) queue(f.data, f.meta);
  const n = delay.next(now);
  if (n !== Infinity) delayTimer = setTimeout(pump, Math.max(1, n));
}
/** A raw picture with PTS: into the delay buffer when there is one, else straight on. */
function offer(data: ArrayBuffer, meta: Omit<FrameMeta, 'replaced'>, pts: number) {
  if (delay && delay.push({ data, meta }, pts, meta.arrive)) {
    if (delayTimer) clearTimeout(delayTimer);
    pump();
    return;
  }
  queue(data, meta);
}
/**
 * Tile pictures (#217): like the main picture, only the newest one per tile waits here and one is
 * on its way to the main thread at a time. Without this a busy page received every tile frame of
 * the bridge (several MB per picture) and its message queue grew until it stopped answering.
 */
const tileWaiting = new Map<number, ArrayBuffer>();
let tileInflight = false, tileNext = 0;
function flushTile() {
  if (tileInflight || !tileWaiting.size) return;
  // round robin over the tile indices, so one busy tile cannot starve the others
  const keys = [...tileWaiting.keys()].sort((a, b) => a - b);
  const k = keys.find((x) => x >= tileNext) ?? keys[0];
  const data = tileWaiting.get(k)!;
  tileWaiting.delete(k); tileNext = k + 1; tileInflight = true;
  post({ type: 'tile', data }, [data]);
}

/** A/V samples not yet handed over (kept across replaced frames) */
let av: [number, number, (number | null)?][] = [];

function flush() {
  if (inflight || !waiting) return;
  const w = waiting;
  waiting = null; inflight = true;
  if (av.length) { w.meta.av = av; av = []; }
  post({ type: 'bin', data: w.data, meta: w.meta }, [w.data]);
}
function queue(data: ArrayBuffer, meta: Omit<FrameMeta, 'replaced'>) {
  if (waiting) replaced++;
  waiting = { data, meta: { ...meta, replaced } };
  flush();
}

// ---- H.264
let decoder: VideoDecoder | null = null, codec = '', needKey = true;
const timing = new Map<number, { bridge: number; t0: number }>();

function setupDecoder() {
  decoder?.close();
  decoder = new VideoDecoder({
    output: (frame) => { try { onDecoded(frame); } finally { frame.close(); } },
    error: (e) => { post({ type: 'text', data: JSON.stringify({ type: 'stats', message: `H.264-Dekoder: ${e.message}` }) }); needKey = true; decoder = null; },
  });
  decoder.configure({ codec, optimizeForLatency: true });
  needKey = true;
}

async function onDecodedAsync(frame: VideoFrame, t: { bridge: number; t0: number } | undefined) {
  const w = frame.codedWidth, h = frame.codedHeight, vw = info?.width || frame.displayWidth, vh = info?.height || frame.displayHeight;
  const fmt = frame.format;
  if (fmt !== 'I420' && fmt !== 'NV12') {
    post({ type: 'text', data: JSON.stringify({ type: 'stats', message: tr('render.h264Format', { fmt: fmt ?? tr('render.unknown') }) }) });
    return;
  }
  const buf = new Uint8Array(frame.allocationSize());
  const layout = await frame.copyTo(buf);
  const y = buf.subarray(layout[0].offset), u = buf.subarray(layout[1].offset), v = fmt === 'I420' ? buf.subarray(layout[2].offset) : new Uint8Array(0);
  const rgba = yuv420ToRgba({ y, u, v, strideY: layout[0].stride, strideU: layout[1].stride, strideV: fmt === 'I420' ? layout[2].stride : 0, nv12: fmt === 'NV12' },
    Math.min(w, vw), Math.min(h, vh), info?.decodeMatrix ?? 'bt709', decodedFullRange(frame, info?.range), 16);
  // LZV1 header like the raw transport, so src/sources.ts needs no second path
  const dv = new DataView(rgba.buffer);
  [76, 90, 86, 49].forEach((c, i) => dv.setUint8(i, c));
  dv.setUint32(4, 0, true); dv.setFloat64(8, NaN, true); // no PTS on the H.264 path
  const now = Date.now();
  const stamp = readStamp(rgba.subarray(16), Math.min(w, vw), Math.min(h, vh), 255);
  queue(rgba.buffer as ArrayBuffer, { arrive: now, bridge: t?.bridge ?? NaN, stamp: stamp?.ms ?? null, decodeMs: t ? performance.now() - t.t0 : undefined });
}
function onDecoded(frame: VideoFrame) {
  const t = timing.get(frame.timestamp);
  timing.delete(frame.timestamp);
  // copyTo is async: hold a clone until the copy is done
  const c = frame.clone();
  onDecodedAsync(c, t).catch(() => {}).finally(() => c.close());
}

function decode(buf: ArrayBuffer, key: boolean, n: number, bridge: number) {
  if (!codec || typeof VideoDecoder === 'undefined') return;
  if (!decoder || decoder.state === 'closed') setupDecoder();
  if (needKey && !key) return;
  needKey = false;
  const ts = n * 1000; // µs, only used to pair output with its timing
  timing.set(ts, { bridge, t0: performance.now() });
  if (timing.size > 64) timing.delete(timing.keys().next().value!);
  decoder!.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: ts, data: new Uint8Array(buf, 16) }));
}

// ---- socket
function open(url: string) {
  ws?.close();
  const s = new WebSocket(url);
  s.binaryType = 'arraybuffer';
  ws = s;
  s.onmessage = (ev) => {
    if (typeof ev.data === 'string') {
      const m = JSON.parse(ev.data);
      if (m.type === 'info') {
        info = m;
        if ((m.transport === 'h264' || m.transport === 'hevc') && typeof VideoDecoder === 'undefined') {
          post({ type: 'text', data: JSON.stringify({ type: 'error', message: tr('render.h264NeedsWebCodecs') }) });
          return;
        }
      } else if (m.type === 'video') {
        codec = m.codec; setupDecoder();
        return;
      }
      post({ type: 'text', data: ev.data });
      return;
    }
    let buf = ev.data as ArrayBuffer;
    const now = Date.now();
    // v210 passthrough (#258): the packed words go on as they are (the shader and the CPU readers
    // decode them, src/v210.ts); with the debug switch unpacked here to the Y′CbCr layout
    let packed = false;
    if (info?.pack === 'v210') {
      const head = info.proto === 2 ? 16 : 0;
      const lzv = !head || new DataView(buf).getUint32(0, true) === 0x3156_5a4c; // 'LZV1'
      if (lzv && buf.byteLength === head + v210Bytes(info.width, info.height)) {
        if (unpackV210) buf = v210Message(buf, info.width, info.height, head);
        else packed = true;
      }
    }
    if (info?.proto === 2) {
      const head = new DataView(buf, 0, 16);
      const magic = String.fromCharCode(head.getUint8(0), head.getUint8(1), head.getUint8(2), head.getUint8(3));
      if (magic === 'LZA1') { post({ type: 'bin', data: buf }, [buf]); return; }
      // tile pictures (#217, server/tiles.mjs): the newest per tile, one at a time
      if (magic.startsWith('LZT')) { tileWaiting.set(head.getUint8(3), buf); flushTile(); return; }
      const n = head.getUint32(4, true), hv = head.getFloat64(8, true); // H.264: bridge clock (ms), LZV1: PTS (s)
      if (magic === 'LZHK' || magic === 'LZHD') { decode(buf, magic === 'LZHK', n, hv); return; }
      if (magic !== 'LZV1' || !info) return;
      const max = info.depth === 16 ? 65535 : 255;
      const words = packed ? new Uint32Array(buf, 16) : null;
      const px = info.depth === 16 ? new Uint16Array(buf, 16) : new Uint8Array(buf, 16);
      const st = readStamp(words ? v210At(words, info.width) : px, info.width, info.height, max);
      // LZV1 header value = PTS in s (#24), not a bridge clock
      if (info.audio && info.width) {
        // mean luma for the flash, the second counter of the A/V pattern (#236, server/avcode.mjs)
        av.push([hv, words ? v210MeanLuma(words, info.width, info.height) : meanLuma(px, info.width, info.height, max, info.format === 'yuv'),
          readAvCode(words ? v210At(words, info.width) : px, info.width, info.height, words ? 65535 : max)]);
        if (av.length > 250) av.shift();
      }
      // capture time: the PTS, or without one (no sound) the frame number at the nominal rate
      const fps = Number((info as { fps?: number }).fps) || 0;
      offer(buf, { arrive: now, bridge: NaN, stamp: st?.ms ?? null }, Number.isFinite(hv) ? hv : fps > 0 ? n / fps : NaN);
      return;
    }
    if (!info) return;
    const px = packed ? v210At(new Uint32Array(buf), info.width) : info.depth === 16 ? new Uint16Array(buf) : new Uint8Array(buf);
    const st = readStamp(px, info.width, info.height, info.depth === 16 ? 65535 : 255);
    queue(buf, { arrive: now, bridge: NaN, stamp: st?.ms ?? null });
  };
  s.onerror = () => post({ type: 'error' });
  s.onclose = () => { if (ws === s) post({ type: 'close' }); };
}

self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.type === 'open') { unpackV210 = !!m.unpackV210; delay = m.delayMs && m.delayMs > 0 ? new DelayBuffer(m.delayMs) : null; open(m.url); }
  else if (m.type === 'ack') { inflight = false; flush(); }
  else if (m.type === 'tileAck') { tileInflight = false; flushTile(); }
  else if (m.type === 'send') { if (ws?.readyState === WebSocket.OPEN) ws.send(m.data); }
  else if (m.type === 'close') { const s = ws; ws = null; s?.close(); decoder?.close(); decoder = null; self.close(); }
};
