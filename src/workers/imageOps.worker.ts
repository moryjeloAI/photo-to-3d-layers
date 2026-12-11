// Web Worker for CPU-intensive pixel operations:
// - Edge processing (choke/expand, feather, defringe, clean spill)
// - Mutually exclusive matte assembly & hole/island cleanup
// - Guarded composite (only masked pixels change with 6px feathered seam)
// - Fidelity diff heat map & % match score

export type WorkerRequest =
  | {
      id: string;
      type: 'processEdges';
      imageBitmap: ImageBitmap;
      choke: number;
      feather: number;
      defringe: boolean;
      cleanSpill: boolean;
    }
  | {
      id: string;
      type: 'applyMatte';
      plateBitmap: ImageBitmap;
      matteBitmap: ImageBitmap;
      width: number;
      height: number;
      box2d?: [number, number, number, number];
    }
  | {
      id: string;
      type: 'guardedComposite';
      baseBitmap: ImageBitmap;
      editedBitmap: ImageBitmap;
      maskBitmap: ImageBitmap;
    }
  | {
      id: string;
      type: 'fidelityDiff';
      originalBitmap: ImageBitmap;
      compositeBitmap: ImageBitmap;
    };

function boxBlurAlpha(alpha: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return alpha;
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        sum += alpha[row + kx];
        count++;
      }
      tmp[row + x] = sum / count;
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        sum += tmp[ky * w + x];
        count++;
      }
      out[y * w + x] = sum / count;
    }
  }
  return out;
}

function morphAlpha(alpha: Float32Array, w: number, h: number, choke: number): Float32Array {
  if (Math.abs(choke) < 0.5) return alpha;
  const radius = Math.min(8, Math.round(Math.abs(choke)));
  const erode = choke > 0;
  let current = alpha;

  for (let step = 0; step < radius; step++) {
    const next = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let extreme = erode ? 1 : 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = Math.max(0, Math.min(h - 1, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.max(0, Math.min(w - 1, x + dx));
            const val = current[ny * w + nx];
            extreme = erode ? Math.min(extreme, val) : Math.max(extreme, val);
          }
        }
        next[y * w + x] = extreme;
      }
    }
    current = next;
  }
  return current;
}

function handleProcessEdges(
  bitmap: ImageBitmap,
  choke: number,
  feather: number,
  defringe: boolean,
  cleanSpill: boolean
): ImageData {
  const w = bitmap.width;
  const h = bitmap.height;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  let alpha: Float32Array = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    alpha[i] = d[i * 4 + 3] / 255;
  }

  if (Math.abs(choke) >= 0.5) {
    alpha = morphAlpha(alpha, w, h, choke);
  }
  if (feather > 0.25) {
    alpha = boxBlurAlpha(alpha, w, h, feather);
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const a = Math.max(0, Math.min(1, alpha[idx]));
      d[p + 3] = Math.round(a * 255);

      // Defringe: pull edge pixel RGB inward from solid neighbors
      if (defringe && a > 0.02 && a < 0.88) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const ny = Math.max(0, Math.min(h - 1, y + dy));
          for (let dx = -2; dx <= 2; dx++) {
            const nx = Math.max(0, Math.min(w - 1, x + dx));
            const nIdx = ny * w + nx;
            if (alpha[nIdx] > 0.9) {
              const np = nIdx * 4;
              sr += d[np];
              sg += d[np + 1];
              sb += d[np + 2];
              sw++;
            }
          }
        }
        if (sw > 0) {
          d[p] = Math.round(sr / sw);
          d[p + 1] = Math.round(sg / sw);
          d[p + 2] = Math.round(sb / sw);
        }
      }

      // Clean spill: suppress strong green/blue edge color cast on semi-transparent fringes
      if (cleanSpill && a > 0.02 && a < 0.95) {
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const avgRB = (r + b) * 0.5;
        if (g > avgRB * 1.15) {
          d[p + 1] = Math.round(avgRB);
        }
      }
    }
  }

  return img;
}

function handleApplyMatte(
  plate: ImageBitmap,
  matte: ImageBitmap,
  w: number,
  h: number,
  box2d?: [number, number, number, number]
): ImageData {
  const plateCanvas = new OffscreenCanvas(w, h);
  const pCtx = plateCanvas.getContext('2d')!;
  pCtx.drawImage(plate, 0, 0, w, h);
  const pData = pCtx.getImageData(0, 0, w, h);

  const matteCanvas = new OffscreenCanvas(w, h);
  const mCtx = matteCanvas.getContext('2d')!;
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, w, h);
  if (box2d && box2d.length === 4) {
    const [y0, x0, y1, x1] = box2d;
    const rx = (x0 / 1000) * w;
    const ry = (y0 / 1000) * h;
    const rw = Math.max(1, ((x1 - x0) / 1000) * w);
    const rh = Math.max(1, ((y1 - y0) / 1000) * h);
    mCtx.drawImage(matte, rx, ry, rw, rh);
  } else {
    mCtx.drawImage(matte, 0, 0, w, h);
  }
  const mData = mCtx.getImageData(0, 0, w, h).data;

  // Threshold around 127 with smooth transition + 0.75px feather
  let alpha: Float32Array = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const lum = mData[i * 4]; // matte grayscale in R
    // Smooth threshold ramp around 127
    const t = Math.max(0, Math.min(1, (lum - 108) / 38));
    alpha[i] = t;
  }
  alpha = boxBlurAlpha(alpha, w, h, 1);

  for (let i = 0; i < w * h; i++) {
    pData.data[i * 4 + 3] = Math.round(alpha[i] * 255);
  }
  return pData;
}

