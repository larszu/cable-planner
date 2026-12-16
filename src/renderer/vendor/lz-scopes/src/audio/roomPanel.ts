// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
// Room meter (#234): level per loudspeaker of an immersive layout, drawn as a top view with the
// layers of ITU-R BS.2051-3 (middle M, upper U, top T, bottom B) as rings.
//
// Loudspeaker positions (BS.2051-3, Table 1 labels; opened as PDF for #183): 7.1.4 = System J
// (4+7+0): M±030, M+000, M±090, M±135, U±045, U±135. 22.2 = System H (9+10+3): M+000, M±030,
// M±060, M±090, M±135, M+180, U+000, U±045, U±090, U±135, U+180, T+000, B+000, B±045, LFE1/LFE2.
// 9.1.6 is not a BS.2051 system: 7.1.4 plus a front wide pair (M±060) and an upper side pair
// (U±090) – our own assignment (Einschätzung), as consumer 9.1.6 rooms use it.
// The order of the channels is ffmpeg's (`ffmpeg -layouts`, src/audio/dsp/layouts.ts): in 22.2
// ffmpeg's FL/FR are M±060 and FLC/FRC M±030 (BS.2051 System H in ffmpeg's channel names);
// in 9.1.6 FLC/FRC carry the wide pair.
// Level: RMS over 300 ms per channel, dB re full-scale sine (AES17), −60 … 0 dBFS; ring at −18 dBFS.

import type { AudioAnalysis } from './analysis';
import type { AudioPanelOptions } from './panels';
import { BAD, FONT, GRID, GRID_DIM, LABEL, OK, TEXT, WARN, fmt1, say, type Box } from './draw';
import { msDb } from './dsp/spl';
import { t } from '../i18n';

export type RoomLayout = '7.1.4' | '9.1.6' | '22.2';

/** BS.2051 label per channel, in ffmpeg channel order. */
export const ROOM_LAYOUTS: Record<RoomLayout, string[]> = {
  '7.1.4': ['M+030', 'M-030', 'M+000', 'LFE1', 'M+135', 'M-135', 'M+090', 'M-090', 'U+045', 'U-045', 'U+135', 'U-135'],
  '9.1.6': ['M+030', 'M-030', 'M+000', 'LFE1', 'M+135', 'M-135', 'M+060', 'M-060', 'M+090', 'M-090', 'U+045', 'U-045', 'U+135', 'U-135', 'U+090', 'U-090'],
  '22.2': ['M+060', 'M-060', 'M+000', 'LFE1', 'M+135', 'M-135', 'M+030', 'M-030', 'M+180', 'M+090', 'M-090', 'T+000', 'U+045', 'U+000', 'U-045', 'U+135', 'U+180', 'U-135', 'LFE2', 'U+090', 'U-090', 'B+000', 'B+045', 'B-045'],
};

export interface Speaker { label: string; layer: 'M' | 'U' | 'T' | 'B' | 'LFE'; az: number }

/** Parsed BS.2051 label: layer and azimuth (positive = left). */
export function speaker(label: string): Speaker {
  if (label.startsWith('LFE')) return { label, layer: 'LFE', az: label === 'LFE2' ? -45 : 45 };
  return { label, layer: label[0] as Speaker['layer'], az: Number(label.slice(1)) };
}

/** Layout for a stream: the panel's choice, else from the ffmpeg layout name or the channel count. */
export function roomLayout(channels: number, layout: string, choice: AudioPanelOptions['room'] = 'auto'): RoomLayout | null {
  if (choice && choice !== 'auto') return ROOM_LAYOUTS[choice].length === channels ? choice : null;
  const l = layout.toLowerCase().trim();
  if (l in ROOM_LAYOUTS && ROOM_LAYOUTS[l as RoomLayout].length === channels) return l as RoomLayout;
  return channels === 12 ? '7.1.4' : channels === 16 ? '9.1.6' : channels === 24 ? '22.2' : null;
}

const RING: Record<Speaker['layer'], number> = { M: 1, B: 0.78, U: 0.6, T: 0, LFE: 1.18 };
const colour = (db: number) => (db > -1 ? BAD : db > -9 ? WARN : db > -60 ? OK : '#3a3f46');

