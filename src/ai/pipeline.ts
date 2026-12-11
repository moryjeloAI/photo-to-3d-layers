import { fetchAiWithRetry } from './errors';
import { getModelDisplayName } from './models';
import { useStudioStore } from '../state/store';
import type { Layer, LayerRole, PendingUpload, ProcessingStep, Project } from '../types/frost';
import {
  assignIdentityColors,
  createDefaultLayer,
  detectPanoramaRatio,
} from '../utils/frostMath';
import { applyMatteInWorker, computeFidelityDiffInWorker } from '../workers/workerClient';

const MAX_DIM = 4096;
const AI_WORKING_MAX_DIM = 1536;

export interface AnalysisResult {
  sceneTitle?: string;
  projection?: 'flat' | 'equirectangular';
  altText?: string;
  palette?: string[];
  focalLayerId?: string;
  layers?: Array<{
    id: string;
    name: string;
    role: LayerRole;
    depth: number;
    segmentLabel: string;
    box_2d?: [number, number, number, number];
  }>;
  modelUsed?: string;
}

async function decodeFileToPendingData(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  notice: boolean;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        let width = bitmap.width;
        let height = bitmap.height;
        let notice = false;
        if (width > MAX_DIM || height > MAX_DIM) {
          const scale = MAX_DIM / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
          notice = true;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0, width, height);
        return { dataUrl: canvas.toDataURL('image/png'), width, height, notice };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported image format (could not decode file).'));
      el.src = url;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    let notice = false;

    if (width > MAX_DIM || height > MAX_DIM) {
      const scale = MAX_DIM / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
      notice = true;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/png'), width, height, notice };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function fileToPendingUpload(file: File): Promise<PendingUpload> {
  if (file.size > 40 * 1024 * 1024) {
    throw new Error('File exceeds 40 MB limit.');
  }

  const { dataUrl, width, height, notice } = await decodeFileToPendingData(file);

  if (notice) {
    useStudioStore.getState().addToast({
      kind: 'info',
      message: `Image downscaled to ${width}×${height} (4K max)`,
    });
  }

  const isPano = detectPanoramaRatio(width, height);
  return {
    fileName: file.name,
    dataUrl,
    width,
    height,
    isPanoramaDetected: isPano,
    projection: 'auto',
    layerCount: 'auto',
    quality: 'studio',
    focusHint: '',
  };
}

export async function urlToPendingUpload(rawUrl: string): Promise<PendingUpload> {
  const res = await fetch(rawUrl, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading image`);
  const blob = await res.blob();
  const name = rawUrl.split('/').pop()?.split('?')[0] || 'remote-image.png';
  return fileToPendingUpload(new File([blob], name, { type: blob.type || 'image/png' }));
}

export function downscaleDataUrlForAi(dataUrl: string, maxSide = AI_WORKING_MAX_DIM): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (Math.max(w, h) <= maxSide) {
        resolve(dataUrl);
        return;
      }
      const scale = maxSide / Math.max(w, h);
      const nw = Math.max(64, Math.round(w * scale));
      const nh = Math.max(64, Math.round(h * scale));
      const c = document.createElement('canvas');
      c.width = nw;
      c.height = nh;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, nw, nh);
      resolve(c.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => reject(new Error('Failed to resize image for AI'));
    img.src = dataUrl;
  });
}

export async function makeThumbnailDataUrl(dataUrl: string, wMax = 360): Promise<string> {
  return downscaleDataUrlForAi(dataUrl, wMax);
}

export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit: number
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < tasks.length) {
      const i = nextIdx++;
      results[i] = await tasks[i]();
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => worker()));
  return results;
}

export async function compositeVisibleLayers(
  layers: Layer[],
  width: number,
  height: number
): Promise<string> {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  const ordered = [...layers].filter((l) => l.visible).sort((a, b) => a.depth - b.depth);
  for (const layer of ordered) {
    const img = await new Promise<HTMLImageElement | null>((res) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => res(null);
      el.src = layer.sourceDataUrl;
    });
    if (!img) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation =
      layer.blend === 'normal' ? 'source-over' : layer.blend;
    ctx.drawImage(img, 0, 0, width, height);
    ctx.restore();
  }
  return c.toDataURL('image/png');
}

async function tryNativeDecompose(
  payload: Record<string, unknown>,
  signal: AbortSignal
): Promise<{ layerDataUrls: string[]; modelUsed?: string } | null> {
  try {
    const res = await fetch('/api/ai/decompose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { layerDataUrls?: string[]; modelUsed?: string };
    if (!Array.isArray(data.layerDataUrls) || data.layerDataUrls.length < 2) {
      return null;
    }
    return { layerDataUrls: data.layerDataUrls, modelUsed: data.modelUsed };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return null;
  }
}

export async function runDecompositionPipeline(
  pending: PendingUpload,
  signal: AbortSignal
): Promise<void> {
  const store = useStudioStore.getState();
  const startedAt = Date.now();
  const modelOverride = store.settings.modelOverride;
  let apiCalls = 0;
  let modelUsed = store.activeModel;

  const isPano =
    pending.projection === 'equirectangular' ||
    (pending.projection === 'auto' && pending.isPanoramaDetected);

  const initialSteps: ProcessingStep[] = [
    { id: 'read', label: 'Reading the scene…', status: 'active' },
    { id: 'analyze', label: 'Naming layers and estimating depth…', status: 'pending' },
    { id: 'mattes', label: 'Cutting mattes…', status: 'pending' },
    { id: 'plates', label: 'Rebuilding hidden areas…', status: 'pending' },
    { id: 'stack', label: 'Building the 3D stack…', status: 'pending' },
  ];

  const updateStep = (id: string, patch: Partial<ProcessingStep>) => {
    const curr = useStudioStore.getState().processing.steps;
    useStudioStore.getState().setProcessing({
      steps: curr.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  store.setProcessing({
    active: true,
    steps: initialSteps,
    revealedCount: 0,
    totalExpected: pending.layerCount === 'auto' ? 5 : pending.layerCount,
    canRetryStepId: undefined,
  });

  // Load baseline project immediately so the stage shows the source image inside the Front frame
  const baseThumb = await makeThumbnailDataUrl(pending.dataUrl, 360);
  const draftProjectId = `proj-${Date.now()}`;
  const draftLayer = createDefaultLayer({
    id: `l-${Date.now()}-0`,
    name: 'Source Image',
    role: 'background',
    depth: 0,
    sourceDataUrl: pending.dataUrl,
    scale: 1.0,
  });

  const baseProject: Project = {
    id: draftProjectId,
    name: pending.fileName.replace(/\.[^.]+$/, '') || 'Untitled Scene',
    createdAt: startedAt,
    updatedAt: startedAt,
    width: pending.width,
    height: pending.height,
    projection: isPano ? 'equirectangular' : 'flat',
    originalDataUrl: pending.dataUrl,
    thumbnailDataUrl: baseThumb,
    palette: ['#AFC0FF', '#7CB6FF', '#FF8A7A', '#5EE0B0', '#F7CF6B'],
    layers: [draftLayer],
    scene: {
      spread: 0.15,
      parallax: 1.1,
      fov: isPano ? 68 : 36,
      orbitDamping: 0.08,
      autoRotateOrbit: true,
      autoRotateSpeed: 0.7,
      interactionMode: 'mouse',
      autoOverscan: true,
      stageBg: 'ambient',
      floorShadow: !isPano,
      outlineMode: 'auto',
      showLabels: true,
      projection: isPano ? 'equirectangular' : 'flat',
    },
    optics: {
      dofEnabled: false,
      focalDepth: 0.75,
      focalLayerId: null,
      aperture: 0.35,
      hazeColor: '#AFC0FF',
      hazeDensity: 0,
      hazeFalloff: 1.4,
      shadowStrength: 0.2,
      shadowSoftness: 0.5,
      shadowDirX: -0.4,
      shadowDirY: 0.6,
      reliefStrength: 0,
    },
    motion: {
      preset: 'pendulum',
      format: '16:9-hd',
      customWidth: 1920,
      customHeight: 1080,
      durationSec: 6,
      fps: 30,
      seamlessLoop: true,
      keyframes: [
        { id: 'k1', t: 0, spread: 0.15, parallax: 1.1, focalDepth: 0.75, yawDeg: -4, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
        { id: 'k2', t: 0.5, spread: 0.45, parallax: 1.2, focalDepth: 0.5, yawDeg: 4, pitchDeg: -2, zoom: 1.05, easing: 'easeInOut' },
        { id: 'k3', t: 1, spread: 0.15, parallax: 1.1, focalDepth: 0.75, yawDeg: -4, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
      ],
    },
    stats: {
      quality: pending.quality,
      modelUsed,
      apiCalls: 0,
      durationSec: 0,
      fidelityPct: 100,
    },
  };

  store.loadProject(baseProject);
  store.setPendingUpload(null);

  try {
    const aiInput = await downscaleDataUrlForAi(pending.dataUrl, AI_WORKING_MAX_DIM);
    updateStep('read', { status: 'done' });
    updateStep('analyze', { status: 'active' });

    // Step A: Scene analysis
    apiCalls++;
    const analysis = await fetchAiWithRetry<AnalysisResult>(
      '/api/ai/analyze',
      {
        imageBase64: aiInput,
        layerCount: pending.layerCount,
        isEquirectangular: isPano,
        focusHint: pending.focusHint,
      },
      { signal }
    );

    const specs =
      Array.isArray(analysis.layers) && analysis.layers.length >= 2
        ? analysis.layers
        : [
            { id: 'L1', name: 'Foreground Subject', role: 'foreground' as LayerRole, depth: 1.0, segmentLabel: 'main foreground object' },
            { id: 'L2', name: 'Midground Scene', role: 'midground' as LayerRole, depth: 0.55, segmentLabel: 'midground surfaces and props' },
            { id: 'L3', name: 'Background', role: 'background' as LayerRole, depth: 0.0, segmentLabel: 'sky and far background' },
          ];

    const detectedPano = analysis.projection === 'equirectangular' || isPano;
    const totalLayers = specs.length;
    useStudioStore.getState().setProcessing({ totalExpected: totalLayers });
    useStudioStore.getState().updateProjectMeta(
      {
        name: analysis.sceneTitle || baseProject.name,
        altText: analysis.altText,
        palette: Array.isArray(analysis.palette) && analysis.palette.length > 0 ? analysis.palette : baseProject.palette,
        projection: detectedPano ? 'equirectangular' : 'flat',
      },
      false
    );

    updateStep('analyze', { status: 'done', progress: `${totalLayers} layers` });

    const fgSpecs = specs.filter((_, idx) => idx < specs.length - 1);
    const bgSpec = specs[specs.length - 1];
    let assembledLayers: Layer[] | null = null;

    // Fast path: Native single-call raster layer decomposition via gemini-nano-banana-3
    if (modelOverride === 'auto' || modelOverride === 'gemini-nano-banana-3') {
      updateStep('mattes', { status: 'active', progress: 'Native AI split…' });
      apiCalls++;
      const nativeRes = await tryNativeDecompose(
        {
          imageBase64: aiInput,
          width: pending.width,
          height: pending.height,
          layerCount: pending.layerCount,
          isEquirectangular: detectedPano,
          focusHint: pending.focusHint,
        },
        signal
      );

      if (nativeRes && nativeRes.layerDataUrls.length >= 2) {
        if (nativeRes.modelUsed) modelUsed = getModelDisplayName(nativeRes.modelUsed);
        const bgDataUrl = nativeRes.layerDataUrls[0];
        // Remaining outputs were requested back-to-front (midground -> nearest foreground), reverse to front-to-back
        const fgDataUrls = nativeRes.layerDataUrls.slice(1).reverse();

        updateStep('mattes', { status: 'done', progress: `${fgDataUrls.length}/${fgDataUrls.length}` });
        updateStep('plates', { status: 'done', progress: '1/1' });
        updateStep('stack', { status: 'active' });

        const built: Layer[] = [];
        const fgTotal = fgDataUrls.length;
        for (let i = 0; i < fgTotal; i++) {
          const spec = fgSpecs[i];
          const computedDepth =
            spec && typeof spec.depth === 'number'
              ? spec.depth
              : fgTotal === 1
                ? 0.85
                : Number((1.0 - (i / (fgTotal - 1)) * 0.72).toFixed(2));
          const url = fgDataUrls[i];
          const layer = createDefaultLayer({
            id: spec?.id || `layer-${i + 1}`,
            name: spec?.name || (i === 0 ? 'Foreground Subject' : `Layer ${i + 1}`),
            role: spec?.role || (i === 0 ? 'foreground' : 'midground'),
            depth: computedDepth,
            sourceDataUrl: url,
            scale: 1.0,
            byteSize: Math.round((url.length * 3) / 4),
          });
          layer.segmentLabel = spec?.segmentLabel;
          built.push(layer);
        }

        built.push(
          createDefaultLayer({
            id: bgSpec.id || 'layer-bg',
            name: bgSpec.name || 'Background',
            role: 'background',
            depth: 0,
            sourceDataUrl: bgDataUrl,
            scale: 1.0,
            byteSize: Math.round((bgDataUrl.length * 3) / 4),
          })
        );
        assembledLayers = built;
        useStudioStore.getState().setProcessing({ totalExpected: built.length });
      }
    }

    // Fallback path: Matte + Clean-plate per layer
    if (!assembledLayers) {
      updateStep('mattes', { status: 'active', progress: `0/${fgSpecs.length}` });
      let mattesDone = 0;
      const matteUrls = await runWithConcurrency(
        fgSpecs.map((spec) => async () => {
          apiCalls++;
          const res = await fetchAiWithRetry<{ maskDataUrl: string; modelUsed?: string }>(
            '/api/ai/matte',
            {
              imageBase64: aiInput,
              segmentLabel: spec.segmentLabel || spec.name,
              width: pending.width,
              height: pending.height,
              modelOverride,
            },
            { signal }
          );
          if (res.modelUsed) modelUsed = getModelDisplayName(res.modelUsed);
          mattesDone++;
          updateStep('mattes', { progress: `${mattesDone}/${fgSpecs.length}` });
          return res.maskDataUrl;
        }),
        2
      );
      updateStep('mattes', { status: 'done', progress: `${fgSpecs.length}/${fgSpecs.length}` });

      const plateTotal = pending.quality === 'fast' ? 1 : fgSpecs.length;
      updateStep('plates', { status: 'active', progress: `0/${plateTotal}` });

      let plateDone = 0;
      let cleanPlates: string[] = [];

      if (pending.quality === 'fast') {
        apiCalls++;
        const allFgLabels = fgSpecs.map((s) => s.segmentLabel || s.name).join(', ');
        const res = await fetchAiWithRetry<{ plateDataUrl: string; modelUsed?: string }>(
          '/api/ai/clean-plate',
          {
            imageBase64: aiInput,
            removeLabels: allFgLabels,
            width: pending.width,
            height: pending.height,
            modelOverride,
          },
          { signal }
        );
        if (res.modelUsed) modelUsed = getModelDisplayName(res.modelUsed);
        plateDone = 1;
        updateStep('plates', { progress: `1/1` });
        cleanPlates = fgSpecs.map(() => res.plateDataUrl);
        cleanPlates[0] = pending.dataUrl;
        cleanPlates.push(res.plateDataUrl);
      } else {
        const removedSoFar: string[] = [];
        const plateTasks = fgSpecs.map((spec) => {
          removedSoFar.push(spec.segmentLabel || spec.name);
          const labelSlice = removedSoFar.join(', ');
          return async () => {
            apiCalls++;
            const res = await fetchAiWithRetry<{ plateDataUrl: string; modelUsed?: string }>(
              '/api/ai/clean-plate',
              {
                imageBase64: aiInput,
                removeLabels: labelSlice,
                width: pending.width,
                height: pending.height,
                modelOverride,
              },
              { signal }
            );
            if (res.modelUsed) modelUsed = getModelDisplayName(res.modelUsed);
            plateDone++;
            updateStep('plates', { progress: `${plateDone}/${plateTotal}` });
            return res.plateDataUrl;
          };
        });
        const generatedPlates = await runWithConcurrency(plateTasks, 2);
        cleanPlates = [pending.dataUrl, ...generatedPlates];
      }

      updateStep('plates', { status: 'done', progress: `${plateTotal}/${plateTotal}` });
      updateStep('stack', { status: 'active' });

      const built: Layer[] = [];
      for (let i = 0; i < fgSpecs.length; i++) {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const spec = fgSpecs[i];
        const sourcePlate = i === 0 ? pending.dataUrl : cleanPlates[i] || pending.dataUrl;
        const rgbaUrl = await applyMatteInWorker(
          sourcePlate,
          matteUrls[i],
          pending.width,
          pending.height
        );
        const layer = createDefaultLayer({
          id: spec.id || `layer-${i + 1}`,
          name: spec.name,
          role: spec.role || (i === 0 ? 'foreground' : 'midground'),
          depth: typeof spec.depth === 'number' ? spec.depth : Number((1 - i / totalLayers).toFixed(2)),
          sourceDataUrl: rgbaUrl,
          scale: 1.0,
          byteSize: Math.round((rgbaUrl.length * 3) / 4),
        });
        layer.segmentLabel = spec.segmentLabel;
        built.push(layer);

        const partialStack = assignIdentityColors([...built]);
        useStudioStore.getState().updateProjectMeta({ layers: partialStack }, false);
        useStudioStore.getState().setProcessing({ revealedCount: built.length });
      }

      const finalBgPlate = cleanPlates[cleanPlates.length - 1] || pending.dataUrl;
      built.push(
        createDefaultLayer({
          id: bgSpec.id || `layer-bg`,
          name: bgSpec.name || 'Background',
          role: 'background',
          depth: 0,
          sourceDataUrl: finalBgPlate,
          scale: 1.0,
          byteSize: Math.round((finalBgPlate.length * 3) / 4),
        })
      );
      assembledLayers = built;
    }

    const finalLayers = assignIdentityColors(assembledLayers);
    const compositeUrl = await compositeVisibleLayers(finalLayers, pending.width, pending.height);
    const { matchPct } = await computeFidelityDiffInWorker(pending.dataUrl, compositeUrl);
    const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));

    updateStep('stack', { status: 'done' });
    useStudioStore.getState().updateProjectMeta(
      {
        layers: finalLayers,
        stats: {
          quality: pending.quality,
          modelUsed,
          apiCalls,
          durationSec,
          fidelityPct: matchPct,
        },
      },
      true
    );

    const focal = finalLayers.find((l) => l.id === analysis.focalLayerId) ?? finalLayers[1] ?? finalLayers[0];
    if (focal) {
      useStudioStore.getState().selectLayer(focal.id);
      useStudioStore.getState().updateOptics({ focalDepth: focal.depth, focalLayerId: focal.id }, false);
    }

    useStudioStore.getState().setProcessing({
      active: false,
      revealedCount: finalLayers.length,
    });
    useStudioStore.getState().addToast({
      kind: 'ok',
      message: `${finalLayers.length} layers ready · ${durationSec} s`,
      detail: `${matchPct}% Front fidelity`,
      actionLabel: 'Undo',
      onAction: () => useStudioStore.getState().undo(),
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      useStudioStore.getState().setProcessing({ active: false });
      useStudioStore.getState().addToast({
        kind: 'info',
        message: 'Decomposition cancelled',
      });
      return;
    }
    const currSteps = useStudioStore.getState().processing.steps;
    const failedStep =
      currSteps.find((s) => s.status === 'active') ??
      currSteps.find((s) => s.status === 'pending');
    if (failedStep) {
      updateStep(failedStep.id, {
        status: 'error',
        errorMsg: (err as Error).message,
      });
    }
    useStudioStore.getState().setProcessing({
      canRetryStepId: failedStep?.id ?? 'analyze',
    });
  }
}
