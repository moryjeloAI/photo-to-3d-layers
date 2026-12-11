import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Eraser, Paintbrush, Sparkles, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { fetchAiWithRetry } from '../ai/errors';
import { guardedCompositeInWorker } from '../workers/workerClient';

export function MaskBrushModal() {
  const open = useStudioStore((s) => s.brushModalOpen);
  const setOpen = useStudioStore((s) => s.setBrushModalOpen);
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const modelOverride = useStudioStore((s) => s.settings.modelOverride);
  const addToast = useStudioStore((s) => s.addToast);

  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const [brushSize, setBrushSize] = useState(32);
  const [eraseMode, setEraseMode] = useState(false);
  const [prompt, setPrompt] = useState('Clean up edge halo seamlessly');
  const [submitting, setSubmitting] = useState(false);
  const drawingRef = useRef(false);

  const selected = project?.layers.find((l) => l.id === selectedLayerId) ?? null;

  useEffect(() => {
    if (!open || !project) return;
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    canvas.width = project.width;
    canvas.height = project.height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === '[') setBrushSize((b) => Math.max(6, b - 6));
      if (e.key === ']') setBrushSize((b) => Math.min(140, b + 6));
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!project || !selected) return null;

  const paintAt = (clientX: number, clientY: number, altKey: boolean) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const scaleRatio = canvas.width / Math.max(1, rect.width);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = eraseMode || altKey ? '#000000' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, (brushSize * scaleRatio) / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleApply = async () => {
    const canvas = maskCanvasRef.current;
    if (!canvas || !prompt.trim()) return;
    setSubmitting(true);
    try {
      const maskDataUrl = canvas.toDataURL('image/png');
      const res = await fetchAiWithRetry<{ editedDataUrl: string }>('/api/ai/mask-edit', {
        layerBase64: selected.sourceDataUrl,
        maskBase64: maskDataUrl,
        prompt: prompt.trim(),
        width: project.width,
        height: project.height,
        isBackground: selected.role === 'background',
        modelOverride,
      });

      // Guarded composite: only masked pixels change (6px feathered seam)
      const guarded = await guardedCompositeInWorker(
        selected.sourceDataUrl,
        res.editedDataUrl,
        maskDataUrl
      );
      updateLayer(selected.id, {
        sourceDataUrl: guarded,
        rawSourceDataUrl: guarded,
      });
      setOpen(false);
      addToast({
        kind: 'ok',
        message: `Applied AI Brush to "${selected.name}"`,
        actionLabel: 'Undo',
        onAction: () => useStudioStore.getState().undo(),
      });
    } catch {
      // handled in fetchAiWithRetry
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="glass relative z-10 flex w-full max-w-[820px] flex-col overflow-hidden rounded-[26px] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  AI Brush · {selected.name}
                </h2>
                <p className="text-[12px] text-[var(--text-3)]">
                  Paint white over areas to fix · Hold Alt to erase · [ / ] brush size
                </p>
              </div>
              <button
                type="button"
                aria-label="Close AI Brush"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="checkerboard-bg relative mx-auto flex max-h-[54vh] items-center justify-center overflow-hidden rounded-[18px] border border-[var(--stroke)]">
              <img
                src={selected.sourceDataUrl}
                alt={selected.name}
                className="pointer-events-none max-h-[54vh] w-auto object-contain"
              />
              <canvas
                ref={maskCanvasRef}
                onPointerDown={(e) => {
                  drawingRef.current = true;
                  paintAt(e.clientX, e.clientY, e.altKey);
                }}
                onPointerMove={(e) => {
                  if (drawingRef.current) paintAt(e.clientX, e.clientY, e.altKey);
                }}
                onPointerUp={() => {
                  drawingRef.current = false;
                }}
                onPointerLeave={() => {
                  drawingRef.current = false;
                }}
                style={{ mixBlendMode: 'screen', opacity: 0.65 }}
                className="absolute inset-0 h-full w-full cursor-crosshair"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setEraseMode(false)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium ${
                  !eraseMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)]'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" />
                <span>Paint</span>
              </button>
              <button
                type="button"
                onClick={() => setEraseMode(true)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium ${
                  eraseMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)]'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Erase</span>
              </button>
              <span className="font-mono-num text-[11.5px] text-[var(--text-2)]">
                {brushSize}px
              </span>
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Edit instruction…"
                className="min-w-[200px] flex-1 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] px-4 py-1.5 text-[12.5px] text-[var(--text)] outline-none"
              />
              <button
                type="button"
                disabled={submitting || !prompt.trim()}
                onClick={handleApply}
                style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                className="flex items-center gap-1.5 rounded-full px-5 py-1.5 text-[12.5px] font-semibold disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{submitting ? 'Applying…' : 'Apply edit'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
