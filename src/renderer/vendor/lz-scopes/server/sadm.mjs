// Serial ADM (S-ADM, ITU-R BS.2125) in received metadata (#234): carried in AES3 via ST 337
// (SMPTE ST 2116, over 2110-31) or as 2110-41 Fast Metadata (SMPTE ST 2127). Plain JS, shared by
// the bridge (server/st2110stream.mjs) and the browser (src/audio/dsp/s337.ts).
//
// The SMPTE texts of ST 2116 / ST 2127 were not at hand: the framing around the S-ADM document
// (header fields, data type or Fast Metadata item type) is not interpreted. Instead the payload
// is searched for what BS.2125 carries – an XML document starting with `<?xml` or `<frame`, or
// that document gzip-compressed (RFC 1952 magic 1F 8B). That is a heuristic: a payload in another
// form is not recognised, and nothing is reported then (docs/research/ton-sendeniveau.md).
// What is read from the XML (BS.2125 frame, BS.2076 ADM elements): frame format (type, start,
// duration), audioProgramme (ID, name, language), the number of audioContent / audioObject
// elements with their names, and the audioChannelFormat elements counted by typeDefinition
// (DirectSpeakers, Matrix, Objects, HOA, Binaural), plus the transport tracks.

const MAX = 1 << 20;

/** Where an S-ADM document starts in `bytes`: { kind: 'xml' | 'gzip', offset } or null. */
export function sniffSadm(bytes) {
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i + 1 < n; i++) {
    if (bytes[i] === 0x1f && bytes[i + 1] === 0x8b && bytes[i + 2] === 8) return { kind: 'gzip', offset: i };
    if (bytes[i] === 0x3c) {
      const s = ascii(bytes, i, 8);
      if (s.startsWith('<?xml') || s.startsWith('<frame')) return { kind: 'xml', offset: i };
    }
  }
  return null;
}

function ascii(bytes, from, len) {
  let s = '';
  for (let i = from; i < Math.min(bytes.length, from + len); i++) s += String.fromCharCode(bytes[i]);
  return s;
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};
const tags = (xml, name) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>`, 'g')) ?? [];

/**
 * Summary of an S-ADM document (BS.2125 frame). Returns null if it is not one (no `<frame` and
 * no ADM element).
 */
export function parseSadmXml(text) {
  if (typeof text !== 'string' || text.length > MAX) return null;
  const frame = tags(text, 'frame')[0] ?? null;
  const fmt = tags(text, 'frameFormat')[0] ?? null;
  const progs = tags(text, 'audioProgramme').map((t) => ({ id: attr(t, 'audioProgrammeID'), name: attr(t, 'audioProgrammeName'), language: attr(t, 'audioProgrammeLanguage') }));
  const contents = tags(text, 'audioContent').map((t) => attr(t, 'audioContentName')).filter((x) => x !== null);
  const objects = tags(text, 'audioObject').map((t) => attr(t, 'audioObjectName')).filter((x) => x !== null);
  const channels = {};
  for (const t of tags(text, 'audioChannelFormat')) {
    const k = attr(t, 'typeDefinition') ?? 'unknown';
    channels[k] = (channels[k] ?? 0) + 1;
  }
  const tracks = tags(text, 'audioTrack').length || tags(text, 'audioTrackUID').length;
  if (!frame && !progs.length && !objects.length && !Object.keys(channels).length) return null;
  return {
    version: frame ? attr(frame, 'version') : null,
    frameType: fmt ? attr(fmt, 'type') : null,
    start: fmt ? attr(fmt, 'start') : null,
    duration: fmt ? attr(fmt, 'duration') : null,
    programmes: progs.slice(0, 16),
    contents: contents.slice(0, 32),
    objects: objects.slice(0, 64),
    channels,
    tracks,
  };
}

/** One line for the UI: "S-ADM full · Main (de) · 3 objects · DirectSpeakers 6, Objects 3". */
export function sadmLine(s) {
  if (!s) return '';
  const p = s.programmes.map((x) => `${x.name ?? x.id ?? '?'}${x.language ? ` (${x.language})` : ''}`).join(', ');
  const ch = Object.entries(s.channels).map(([k, v]) => `${k} ${v}`).join(', ');
  return ['S-ADM', s.frameType, p, s.objects.length ? `${s.objects.length} obj` : '', ch].filter(Boolean).join(' · ');
}

const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

/**
 * Summary from raw payload bytes; `gunzip(bytes) → Uint8Array` decompresses (zlib in the bridge,
 * DecompressionStream in the browser, possibly async). Null if nothing S-ADM-like is found.
 */
export async function decodeSadm(bytes, gunzip) {
  const at = sniffSadm(bytes);
  if (!at || !decoder) return null;
  let body = bytes.subarray(at.offset);
  if (at.kind === 'gzip') {
    try { body = await gunzip(body); } catch { return null; }
  }
  let text = decoder.decode(body);
  const end = text.lastIndexOf('>');
  if (end < 0) return null;
  text = text.slice(0, end + 1);
  return parseSadmXml(text);
}

/**
 * Collects Fast Metadata items (2110-41) or burst payloads until an S-ADM document is complete:
 * XML up to `</frame>`, gzip when it decompresses. `push(bytes)` → summary or null (sync, with a
 * synchronous `gunzip`).
 */
export class SadmAssembler {
  constructor(gunzipSync) { this.gunzip = gunzipSync; this.buf = null; this.kind = null; }
  push(bytes) {
    if (!this.buf) {
      const at = sniffSadm(bytes);
      if (!at) return null;
      this.kind = at.kind; this.buf = Uint8Array.from(bytes.subarray(at.offset));
    } else {
      const next = new Uint8Array(this.buf.length + bytes.length);
      next.set(this.buf); next.set(bytes, this.buf.length); this.buf = next;
    }
    if (this.buf.length > MAX) { this.buf = null; return null; }
    let text = null;
    if (this.kind === 'gzip') {
      try { text = decoder.decode(this.gunzip(this.buf)); } catch { return null; }
    } else {
      const s = decoder.decode(this.buf);
      const end = s.indexOf('</frame>');
      if (end < 0) { if (s.length > 4096 && !s.includes('<frame')) this.buf = null; return null; }
      text = s.slice(0, end + 8);
    }
    this.buf = null;
    return parseSadmXml(text);
  }
}
