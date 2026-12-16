// Line-up idents shared by the tone generator of the UI (src/audio/dsp/signals.ts) and the
// ST 2110-30 test signal generator of the bridge (server/st2110/generator.mjs), so both send the
// same signal. Definitions (docs/research/audio.md c.7):
//   GLITS: 1 kHz, 4 s cycle, L off for 250 ms; 250 ms later R off twice for 250 ms with a 250 ms
//          gap (secondary source: Wikipedia).
//   BLITS (EBU Tech 3304 §4.1, opened as PDF): L=R 880 Hz, C 1320 Hz, LFE 82.5 Hz, Ls=Rs 660 Hz.
//     Section 1 (0–4.8 s): one 600 ms burst per channel at −18 dBFS, 200 ms apart, order L, R, C,
//     LFE, Ls, Rs, then 200 ms silence. Section 2 (4.8–10.2 s): 1 kHz at −18 dBFS, R on for 5.1 s;
//     L on 1 s, off 300 ms, three times on/off 300 ms, then 2 s on; 300 ms silence. Section 3
//     (10.2–13.4 s): 2 kHz at −24 dBFS in phase on all channels for 3 s, 200 ms silence.

const TAU = 2 * Math.PI;

/** GLITS gate of channel 0 (L) / 1 (R) at time tc (s); 1 = tone on. */
export function glitsGate(ch, t) {
  const cyc = ((t % 4) + 4) % 4;
  if (ch === 0) return cyc < 0.25 ? 0 : 1;
  if (ch === 1) return (cyc >= 0.5 && cyc < 0.75) || (cyc >= 1 && cyc < 1.25) ? 0 : 1;
  return 0;
}

/** BLITS (Tech 3304 §4.1): frequency per channel in 5.1 order L, R, C, LFE, Ls, Rs. */
export const BLITS_FREQS = [880, 880, 1320, 82.5, 660, 660];
export const BLITS_CYCLE = 13.4;
/** BLITS section 2: L is on in these intervals (s after 4.8 s); R on for 5.1 s. */
export const BLITS_LEFT_ON = [[0, 1], [1.3, 1.6], [1.9, 2.2], [2.5, 2.8], [3.1, 5.1]];

/** BLITS value of channel ch (5.1 order) at time t, relative to the −18 dBFS reference (1 = reference). */
export function blitsValue(ch, t) {
  const tc = ((t % BLITS_CYCLE) + BLITS_CYCLE) % BLITS_CYCLE;
  if (tc < 4.8) {
    const k = Math.floor(tc / 0.8), u = tc - k * 0.8;
    return k === ch && k < 6 && u < 0.6 ? Math.sin(TAU * BLITS_FREQS[ch] * tc) : 0;
  }
  if (tc < 10.2) {
    const u = tc - 4.8;
    if (u >= 5.1 || ch > 1) return 0;
    const on = ch === 1 || BLITS_LEFT_ON.some(([a, b]) => u >= a && u < b);
    return on ? Math.sin(TAU * 1000 * tc) : 0;
  }
  const u = tc - 10.2;
  return u < 3 ? 0.5011872336272722 * Math.sin(TAU * 2000 * tc) : 0; // −24 dBFS = −6 dB re −18
}
