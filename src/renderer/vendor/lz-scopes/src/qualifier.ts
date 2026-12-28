// @ts-nocheck -- vendort aus larszu/lz-scopes, dort geprueft (scripts/lz-scopes-vendor.mjs)
export function hsl(r: number, g: number, b: number) {
  r = Math.min(1, Math.max(0, r)); g = Math.min(1, Math.max(0, g)); b = Math.min(1, Math.max(0, b));
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  const s = d <= 1e-6 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d > 1e-6) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}
type Pair = [number, number];
export interface Qualifier {
  hue: Pair; saturation: Pair; luma: Pair;
  shape: 'rect' | 'ellipse' | 'free';
  points: Pair[];
}

export function accepts(q: Qualifier, x: number, y: number, r: number, g: number, b: number, luma: number) {
  const { h, s } = hsl(r, g, b);
  const [lo, hi] = q.hue;
  if ((lo <= hi ? h < lo || h > hi : h < lo && h > hi) || s < q.saturation[0] || s > q.saturation[1] ||
      luma < q.luma[0] || luma > q.luma[1]) return false;
  const pts = q.points;
  if (pts.length < 2) return true;
  if (q.shape === 'free') {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [a, b] = pts[i], [c, d] = pts[j];
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
    }
    return inside;
  }
  const [[a, b0], [c, d]] = pts;
  const u = (2 * x - a - c) / (c - a), v = (2 * y - b0 - d) / (d - b0);
  return q.shape === 'rect' ? Math.max(Math.abs(u), Math.abs(v)) <= 1 : u * u + v * v <= 1;
}

// Same signal ranges and even-odd polygon test as accepts(). Shared by picture and all traces.
export const QUALIFIER_GLSL = `
uniform int uShape, uPoints;
uniform vec2 uMask[48], uHue, uSat, uYRange;
bool qualified(vec2 xy, vec3 rgb, float Y) {
  if (uShape == 0) return true;
  vec3 c = clamp(rgb, 0.0, 1.0);
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  float s = d <= 1e-6 ? 0.0 : d / (1.0 - abs(mx + mn - 1.0));
  float h = (d <= 1e-6 ? 0.0 : mx == c.r ? mod((c.g - c.b) / d + 6.0, 6.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0) / 6.0;
  if ((uHue.x <= uHue.y ? h < uHue.x || h > uHue.y : h < uHue.x && h > uHue.y)
    || s < uSat.x || s > uSat.y || Y < uYRange.x || Y > uYRange.y) return false;
  if (uPoints < 2) return true;
  if (uShape == 3) {
    bool inside = false;
    vec2 a = uMask[uPoints - 1];
    for (int i = 0; i < 48; i++) {
      if (i >= uPoints) break;
      vec2 b = uMask[i];
      if ((a.y > xy.y) != (b.y > xy.y) && xy.x < (b.x-a.x)*(xy.y-a.y)/(b.y-a.y)+a.x) inside = !inside;
      a = b;
    }
    return inside;
  }
  vec2 p = abs((2.0 * xy - uMask[0] - uMask[1]) / (uMask[1] - uMask[0]));
  return uShape == 1 ? max(p.x, p.y) <= 1.0 : dot(p, p) <= 1.0;
}`;
