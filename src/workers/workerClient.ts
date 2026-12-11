import type { LayerEdges } from '../types/frost';

let workerInstance: Worker | null = null;
const pending = new Map<
  string,
  {
    resolve: (val: { imageData: ImageData; matchPct?: number }) => void;
    reject: (err: Error) => void;
  }
>();

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./imageOps.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (evt: MessageEvent) => {
      const { id, ok, imageData, matchPct, error } = evt.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) {
        entry.resolve({ imageData, matchPct });
      } else {
        entry.reject(new Error(error || 'Worker operation failed'));
      }
    };
  }
  return workerInstance;
}

export async function dataUrlToBitmap(dataUrl: string): Promise<ImageBitmap> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return createImageBitmap(blob);
}

export function imageDataToPngDataUrl(imageData: ImageData): string {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function processLayerEdgesInWorker(
  sourceDataUrl: string,
  edges: LayerEdges
): Promise<string> {
  const bitmap = await dataUrlToBitmap(sourceDataUrl);
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const w = getWorker();
  const res = await new Promise<{ imageData: ImageData }>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage(
      {
        id,
        type: 'processEdges',
        imageBitmap: bitmap,
        choke: edges.choke,
        feather: edges.feather,
        defringe: edges.defringe,
        cleanSpill: edges.cleanSpill,
      },
      [bitmap]
    );
  });
  return imageDataToPngDataUrl(res.imageData);
}

export async function applyMatteInWorker(
  plateDataUrl: string,
  matteDataUrl: string,
  width: number,
  height: number,
  box2d?: [number, number, number, number]
): Promise<string> {
  const [plateBitmap, matteBitmap] = await Promise.all([
    dataUrlToBitmap(plateDataUrl),
    dataUrlToBitmap(matteDataUrl),
  ]);
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const w = getWorker();
  const res = await new Promise<{ imageData: ImageData }>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage(
      { id, type: 'applyMatte', plateBitmap, matteBitmap, width, height, box2d },
      [plateBitmap, matteBitmap]
    );
  });
  return imageDataToPngDataUrl(res.imageData);
}

export async function guardedCompositeInWorker(
  baseDataUrl: string,
  editedDataUrl: string,
  maskDataUrl: string
): Promise<string> {
  const [baseBitmap, editedBitmap, maskBitmap] = await Promise.all([
    dataUrlToBitmap(baseDataUrl),
    dataUrlToBitmap(editedDataUrl),
    dataUrlToBitmap(maskDataUrl),
  ]);
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const w = getWorker();
  const res = await new Promise<{ imageData: ImageData }>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage(
      { id, type: 'guardedComposite', baseBitmap, editedBitmap, maskBitmap },
      [baseBitmap, editedBitmap, maskBitmap]
    );
  });
  return imageDataToPngDataUrl(res.imageData);
}

export async function computeFidelityDiffInWorker(
  originalDataUrl: string,
  compositeDataUrl: string
): Promise<{ heatMapUrl: string; matchPct: number }> {
  const [originalBitmap, compositeBitmap] = await Promise.all([
    dataUrlToBitmap(originalDataUrl),
    dataUrlToBitmap(compositeDataUrl),
  ]);
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const w = getWorker();
  const res = await new Promise<{ imageData: ImageData; matchPct?: number }>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage(
      { id, type: 'fidelityDiff', originalBitmap, compositeBitmap },
      [originalBitmap, compositeBitmap]
    );
  });
  return {
    heatMapUrl: imageDataToPngDataUrl(res.imageData),
    matchPct: res.matchPct ?? 99.0,
  };
}