export function drawRoom(ctx: CanvasRenderingContext2D, a: AudioAnalysis, b: Box, o: Required<AudioPanelOptions>) {
  const lay = roomLayout(a.channels, a.layout, o.room);
  ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  if (!lay) {
    const msg = t('audio.room.mismatch', { n: a.channels, layout: o.room === 'auto' ? '7.1.4 / 9.1.6 / 22.2' : o.room });
    ctx.fillStyle = '#8a9098'; ctx.font = '12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(msg, b.x + b.w / 2, b.y + b.h / 2, b.w - 20);
    say(ctx, [msg]);
    return;
  }
  const spk = ROOM_LAYOUTS[lay].map(speaker);
  const own = o.labels.split(',').map((x) => x.trim());
  const names = spk.map((s, c) => own[c] || s.label);
  const m = Math.min(32768, Math.round(a.fs * 0.3));
  const lv = spk.map((_, c) => { const x = a.latest(c, m); let s = 0; for (let i = 0; i < m; i++) s += x[i] * x[i]; return msDb(s / m); });
  const R = Math.max(30, Math.min(b.w, b.h - 30) / 2 - 34);
  const cx = b.x + b.w / 2, cy = b.y + (b.h - 16) / 2 + 6;
  const pos = (az: number, r: number) => [cx - Math.sin((az * Math.PI) / 180) * r, cy - Math.cos((az * Math.PI) / 180) * r] as const;
  // layer rings: middle solid, upper and bottom dashed, front marked
  ctx.lineWidth = 1;
  for (const [layer, dash] of [['M', []], ['U', [4, 3]], ['B', [1, 3]]] as const) {
    if (!spk.some((s) => s.layer === layer)) continue;
    ctx.strokeStyle = layer === 'M' ? GRID : GRID_DIM; ctx.setLineDash([...dash]);
    ctx.beginPath(); ctx.arc(cx, cy, R * RING[layer], 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = LABEL; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(t('audio.room.front'), cx, cy - R - 22);
  // listener
  ctx.fillStyle = GRID; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  // speakers: a disc coloured by level, a bar along the radius, the label
  const r0 = Math.max(7, Math.min(13, R / 9));
  spk.forEach((s, c) => {
    const [x, y] = s.layer === 'LFE' ? [cx + (s.az > 0 ? -1 : 1) * R * 0.92, cy + R * 0.92] : pos(s.az, R * RING[s.layer]);
    const db = lv[c], fill = Math.max(0, Math.min(1, (db + 60) / 60));
    ctx.fillStyle = '#15181c';
    if (s.layer === 'LFE') ctx.fillRect(x - r0, y - r0 * 0.7, 2 * r0, 1.4 * r0); else { ctx.beginPath(); ctx.arc(x, y, r0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = colour(db);
    if (s.layer === 'LFE') ctx.fillRect(x - r0, y + r0 * 0.7 - 1.4 * r0 * fill, 2 * r0, 1.4 * r0 * fill);
    else { ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, r0 * fill), 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = s.layer === 'U' || s.layer === 'T' ? '#7fb3ff' : s.layer === 'B' ? '#c79bff' : GRID;
    if (s.layer === 'LFE') ctx.strokeRect(x - r0 + 0.5, y - r0 * 0.7 + 0.5, 2 * r0 - 1, 1.4 * r0 - 1);
    else { ctx.beginPath(); ctx.arc(x, y, r0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = TEXT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(names[c] ?? s.label, x, y + r0 + 2);
    ctx.fillStyle = '#8a9098';
    ctx.fillText(Number.isFinite(db) && db > -60 ? fmt1(db) : '–', x, y + r0 + 13);
  });
  // legend and status
  ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = '#8a9098';
  ctx.fillText(t('audio.room.status', { layout: lay, n: a.channels, khz: a.fs / 1000 }), b.x + 8, b.y + b.h - 3, b.w - 16);
  say(ctx, [`${lay}`, ...spk.map((s, c) => `${names[c] ?? s.label} ${s.label} ${fmt1(lv[c])} dBFS`)]);
}