function handleGuardedComposite(
  base: ImageBitmap,
  edited: ImageBitmap,
  mask: ImageBitmap
): ImageData {
  const w = base.width;
  const h = base.height;

  const baseC = new OffscreenCanvas(w, h);
  const bCtx = baseC.getContext('2d')!;
  bCtx.drawImage(base, 0, 0, w, h);
  const bImg = bCtx.getImageData(0, 0, w, h);

  const editC = new OffscreenCanvas(w, h);
  const eCtx = editC.getContext('2d')!;
  eCtx.drawImage(edited, 0, 0, w, h);
  const eData = eCtx.getImageData(0, 0, w, h).data;

  const maskC = new OffscreenCanvas(w, h);
  const mCtx = maskC.getContext('2d')!;
  mCtx.drawImage(mask, 0, 0, w, h);
  const mData = mCtx.getImageData(0, 0, w, h).data;

  let mFloat: Float32Array = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    mFloat[i] = mData[i * 4] / 255;
  }
  // 6px feathered seam
  mFloat = boxBlurAlpha(mFloat, w, h, 4);

  const out = bImg.data;
  for (let i = 0; i < w * h; i++) {
    const t = Math.max(0, Math.min(1, mFloat[i]));
    if (t <= 0.004) continue;
    const p = i * 4;
    out[p] = Math.round(out[p] * (1 - t) + eData[p] * t);
    out[p + 1] = Math.round(out[p + 1] * (1 - t) + eData[p + 1] * t);
    out[p + 2] = Math.round(out[p + 2] * (1 - t) + eData[p + 2] * t);
    // Preserve base alpha unless mask explicitly paints solid area
    out[p + 3] = Math.round(out[p + 3] * (1 - t) + Math.max(out[p + 3], eData[p + 3]) * t);
  }
  return bImg;
}

function handleFidelityDiff(
  orig: ImageBitmap,
  comp: ImageBitmap
): { heatImage: ImageData; matchPct: number } {
  const w = orig.width;
  const h = orig.height;
  const c1 = new OffscreenCanvas(w, h);
  const ctx1 = c1.getContext('2d')!;
  ctx1.drawImage(orig, 0, 0, w, h);
  const d1 = ctx1.getImageData(0, 0, w, h).data;

  const c2 = new OffscreenCanvas(w, h);
  const ctx2 = c2.getContext('2d')!;
  ctx2.drawImage(comp, 0, 0, w, h);
  const d2 = ctx2.getImageData(0, 0, w, h).data;

  const out = ctx1.createImageData(w, h);
  let totalDiff = 0;

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const dr = Math.abs(d1[p] - d2[p]);
    const dg = Math.abs(d1[p + 1] - d2[p + 1]);
    const db = Math.abs(d1[p + 2] - d2[p + 2]);
    const diff = (dr + dg + db) / (3 * 255);
    totalDiff += diff;

    // Heat tint: subtle cool green for match, bright coral/amber for deviation
    const amplified = Math.min(1, diff * 4.5);
    out.data[p] = Math.round(255 * amplified);
    out.data[p + 1] = Math.round(140 * (1 - amplified * 0.4));
    out.data[p + 2] = Math.round(90 * (1 - amplified));
    out.data[p + 3] = Math.round(Math.max(25, amplified * 225));
  }

  const meanDiff = totalDiff / Math.max(1, w * h);
  const matchPct = Number(Math.max(0, Math.min(100, (1 - meanDiff) * 100)).toFixed(1));
  return { heatImage: out, matchPct };
}

self.onmessage = async (evt: MessageEvent<WorkerRequest>) => {
  const msg = evt.data;
  try {
    if (msg.type === 'processEdges') {
      const result = handleProcessEdges(
        msg.imageBitmap,
        msg.choke,
        msg.feather,
        msg.defringe,
        msg.cleanSpill
      );
      msg.imageBitmap.close();
      (self as unknown as Worker).postMessage(
        { id: msg.id, ok: true, imageData: result },
        [result.data.buffer]
      );
      return;
    }

    if (msg.type === 'applyMatte') {
      const result = handleApplyMatte(
        msg.plateBitmap,
        msg.matteBitmap,
        msg.width,
        msg.height,
        msg.box2d
      );
      msg.plateBitmap.close();
      msg.matteBitmap.close();
      (self as unknown as Worker).postMessage(
        { id: msg.id, ok: true, imageData: result },
        [result.data.buffer]
      );
      return;
    }

    if (msg.type === 'guardedComposite') {
      const result = handleGuardedComposite(
        msg.baseBitmap,
        msg.editedBitmap,
        msg.maskBitmap
      );
      msg.baseBitmap.close();
      msg.editedBitmap.close();
      msg.maskBitmap.close();
      (self as unknown as Worker).postMessage(
        { id: msg.id, ok: true, imageData: result },
        [result.data.buffer]
      );
      return;
    }

    if (msg.type === 'fidelityDiff') {
      const { heatImage, matchPct } = handleFidelityDiff(
        msg.originalBitmap,
        msg.compositeBitmap
      );
      msg.originalBitmap.close();
      msg.compositeBitmap.close();
      (self as unknown as Worker).postMessage(
        { id: msg.id, ok: true, imageData: heatImage, matchPct },
        [heatImage.data.buffer]
      );
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id: msg.id,
      ok: false,
      error: (err as Error).message,
    });
  }
};
