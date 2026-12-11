import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoSpaceLayerDepths,
  computeAutoOverscan,
  computePanoramaSphereRadius,
  computeProjectiveScaleCompensation,
  computeStageViewportLayout,
  computeWorldZ,
  createDefaultLayer,
  detectPanoramaRatio,
  sortLayersFrontToBack,
} from './frostMath';
import { clampAccentForTheme, computeSafeGlassAlpha, contrastRatio, hexToRgb } from '../theme/ambient';

test('projective scale compensation aligns near and far layers to Front rectangle', () => {
  const zNear = computeWorldZ(1.0, 0.5); // +1.0
  const zFar = computeWorldZ(0.0, 0.5); // -1.0
  const sNear = computeProjectiveScaleCompensation(zNear, 12.0);
  const sFar = computeProjectiveScaleCompensation(zFar, 12.0);
  assert.ok(sNear < 1.0);
  assert.ok(sFar > 1.0);
  assert.equal(computeProjectiveScaleCompensation(0, 12.0), 1);
});

test('auto-overscan grows with distance from focal plane and parallax intensity', () => {
  const atFocus = computeAutoOverscan(0.75, 0.75, 1.1);
  const farAway = computeAutoOverscan(0.0, 0.75, 1.8);
  assert.ok(farAway > atFocus);
  assert.ok(farAway <= 1.35);
});

test('panorama sphere radius strictly decreases from background (0) to foreground (1)', () => {
  const rBg = computePanoramaSphereRadius(0.0, 0.5);
  const rFg = computePanoramaSphereRadius(1.0, 0.5);
  assert.equal(rBg, 50);
  assert.ok(rFg < rBg && rFg >= 12);
});

test('sortLayersFrontToBack pins background role last regardless of depth', () => {
  const l1 = createDefaultLayer({ id: '1', name: 'FG', role: 'foreground', depth: 0.9, sourceDataUrl: '' });
  const l2 = createDefaultLayer({ id: '2', name: 'Mid', role: 'midground', depth: 0.4, sourceDataUrl: '' });
  const bg = createDefaultLayer({ id: '3', name: 'BG', role: 'background', depth: 0.5, sourceDataUrl: '' });
  const sorted = sortLayersFrontToBack([bg, l2, l1]);
  assert.deepEqual(sorted.map((l) => l.id), ['1', '2', '3']);
});

test('autoSpaceLayerDepths evenly distributes foreground layers and keeps background at 0', () => {
  const l1 = createDefaultLayer({ id: '1', name: 'FG', role: 'foreground', depth: 0.9, sourceDataUrl: '' });
  const l2 = createDefaultLayer({ id: '2', name: 'Mid', role: 'midground', depth: 0.85, sourceDataUrl: '' });
  const bg = createDefaultLayer({ id: '3', name: 'BG', role: 'background', depth: 0.1, sourceDataUrl: '' });
  const spaced = autoSpaceLayerDepths([l1, l2, bg]);
  assert.equal(spaced.find((l) => l.id === '1')?.depth, 1.0);
  assert.equal(spaced.find((l) => l.id === '3')?.depth, 0);
});

test('detectPanoramaRatio detects 2:1 equirectangular aspect within tolerance', () => {
  assert.equal(detectPanoramaRatio(1600, 800), true);
  assert.equal(detectPanoramaRatio(1200, 800), false);
});

test('legibility guard raises glass opacity when backdrop luminance threatens 4.5:1 contrast', () => {
  const darkAlpha = computeSafeGlassAlpha({ r: 20, g: 20, b: 30 }, 'dark');
  const brightOnDarkAlpha = computeSafeGlassAlpha({ r: 245, g: 245, b: 245 }, 'dark');
  assert.ok(brightOnDarkAlpha >= darkAlpha);
  assert.ok(brightOnDarkAlpha <= 0.22);

  const darkOnLightAlpha = computeSafeGlassAlpha({ r: 10, g: 10, b: 14 }, 'light');
  assert.ok(darkOnLightAlpha >= 0.5 && darkOnLightAlpha <= 0.75);
});

test('adaptive accent guard guarantees >= 4.5:1 contrast on dark & light glass', () => {
  const { accent } = clampAccentForTheme(['#241C42', '#D86C4A'], 'dark');
  const ratio = contrastRatio(hexToRgb(accent), { r: 26, g: 27, b: 34 });
  assert.ok(ratio >= 4.5);
});

test('computeStageViewportLayout centers right of desktop slab and pulls back on narrow mobile', () => {
  const desktop = computeStageViewportLayout(1440, 900, 8.1, 5.4, 36, {
    presentMode: false,
    slabCollapsed: false,
  });
  assert.ok(desktop.centerPxX > 720);
  assert.ok(desktop.viewOffsetX < 0);
  assert.ok(desktop.explodedDistance > desktop.frontDistance);

  const mobile = computeStageViewportLayout(390, 844, 8.1, 5.4, 36, {
    presentMode: false,
    slabCollapsed: false,
  });
  assert.equal(mobile.centerPxX, 195);
  assert.ok(mobile.frontDistance > desktop.frontDistance * 2);
  assert.ok(mobile.explodedDistance > mobile.frontDistance);
});

