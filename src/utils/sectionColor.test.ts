import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  blendSrgbChannels,
  createPartMaskBuffer,
  hexToRgb,
  hslToRgb,
  recolorImageBuffer,
  rgbToHex,
  rgbToHsl,
} from './sectionColor';

describe('sectionColor', () => {
  it('round-trips hex and rgb <-> hsl accurately', () => {
    const rgb = hexToRgb('#E8738E');
    assert.deepEqual(rgb, [232, 115, 142]);
    assert.equal(rgbToHex(232, 115, 142), '#E8738E');

    const [h, s, l] = rgbToHsl(232, 115, 142);
    const back = hslToRgb(h, s, l);
    assert.ok(Math.abs(back[0] - 232) <= 2);
    assert.ok(Math.abs(back[1] - 115) <= 2);
    assert.ok(Math.abs(back[2] - 142) <= 2);
  });

  it('computes Photoshop-compatible blend modes in sRGB', () => {
    assert.deepEqual(blendSrgbChannels([255, 128, 0], [128, 128, 128], 'normal'), [255, 128, 0]);

    const mult = blendSrgbChannels([200, 100, 50], [128, 255, 128], 'multiply');
    assert.ok(mult[0] < 110 && mult[1] === 100 && mult[2] < 30);

    const screen = blendSrgbChannels([100, 100, 100], [100, 100, 100], 'screen');
    assert.ok(screen[0] > 155);

    const overlayDark = blendSrgbChannels([60, 60, 60], [50, 50, 50], 'overlay');
    assert.ok(overlayDark[0] < 30);
    const overlayBright = blendSrgbChannels([200, 200, 200], [220, 220, 220], 'overlay');
    assert.ok(overlayBright[0] > 235);
  });

  it('recolors only pixels inside the selected section box matching target color and leaves alpha & outside untouched', () => {
    const w = 10;
    const h = 10;
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        if (x >= 2 && x <= 7 && y >= 2 && y <= 7) {
          // Top half: pink head [240, 120, 150]; Bottom half: teal sweater [60, 175, 165]
          if (y < 5) {
            buf[p] = 240;
            buf[p + 1] = 120;
            buf[p + 2] = 150;
            buf[p + 3] = 255;
          } else {
            buf[p] = 60;
            buf[p + 1] = 175;
            buf[p + 2] = 165;
            buf[p + 3] = 255;
          }
        } else {
          buf[p] = 0;
          buf[p + 1] = 0;
          buf[p + 2] = 0;
          buf[p + 3] = 0;
        }
      }
    }

    // Recolor top section box (ymin=150, xmin=150, ymax=480, xmax=850) -> blue hue
    const out = recolorImageBuffer(buf, w, h, {
      box2d: [150, 150, 480, 850],
      hueDelta: 0,
      saturationDelta: 0,
      lightnessDelta: 0,
      tintHex: '#3B82F6',
      tintStrength: 1,
      targetRgb: [240, 120, 150],
      tolerance: 55,
      featherPx: 0.5,
    });

    // Pixel in pink head (x=4, y=3) should now be strongly blue-shifted (B > R)
    const headIdx = (3 * w + 4) * 4;
    assert.ok(out[headIdx + 2] > out[headIdx], `Expected blue dominant, got ${out[headIdx]},${out[headIdx + 1]},${out[headIdx + 2]}`);
    assert.equal(out[headIdx + 3], 255);

    // Pixel in teal sweater (x=4, y=7) outside box should remain unchanged
    const sweaterIdx = (7 * w + 4) * 4;
    assert.equal(out[sweaterIdx], 60);
    assert.equal(out[sweaterIdx + 1], 175);
    assert.equal(out[sweaterIdx + 2], 165);

    // Transparent pixel (x=0, y=0) stays transparent
    assert.equal(out[3], 0);
  });

  it('builds a white-inside/black-outside part mask respecting layer alpha', () => {
    const w = 10;
    const h = 10;
    const alphaSrc = new Uint8ClampedArray(w * h * 4);
    alphaSrc[(5 * w + 5) * 4 + 3] = 255;

    const mask = createPartMaskBuffer(w, h, [300, 300, 700, 700], alphaSrc, 0.5);
    assert.equal(mask[(5 * w + 5) * 4], 255);
    assert.equal(mask[(5 * w + 4) * 4], 0); // alpha was 0 here
    assert.equal(mask[(0 * w + 0) * 4], 0); // outside box
  });
});
