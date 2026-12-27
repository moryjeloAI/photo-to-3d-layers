/**
 * Pure helpers that turn the raw images of a native layer split into an ordered
 * stack. The model does not guarantee response order, and it sometimes returns
 * the full scene next to (or instead of) the clean background plate, so layers
 * are identified by their pixels rather than their position.
 */

/** Small RGBA raster of one returned layer, all at the same size. */
export interface LayerSample {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}

/** [ymin, xmin, ymax, xmax] normalized to 0-1000. */
export type Box = [number, number, number, number];

const OPAQUE_SHARE = 0.97;
const MIN_COVERAGE = 0.0005;
/** Mean per-channel difference below which two regions count as the same image. */
const SAME_IMAGE_DIFF = 0.04;

export function alphaCoverage(s: LayerSample): { opaqueShare: number; coverage: number; box: Box | null } {
  let opaque = 0;
  let visible = 0;
  let x0 = s.w;
  let y0 = s.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const a = s.data[(y * s.w + x) * 4 + 3];
      if (a > 245) opaque++;
      if (a > 64) {
        visible++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const total = s.w * s.h;
  return {
    opaqueShare: opaque / total,
    coverage: visible / total,
    box:
      visible > 0
        ? [(y0 / s.h) * 1000, (x0 / s.w) * 1000, ((y1 + 1) / s.h) * 1000, ((x1 + 1) / s.w) * 1000]
        : null,
  };
}

/** Mean difference to the original, only where the foreground layers have pixels. */
export function diffUnderForeground(
  candidate: LayerSample,
  original: LayerSample,
  foreground: LayerSample[]
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < original.w * original.h; i++) {
    const p = i * 4;
    if (!foreground.some((f) => f.data[p + 3] > 128)) continue;
    sum +=
      (Math.abs(candidate.data[p] - original.data[p]) +
        Math.abs(candidate.data[p + 1] - original.data[p + 1]) +
        Math.abs(candidate.data[p + 2] - original.data[p + 2])) /
      (3 * 255);
    count++;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Splits returned images into one background and the foreground cut-outs.
 * Returns null when the response cannot be used as a layer stack.
 * `needsCleanPlate` is true when the background still shows the foreground objects.
 */
export function classifyNativeLayers(
  samples: LayerSample[],
  original: LayerSample
): { backgroundIndex: number; foregroundIndices: number[]; needsCleanPlate: boolean } | null {
  const stats = samples.map(alphaCoverage);
  const opaque = samples.map((_, i) => i).filter((i) => stats[i].opaqueShare >= OPAQUE_SHARE);
  const foregroundIndices = samples
    .map((_, i) => i)
    .filter((i) => !opaque.includes(i) && stats[i].coverage >= MIN_COVERAGE);
  if (opaque.length === 0 || foregroundIndices.length === 0) return null;

  const foreground = foregroundIndices.map((i) => samples[i]);
  const diffs = opaque.map((i) => diffUnderForeground(samples[i], original, foreground));
  const best = diffs.indexOf(Math.max(...diffs));
  return {
    backgroundIndex: opaque[best],
    foregroundIndices,
    needsCleanPlate: diffs[best] < SAME_IMAGE_DIFF,
  };
}

export function boxIou(a: Box, b: Box): number {
  const h = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const w = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (h <= 0 || w <= 0) return 0;
  const inter = h * w;
  const area = (v: Box) => (v[2] - v[0]) * (v[3] - v[1]);
  return inter / (area(a) + area(b) - inter);
}

/**
 * Pairs each cut-out with the analyzed layer it covers best (by bounding box).
 * Returns the spec index per cut-out. Cut-outs without an overlapping box take the
 * remaining specs in the requested back-to-front order; -1 means no spec is left.
 */
export function matchLayersToSpecs(
  layerBoxes: Array<Box | null>,
  specBoxes: Array<Box | null | undefined>
): number[] {
  const result = new Array<number>(layerBoxes.length).fill(-1);
  const freeSpecs = new Set(specBoxes.map((_, i) => i));
  const pairs: Array<{ layer: number; spec: number; iou: number }> = [];
  layerBoxes.forEach((lb, layer) => {
    specBoxes.forEach((sb, spec) => {
      if (!lb || !sb || sb.length !== 4) return;
      const iou = boxIou(lb, sb);
      if (iou >= 0.1) pairs.push({ layer, spec, iou });
    });
  });
  pairs.sort((a, b) => b.iou - a.iou);
  for (const { layer, spec } of pairs) {
    if (result[layer] !== -1 || !freeSpecs.has(spec)) continue;
    result[layer] = spec;
    freeSpecs.delete(spec);
  }
  // Specs are front-to-back, the response was requested back-to-front.
  const leftovers = [...freeSpecs].sort((a, b) => b - a);
  for (let i = 0; i < result.length; i++) {
    if (result[i] === -1 && leftovers.length > 0) result[i] = leftovers.shift()!;
  }
  return result;
}
