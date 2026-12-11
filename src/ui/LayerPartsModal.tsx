import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Crosshair,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useStudioStore } from '../state/store';
import { fetchAiWithRetry } from '../ai/errors';
import { downscaleDataUrlForAi } from '../ai/pipeline';
import {
  createPartMaskBuffer,
  hexToRgb,
  recolorImageBuffer,
  type SectionRecolorOptions,
} from '../utils/sectionColor';
import {
  dataUrlToBitmap,
  guardedCompositeInWorker,
  imageDataToPngDataUrl,
} from '../workers/workerClient';
import { ScrubField } from './ScrubField';
import type { LayerPart } from '../types/frost';

const COLOR_SWATCHES = [
  '#E8738E',
  '#FF6B57',
  '#F59E0B',
  '#4AB3A8',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#1E293B',
  '#F8FAFC',
];

const PART_PROMPT_PRESETS = [
  'Change to a royal crimson velvet winter outfit with gold buttons',
  'Change color and texture to golden amber knitwear',
  'Add cute round vintage brass spectacles',
  'Transform into glossy iridescent teal',
];

function createMaskDataUrlFromPart(
  width: number,
  height: number,
  part: LayerPart,
  layerRgba: Uint8ClampedArray | null,
  partMaskRgba: Uint8ClampedArray | null
): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  if (partMaskRgba) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(partMaskRgba), width, height), 0, 0);
    return c.toDataURL('image/png');
  }
  const buf = createPartMaskBuffer(
    width,
    height,
    part.box_2d,
    layerRgba ?? undefined,
    Math.max(8, Math.round(Math.min(width, height) * 0.014))
  );
  ctx.putImageData(new ImageData(new Uint8ClampedArray(buf), width, height), 0, 0);
  return c.toDataURL('image/png');
}

