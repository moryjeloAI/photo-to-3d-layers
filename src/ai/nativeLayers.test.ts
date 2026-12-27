import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alphaCoverage,
  classifyNativeLayers,
  matchLayersToSpecs,
  type LayerSample,
} from './nativeLayers';

const W = 20;
const H = 10;
type Rgba = [number, number, number, number];

function sample(fill: Rgba, rect?: { x: number; y: number; w: number; h: number; c: Rgba }): LayerSample {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside = rect && x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
      data.set(inside ? rect.c : fill, (y * W + x) * 4);
    }
  }
  return { data, w: W, h: H };
}

const SKY: Rgba = [40, 80, 160, 255];
const VAN: Rgba = [240, 120, 60, 255];
const CLEAR: Rgba = [0, 0, 0, 0];
const rect = { x: 4, y: 2, w: 6, h: 4, c: VAN };
const original = sample(SKY, rect);
const plate = sample(SKY);
const cutout = sample(CLEAR, rect);

test('alphaCoverage reports a normalized box', () => {
  assert.deepEqual(alphaCoverage(cutout).box, [200, 200, 600, 500]);
  assert.equal(alphaCoverage(sample(CLEAR)).box, null);
});

test('the background is found wherever it sits in the response', () => {
  assert.deepEqual(classifyNativeLayers([cutout, plate], original), {
    backgroundIndex: 1,
    foregroundIndices: [0],
    needsCleanPlate: false,
  });
});

test('a returned copy of the full scene is not used as the background', () => {
  const res = classifyNativeLayers([original, cutout, plate], original);
  assert.equal(res?.backgroundIndex, 2);
  assert.deepEqual(res?.foregroundIndices, [1]);
});

test('a full scene without a plate asks for a clean plate', () => {
  assert.equal(classifyNativeLayers([original, cutout], original)?.needsCleanPlate, true);
});

test('responses without a usable stack are rejected, and empty layers dropped', () => {
  assert.equal(classifyNativeLayers([plate, original], original), null);
  assert.equal(classifyNativeLayers([cutout, cutout], original), null);
  assert.deepEqual(
    classifyNativeLayers([plate, sample(CLEAR), cutout], original)?.foregroundIndices,
    [2]
  );
});

test('cut-outs are paired with names by position, not response order', () => {
  const left: [number, number, number, number] = [200, 0, 800, 300];
  const right: [number, number, number, number] = [200, 700, 800, 1000];
  assert.deepEqual(matchLayersToSpecs([left, right], [left, right]), [0, 1]);
  assert.deepEqual(matchLayersToSpecs([right, left], [left, right]), [1, 0]);
});

test('without boxes the requested back-to-front order is used', () => {
  assert.deepEqual(matchLayersToSpecs([null, null, null], [undefined, undefined]), [1, 0, -1]);
});
