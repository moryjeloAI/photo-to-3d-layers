import type { BlendMode } from '../types/frost';

export type RgbTuple = [number, number, number];
export type HslTuple = [number, number, number]; // h: 0..360, s: 0..100, l: 0..100

export interface SectionRecolorOptions {
  box2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] in 0..1000
  hueDelta: number; // -180..180 degrees
  saturationDelta: number; // -100..100
  lightnessDelta: number; // -60..60
  targetRgb?: RgbTuple | null; // seed color of detected part for affinity matching
  tintHex?: string | null; // optional direct tint swatch override
  tintStrength?: number; // 0..1
  tolerance?: number; // 10..100 (100 = full box without color filtering)
  featherPx?: number;
}

export function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function hexToRgb(hex: string): RgbTuple | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): HslTuple {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return [h, s * 100, l * 100];
}

export function hslToRgb(h: number, s: number, l: number): RgbTuple {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s / 100));
  const ln = Math.max(0, Math.min(1, l / 100));

  if (sn === 0) {
    const v = clampByte(ln * 255);
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    clampByte(hue2rgb(p, q, hn + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, hn) * 255),
    clampByte(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function blendSrgbChannels(
  src: RgbTuple,
  dst: RgbTuple,
  mode: BlendMode
): RgbTuple {
  if (mode === 'normal') return src;
  const out: RgbTuple = [src[0], src[1], src[2]];
  for (let i = 0; i < 3; i++) {
    const s = src[i] / 255;
    const d = dst[i] / 255;
    let res = s;
    if (mode === 'multiply') {
      res = s * d;
    } else if (mode === 'screen') {
      res = 1 - (1 - s) * (1 - d);
    } else if (mode === 'overlay') {
      res = d < 0.5 ? 2 * s * d : 1 - 2 * (1 - s) * (1 - d);
    }
    out[i] = clampByte(res * 255);
  }
  return out;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function computeSectionPixelWeight(params: {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  a: number;
  width: number;
  height: number;
  box2d: [number, number, number, number];
  targetRgb?: RgbTuple | null;
  tolerance?: number;
  featherPx?: number;
  maskAlpha?: number;
}): number {
  if (params.a <= 2) return 0;

  const [ymin, xmin, ymax, xmax] = params.box2d;
  const x0 = (xmin / 1000) * params.width;
  const y0 = (ymin / 1000) * params.height;
  const x1 = (xmax / 1000) * params.width;
  const y1 = (ymax / 1000) * params.height;
  const f = Math.max(1, params.featherPx ?? Math.min(params.width, params.height) * 0.015);

  const wx =
    smoothstep(x0 - f, x0 + f * 0.35, params.x) *
    (1 - smoothstep(x1 - f * 0.35, x1 + f, params.x));
  const wy =
    smoothstep(y0 - f, y0 + f * 0.35, params.y) *
    (1 - smoothstep(y1 - f * 0.35, y1 + f, params.y));
  const boxWeight = wx * wy;
  if (boxWeight <= 0.002) return 0;

  if (typeof params.maskAlpha === 'number') {
    return boxWeight * Math.max(0, Math.min(1, params.maskAlpha));
  }

  const tol = params.tolerance ?? 65;
  if (!params.targetRgb || tol >= 98) {
    return boxWeight;
  }

  const dr = params.r - params.targetRgb[0];
  const dg = params.g - params.targetRgb[1];
  const db = params.b - params.targetRgb[2];
  const dist = Math.sqrt(dr * dr + dg * dg + db * db); // 0..441.67
  const maxDist = (tol / 100) * 320 + 24;
  const softEdge = Math.max(20, maxDist * 0.35);
  const colorWeight = 1 - smoothstep(maxDist - softEdge, maxDist + softEdge, dist);
  return boxWeight * colorWeight;
}

export function recolorImageBuffer(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  opts: SectionRecolorOptions,
  maskData?: Uint8ClampedArray
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(source);
  const tintRgb = opts.tintHex ? hexToRgb(opts.tintHex) : null;
  const tintHsl = tintRgb ? rgbToHsl(tintRgb[0], tintRgb[1], tintRgb[2]) : null;
  const tintStrength = Math.max(0, Math.min(1, opts.tintStrength ?? (tintHsl ? 1 : 0)));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const a = source[p + 3];
      if (a <= 2) continue;

      const r = source[p];
      const g = source[p + 1];
      const b = source[p + 2];

      const w = computeSectionPixelWeight({
        x,
        y,
        r,
        g,
        b,
        a,
        width,
        height,
        box2d: opts.box2d,
        targetRgb: opts.targetRgb,
        tolerance: opts.tolerance,
        featherPx: opts.featherPx,
        maskAlpha: maskData ? maskData[p] / 255 : undefined,
      });

      if (w <= 0.002) continue;

      const [h, s, l] = rgbToHsl(r, g, b);
      let nextH = h + opts.hueDelta;
      let nextS = Math.max(0, Math.min(100, s + opts.saturationDelta));
      let nextL = Math.max(0, Math.min(100, l + opts.lightnessDelta));

      if (tintHsl && tintStrength > 0.001) {
        nextH = tintHsl[0] + opts.hueDelta;
        const targetSat = Math.max(12, tintHsl[1]);
        nextS = Math.max(
          0,
          Math.min(100, s * (1 - tintStrength) + targetSat * tintStrength + opts.saturationDelta)
        );
        nextL = Math.max(
          0,
          Math.min(100, l * 0.72 + tintHsl[2] * 0.28 + opts.lightnessDelta)
        );
      }

      const [nr, ng, nb] = hslToRgb(nextH, nextS, nextL);
      out[p] = clampByte(r * (1 - w) + nr * w);
      out[p + 1] = clampByte(g * (1 - w) + ng * w);
      out[p + 2] = clampByte(b * (1 - w) + nb * w);
    }
  }

  return out;
}

export function createPartMaskBuffer(
  width: number,
  height: number,
  box2d: [number, number, number, number],
  layerAlphaData?: Uint8ClampedArray,
  featherPx = 10
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const [ymin, xmin, ymax, xmax] = box2d;
  const x0 = (xmin / 1000) * width;
  const y0 = (ymin / 1000) * height;
  const x1 = (xmax / 1000) * width;
  const y1 = (ymax / 1000) * height;

  for (let y = 0; y < height; y++) {
    const wy =
      smoothstep(y0 - featherPx, y0 + featherPx * 0.25, y) *
      (1 - smoothstep(y1 - featherPx * 0.25, y1 + featherPx, y));
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const wx =
        smoothstep(x0 - featherPx, x0 + featherPx * 0.25, x) *
        (1 - smoothstep(x1 - featherPx * 0.25, x1 + featherPx, x));
      const alphaFactor = layerAlphaData ? (layerAlphaData[p + 3] > 12 ? 1 : 0) : 1;
      const val = clampByte(wx * wy * alphaFactor * 255);
      out[p] = val;
      out[p + 1] = val;
      out[p + 2] = val;
      out[p + 3] = 255;
    }
  }
  return out;
}