export function LayerPartsModal() {
  const open = useStudioStore((s) => s.partsModalOpen);
  const setOpen = useStudioStore((s) => s.setPartsModalOpen);
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const modelOverride = useStudioStore((s) => s.settings.modelOverride);
  const addToast = useStudioStore((s) => s.addToast);

  const selected = project?.layers.find((l) => l.id === selectedLayerId) ?? null;

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayStageRef = useRef<HTMLDivElement>(null);

  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [mode, setMode] = useState<'color' | 'prompt'>('color');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [applyingPrompt, setApplyingPrompt] = useState(false);
  const [refiningMask, setRefiningMask] = useState(false);

  // Recolor parameters
  const [hueDelta, setHueDelta] = useState(0);
  const [satDelta, setSatDelta] = useState(0);
  const [lightDelta, setLightDelta] = useState(0);
  const [tolerance, setTolerance] = useState(65);
  const [tintHex, setTintHex] = useState<string | null>(null);

  // AI prompt edit input
  const [promptText, setPromptText] = useState('');

  // Custom box drag-selection state
  const [drawBoxMode, setDrawBoxMode] = useState(false);
  const [dragBox, setDragBox] = useState<[number, number, number, number] | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Decoded pixel buffers for instant interactive recolor preview
  const basePixelsRef = useRef<{
    width: number;
    height: number;
    data: Uint8ClampedArray;
  } | null>(null);
  const [pixelsNonce, setPixelsNonce] = useState(0);
  const partMaskPixelsRef = useRef<Uint8ClampedArray | null>(null);
  const [partMaskNonce, setPartMaskNonce] = useState(0);

  const parts = selected?.parts ?? [];
  const activePart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) ?? parts[0] ?? null,
    [parts, selectedPartId]
  );

  // Reset per-part sliders when switching selected part
  useEffect(() => {
    setHueDelta(0);
    setSatDelta(0);
    setLightDelta(0);
    setTolerance(65);
    setTintHex(null);
  }, [activePart?.id, selected?.id]);

  // Decode selected layer pixels whenever modal opens or layer image changes
  useEffect(() => {
    if (!open || !selected) return;
    let cancelled = false;

    void (async () => {
      try {
        const bmp = await dataUrlToBitmap(selected.sourceDataUrl);
        if (cancelled) {
          bmp.close();
          return;
        }
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        const img = ctx.getImageData(0, 0, c.width, c.height);
        basePixelsRef.current = {
          width: c.width,
          height: c.height,
          data: img.data,
        };
        setPixelsNonce((n) => n + 1);
      } catch {
        // ignore decode error
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, selected?.id, selected?.sourceDataUrl, selected?.sourceRevision]);

  // Decode refined AI mask if the active part has one
  useEffect(() => {
    partMaskPixelsRef.current = null;
    if (!open || !activePart?.maskDataUrl || !basePixelsRef.current) {
      setPartMaskNonce((n) => n + 1);
      return;
    }
    let cancelled = false;
    const { width, height } = basePixelsRef.current;

    void (async () => {
      try {
        const bmp = await dataUrlToBitmap(activePart.maskDataUrl!);
        if (cancelled) {
          bmp.close();
          return;
        }
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(bmp, 0, 0, width, height);
        bmp.close();
        partMaskPixelsRef.current = ctx.getImageData(0, 0, width, height).data;
        setPartMaskNonce((n) => n + 1);
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, activePart?.id, activePart?.maskDataUrl, pixelsNonce]);

  const runAnalyzeParts = async (force = false) => {
    if (!selected) return;
    if (!force && selected.parts && selected.parts.length > 0) {
      setSelectedPartId((curr) => curr ?? selected.parts![0]?.id ?? null);
      return;
    }

    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const down = await downscaleDataUrlForAi(selected.sourceDataUrl, 1024);
      const res = await fetchAiWithRetry<{
        parts: LayerPart[];
        modelUsed?: string;
      }>('/api/ai/analyze-parts', {
        imageBase64: down,
        layerName: selected.name,
      });

      const nextParts = Array.isArray(res.parts) ? res.parts : [];
      updateLayer(selected.id, { parts: nextParts }, false);
      if (nextParts[0]) {
        setSelectedPartId(nextParts[0].id);
      }
      addToast({
        kind: 'ok',
        message: `Detected ${nextParts.length} section${nextParts.length === 1 ? '' : 's'} in "${selected.name}"`,
      });
    } catch (err) {
      setAnalyzeError((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  };

  // Auto-analyze on modal open when layer has no cached parts
  useEffect(() => {
    if (!open || !selected) return;
    setAnalyzeError(null);
    if (selected.parts && selected.parts.length > 0) {
      setSelectedPartId(selected.parts[0].id);
    } else {
      setSelectedPartId(null);
      void runAnalyzeParts(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selected?.id]);

  const hasColorChange =
    hueDelta !== 0 || satDelta !== 0 || lightDelta !== 0 || Boolean(tintHex);

  // Render live color adjustment preview to canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const base = basePixelsRef.current;
    if (!open || !canvas || !base) return;

    canvas.width = base.width;
    canvas.height = base.height;
    const ctx = canvas.getContext('2d')!;

    if (mode !== 'color' || !activePart || !hasColorChange) {
      ctx.putImageData(
        new ImageData(new Uint8ClampedArray(base.data), base.width, base.height),
        0,
        0
      );
      return;
    }

    const opts: SectionRecolorOptions = {
      box2d: activePart.box_2d,
      hueDelta,
      saturationDelta: satDelta,
      lightnessDelta: lightDelta,
      targetRgb: hexToRgb(activePart.dominantHex),
      tintHex,
      tintStrength: tintHex ? 1 : 0,
      tolerance,
      featherPx: Math.max(4, Math.round(Math.min(base.width, base.height) * 0.012)),
    };
    const recolored = recolorImageBuffer(
      base.data,
      base.width,
      base.height,
      opts,
      partMaskPixelsRef.current ?? undefined
    );
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(recolored), base.width, base.height),
      0,
      0
    );
  }, [
    open,
    pixelsNonce,
    partMaskNonce,
    mode,
    activePart,
    hasColorChange,
    hueDelta,
    satDelta,
    lightDelta,
    tolerance,
    tintHex,
  ]);

  if (!project || !selected) return null;

  const handleApplyColor = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !hasColorChange) return;
    const ctx = canvas.getContext('2d')!;
    const updatedImg = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const nextUrl = canvas.toDataURL('image/png');
    const updatedParts = activePart
      ? parts.map((p) =>
          p.id === activePart.id
            ? {
                ...p,
                dominantHex:
                  tintHex ??
                  sampleDominantHexFromData(
                    updatedImg.data,
                    canvas.width,
                    canvas.height,
                    p.box_2d
                  ),
              }
            : p
        )
      : parts;
    updateLayer(selected.id, {
      sourceDataUrl: nextUrl,
      sourceRevision: (selected.sourceRevision ?? 0) + 1,
      byteSize: Math.round((nextUrl.length * 3) / 4),
      parts: updatedParts,
    });
    setHueDelta(0);
    setSatDelta(0);
    setLightDelta(0);
    setTintHex(null);
    addToast({
      kind: 'ok',
      message: `Updated color of "${activePart?.name ?? selected.name}"`,
      actionLabel: 'Undo',
      onAction: () => useStudioStore.getState().undo(),
    });
  };

  const handleRefineMask = async () => {
    if (!activePart || !basePixelsRef.current) return;
    setRefiningMask(true);
    try {
      const { width, height } = basePixelsRef.current;
      const down = await downscaleDataUrlForAi(selected.sourceDataUrl, 1024);
      const res = await fetchAiWithRetry<{ maskDataUrl: string }>('/api/ai/matte', {
        imageBase64: down,
        segmentLabel: `${activePart.name} (${activePart.description})`,
        width,
        height,
        modelOverride,
      });

      const nextParts = parts.map((p) =>
        p.id === activePart.id ? { ...p, maskDataUrl: res.maskDataUrl } : p
      );
      updateLayer(selected.id, { parts: nextParts }, false);
      addToast({ kind: 'ok', message: `Refined contour mask for "${activePart.name}"` });
    } catch {
      // handled in fetchAiWithRetry
    } finally {
      setRefiningMask(false);
    }
  };

  const handleApplyAiPrompt = async () => {
    if (!activePart || !promptText.trim() || !basePixelsRef.current) return;
    setApplyingPrompt(true);
    try {
      const { width, height, data } = basePixelsRef.current;
      const maskDataUrl = createMaskDataUrlFromPart(
        width,
        height,
        activePart,
        data,
        partMaskPixelsRef.current
      );

      const res = await fetchAiWithRetry<{ editedDataUrl: string }>('/api/ai/edit-part', {
        layerBase64: selected.sourceDataUrl,
        maskBase64: maskDataUrl,
        partName: activePart.name,
        partDescription: activePart.description,
        box_2d: activePart.box_2d,
        prompt: promptText.trim(),
        width,
        height,
        modelOverride,
      });

      const guarded = await guardedCompositeInWorker(
        selected.sourceDataUrl,
        res.editedDataUrl,
        maskDataUrl
      );

      // Re-apply original alpha where the base layer had transparent backdrop if prompt wasn't adding geometry outside silhouette
      const [baseBmp, compBmp] = await Promise.all([
        dataUrlToBitmap(selected.sourceDataUrl),
        dataUrlToBitmap(guarded),
      ]);
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(baseBmp, 0, 0, width, height);
      const bImg = ctx.getImageData(0, 0, width, height).data;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(compBmp, 0, 0, width, height);
      const outImg = ctx.getImageData(0, 0, width, height);
      baseBmp.close();
      compBmp.close();
      for (let i = 3; i < outImg.data.length; i += 4) {
        if (bImg[i] === 0 && outImg.data[i] < 18) {
          outImg.data[i] = 0;
        }
      }
      const finalUrl = imageDataToPngDataUrl(outImg);
      const refreshedParts = parts.map((p) =>
        p.id === activePart.id
          ? {
              ...p,
              dominantHex: sampleDominantHexFromData(outImg.data, width, height, p.box_2d),
            }
          : p
      );

      updateLayer(selected.id, {
        sourceDataUrl: finalUrl,
        sourceRevision: (selected.sourceRevision ?? 0) + 1,
        byteSize: Math.round((finalUrl.length * 3) / 4),
        parts: refreshedParts,
      });
      setPromptText('');
      addToast({
        kind: 'ok',
        message: `Transformed "${activePart.name}"`,
        actionLabel: 'Undo',
        onAction: () => useStudioStore.getState().undo(),
      });
    } catch {
      // handled in fetchAiWithRetry
    } finally {
      setApplyingPrompt(false);
    }
  };

  const handleResetToOriginal = () => {
    if (!selected.rawSourceDataUrl || selected.rawSourceDataUrl === selected.sourceDataUrl) return;
    updateLayer(selected.id, {
      sourceDataUrl: selected.rawSourceDataUrl,
      sourceRevision: (selected.sourceRevision ?? 0) + 1,
    });
    setHueDelta(0);
    setSatDelta(0);
    setLightDelta(0);
    setTintHex(null);
    addToast({ kind: 'info', message: `Reset "${selected.name}" to original pixels` });
  };

  const toBoxCoords = (clientX: number, clientY: number): [number, number] | null => {
    const el = overlayStageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1000, Math.round(((clientX - rect.left) / rect.width) * 1000)));
    const y = Math.max(0, Math.min(1000, Math.round(((clientY - rect.top) / rect.height) * 1000)));
    return [y, x];
  };

  const sampleDominantHexFromData = (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    box: [number, number, number, number]
  ): string => {
    const [y0, x0, y1, x1] = box;
    const px0 = Math.floor((x0 / 1000) * width);
    const px1 = Math.ceil((x1 / 1000) * width);
    const py0 = Math.floor((y0 / 1000) * height);
    const py1 = Math.ceil((y1 / 1000) * height);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    const step = Math.max(1, Math.floor(Math.max(px1 - px0, py1 - py0) / 24));
    for (let y = py0; y < py1; y += step) {
      for (let x = px0; x < px1; x += step) {
        const p = (y * width + x) * 4;
        if (data[p + 3] > 60) {
          sr += data[p];
          sg += data[p + 1];
          sb += data[p + 2];
          count++;
        }
      }
    }
    if (count === 0) return '#E8738E';
    const toHex = (v: number) => Math.round(v / count).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(sr)}${toHex(sg)}${toHex(sb)}`;
  };

  const sampleDominantHexInBox = (box: [number, number, number, number]): string => {
    const base = basePixelsRef.current;
    if (!base) return '#E8738E';
    return sampleDominantHexFromData(base.data, base.width, base.height, box);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="glass relative z-10 flex max-h-[90vh] w-full max-w-[960px] flex-col overflow-hidden rounded-[26px] p-4 sm:p-5 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--stroke)] pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ScanSearch className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="truncate text-[16.5px] font-semibold text-[var(--text)]">
                    Layer Sections · {selected.name}
                  </h2>
                </div>
                <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
                  Detect body parts, outfits & objects separately — recolor or transform any section with AI
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selected.rawSourceDataUrl &&
                  selected.rawSourceDataUrl !== selected.sourceDataUrl && (
                    <button
                      type="button"
                      onClick={handleResetToOriginal}
                      className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset pixels</span>
                    </button>
                  )}
                <button
                  type="button"
                  aria-label="Close section editor"
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body split: Stage Preview + Parts/Controls */}
            <div className="mt-4 grid min-h-0 flex-1 gap-4 md:grid-cols-[1.25fr_1fr]">
              {/* Left Interactive Stage */}
              <div className="flex flex-col gap-2 min-h-0">
                <div className="checkerboard-bg relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-[18px] border border-[var(--stroke)] p-2">
                  <div
                    ref={overlayStageRef}
                    onPointerDown={(e) => {
                      if (!drawBoxMode) return;
                      const pt = toBoxCoords(e.clientX, e.clientY);
                      if (!pt) return;
                      dragStartRef.current = { y: pt[0], x: pt[1] };
                      setDragBox([pt[0], pt[1], pt[0], pt[1]]);
                    }}
                    onPointerMove={(e) => {
                      if (!drawBoxMode || !dragStartRef.current) return;
                      const pt = toBoxCoords(e.clientX, e.clientY);
                      if (!pt) return;
                      const y0 = Math.min(dragStartRef.current.y, pt[0]);
                      const x0 = Math.min(dragStartRef.current.x, pt[1]);
                      const y1 = Math.max(dragStartRef.current.y, pt[0]);
                      const x1 = Math.max(dragStartRef.current.x, pt[1]);
                      setDragBox([y0, x0, y1, x1]);
                    }}
                    onPointerUp={() => {
                      if (!drawBoxMode || !dragStartRef.current || !dragBox) {
                        dragStartRef.current = null;
                        return;
                      }
                      dragStartRef.current = null;
                      const [y0, x0, y1, x1] = dragBox;
                      setDragBox(null);
                      setDrawBoxMode(false);
                      if (y1 - y0 < 18 || x1 - x0 < 18) return;
                      const customPart: LayerPart = {
                        id: `custom-${Date.now()}`,
                        name: `Custom Section ${parts.length + 1}`,
                        category: 'custom',
                        box_2d: [y0, x0, y1, x1],
                        dominantHex: sampleDominantHexInBox([y0, x0, y1, x1]),
                        description: 'User-selected custom section',
                      };
                      updateLayer(selected.id, { parts: [...parts, customPart] }, false);
                      setSelectedPartId(customPart.id);
                    }}
                    className={`relative inline-flex max-h-[52vh] max-w-full items-center justify-center ${
                      drawBoxMode ? 'cursor-crosshair' : ''
                    }`}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      className="block max-h-[52vh] max-w-full rounded-[10px] object-contain"
                    />

                    {/* Clickable part region boxes */}
                    {!drawBoxMode &&
                      parts.map((part) => {
                        const isSel = activePart?.id === part.id;
                        const [y0, x0, y1, x1] = part.box_2d;
                        return (
                          <button
                            key={part.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPartId(part.id);
                            }}
                            style={{
                              top: `${y0 / 10}%`,
                              left: `${x0 / 10}%`,
                              height: `${(y1 - y0) / 10}%`,
                              width: `${(x1 - x0) / 10}%`,
                              borderColor: isSel ? 'var(--accent)' : 'rgba(255,255,255,0.28)',
                              backgroundColor: isSel
                                ? 'rgba(175, 192, 255, 0.14)'
                                : 'rgba(255,255,255,0.02)',
                            }}
                            className={`group absolute rounded-[8px] border-[1.5px] transition-all ${
                              isSel ? 'z-20 shadow-[0_0_0_2px_rgba(175,192,255,0.3)]' : 'z-10 hover:border-white/70'
                            }`}
                          >
                            <span
                              style={{
                                backgroundColor: isSel ? 'var(--accent)' : 'rgba(15,17,24,0.78)',
                                color: isSel ? '#0C0D12' : '#FFFFFF',
                              }}
                              className={`pointer-events-none absolute -top-2.5 left-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shadow ${
                                isSel ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {part.name}
                            </span>
                          </button>
                        );
                      })}

                    {dragBox && (
                      <div
                        style={{
                          top: `${dragBox[0] / 10}%`,
                          left: `${dragBox[1] / 10}%`,
                          height: `${(dragBox[2] - dragBox[0]) / 10}%`,
                          width: `${(dragBox[3] - dragBox[1]) / 10}%`,
                        }}
                        className="pointer-events-none absolute z-30 rounded-[8px] border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/30"
                      />
                    )}
                  </div>
                </div>

                {/* Stage quick tools */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => void runAnalyzeParts(true)}
                      className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-1.5 font-medium text-[var(--text)] hover:bg-[var(--glass-2)] disabled:opacity-45"
                    >
                      {analyzing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 text-[var(--accent)]" />
                      )}
                      <span>{analyzing ? 'Analyzing parts…' : 'Analyze Parts (AI)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDrawBoxMode((d) => !d)}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition-colors ${
                        drawBoxMode
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--stroke)] bg-[var(--glass-in)] text-[var(--text-2)] hover:text-[var(--text)]'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      <span>{drawBoxMode ? 'Drag box on image…' : '+ Custom region'}</span>
                    </button>
                  </div>
                  <span className="text-[var(--text-3)]">
                    Click a box or part on the right to isolate edits
                  </span>
                </div>
              </div>

              {/* Right Controls Column */}
              <div className="slab-scroll flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
                {/* Detected Parts List */}
                <div className="glass-inner rounded-[16px] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[var(--text)]">
                      Detected sections
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--text-3)]">
                      {parts.length} {parts.length === 1 ? 'part' : 'parts'}
                    </span>
                  </div>

                  {analyzing && parts.length === 0 && (
                    <div className="flex items-center gap-2 py-4 text-[12px] text-[var(--text-2)]">
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                      <span>Detecting body parts, outfits & regions…</span>
                    </div>
                  )}

                  {analyzeError && (
                    <div className="rounded-[12px] border border-[var(--err)]/35 bg-[var(--err)]/10 p-2.5 text-[11.5px] text-[var(--err)]">
                      <div>{analyzeError}</div>
                      <div className="mt-1 text-[var(--text-2)]">
                        You can retry AI analysis or draw a custom region box directly on the image.
                      </div>
                    </div>
                  )}

                  {parts.length > 0 && (
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                      {parts.map((part) => {
                        const isSel = activePart?.id === part.id;
                        return (
                          <button
                            key={part.id}
                            type="button"
                            onClick={() => setSelectedPartId(part.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-[11px] px-2.5 py-1.5 text-left transition-colors ${
                              isSel
                                ? 'glass-selected text-[var(--text)]'
                                : 'hover:bg-[var(--glass-2)] text-[var(--text-2)]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                                style={{ backgroundColor: part.dominantHex }}
                              />
                              <span className="truncate text-[12px] font-medium">
                                {part.name}
                              </span>
                            </div>
                            <span className="font-mono-num shrink-0 rounded bg-[var(--glass-in)] px-1.5 py-0.5 text-[9.5px] uppercase text-[var(--text-3)]">
                              {part.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Selected Part Controls */}
                {activePart ? (
                  <div className="glass-inner flex flex-col gap-3 rounded-[16px] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[var(--text)]">
                          {activePart.name}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-3)]">
                          {activePart.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={refiningMask}
                        title="Use Gemini image model to trace an exact contour mask for this part"
                        onClick={() => void handleRefineMask()}
                        className="shrink-0 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] disabled:opacity-45"
                      >
                        {refiningMask
                          ? 'Refining…'
                          : activePart.maskDataUrl
                            ? 'Mask ready'
                            : 'Refine mask'}
                      </button>
                    </div>

                    {/* Mode Switch: Adjust Color | AI Prompt */}
                    <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-[var(--glass-in)] p-1">
                      <button
                        type="button"
                        onClick={() => setMode('color')}
                        className={`flex items-center justify-center gap-1.5 rounded-[9px] py-1.5 text-[12px] font-medium ${
                          mode === 'color'
                            ? 'bg-[var(--glass-2)] text-[var(--text)] font-semibold'
                            : 'text-[var(--text-3)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Palette className="h-3.5 w-3.5" />
                        <span>Adjust Color</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('prompt')}
                        className={`flex items-center justify-center gap-1.5 rounded-[9px] py-1.5 text-[12px] font-medium ${
                          mode === 'prompt'
                            ? 'bg-[var(--glass-2)] text-[var(--text)] font-semibold'
                            : 'text-[var(--text-3)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        <span>AI Prompt</span>
                      </button>
                    </div>

                    {mode === 'color' ? (
                      <div className="space-y-2.5">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                            <span>Quick color tint</span>
                            {tintHex && (
                              <button
                                type="button"
                                onClick={() => setTintHex(null)}
                                className="text-[var(--accent)] hover:underline"
                              >
                                Clear tint
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {COLOR_SWATCHES.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                title={`Tint ${hex}`}
                                aria-label={`Tint ${hex}`}
                                onClick={() => setTintHex(tintHex === hex ? null : hex)}
                                style={{ backgroundColor: hex }}
                                className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                                  tintHex === hex
                                    ? 'border-white ring-2 ring-[var(--accent)]'
                                    : 'border-white/25'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <ScrubField
                          label="Hue"
                          min={-180}
                          max={180}
                          step={1}
                          value={hueDelta}
                          defaultValue={0}
                          unit="°"
                          onChange={setHueDelta}
                        />
                        <ScrubField
                          label="Saturation"
                          min={-100}
                          max={100}
                          step={1}
                          value={satDelta}
                          defaultValue={0}
                          onChange={setSatDelta}
                        />
                        <ScrubField
                          label="Lightness"
                          min={-60}
                          max={60}
                          step={1}
                          value={lightDelta}
                          defaultValue={0}
                          onChange={setLightDelta}
                        />
                        <ScrubField
                          label="Color Match"
                          min={15}
                          max={100}
                          step={1}
                          value={tolerance}
                          defaultValue={65}
                          unit="%"
                          onChange={setTolerance}
                        />

                        <button
                          type="button"
                          disabled={!hasColorChange}
                          onClick={handleApplyColor}
                          style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                          className="w-full rounded-full py-2 text-[12.5px] font-semibold shadow disabled:opacity-40"
                        >
                          Apply Color to Section
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap gap-1">
                          {PART_PROMPT_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setPromptText(preset)}
                              className="rounded-full bg-[var(--glass-in)] px-2.5 py-1 text-[10.5px] text-[var(--text-2)] hover:text-[var(--text)]"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <textarea
                          rows={3}
                          value={promptText}
                          onChange={(e) => setPromptText(e.target.value)}
                          placeholder={`Describe how to change "${activePart.name}"…`}
                          className="w-full resize-none rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-2.5 text-[12.5px] text-[var(--text)] outline-none"
                        />
                        <button
                          type="button"
                          disabled={applyingPrompt || !promptText.trim()}
                          onClick={() => void handleApplyAiPrompt()}
                          style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12.5px] font-semibold shadow disabled:opacity-45"
                        >
                          {applyingPrompt ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {applyingPrompt ? 'Transforming section…' : 'Transform Section with AI'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  !analyzing && (
                    <div className="glass-inner rounded-[16px] p-4 text-center text-[12px] text-[var(--text-3)]">
                      Run <strong>Analyze Parts (AI)</strong> or draw a custom region on the preview to select a section.
                    </div>
                  )
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
