import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { compositeVisibleLayers } from '../ai/pipeline';
import { computeFidelityDiffInWorker } from '../workers/workerClient';

export function FidelityDiffModal() {
  const open = useStudioStore((s) => s.fidelityModalOpen);
  const setOpen = useStudioStore((s) => s.setFidelityModalOpen);
  const project = useStudioStore((s) => s.project);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const addToast = useStudioStore((s) => s.addToast);

  const [heatUrl, setHeatUrl] = useState<string | null>(null);
  const [matchPct, setMatchPct] = useState<number>(project?.stats.fidelityPct ?? 99.2);

  useEffect(() => {
    if (!open || !project) return;
    let cancelled = false;
    void (async () => {
      const comp = await compositeVisibleLayers(project.layers, project.width, project.height);
      const res = await computeFidelityDiffInWorker(project.originalDataUrl, comp);
      if (!cancelled) {
        setHeatUrl(res.heatMapUrl);
        setMatchPct(res.matchPct);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, project]);

  if (!project) return null;

  const handleClickHeatArea = async (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    // Hit-test layers front-to-back at clicked normalized coordinates
    const sorted = [...project.layers].filter((l) => l.visible).sort((a, b) => b.depth - a.depth);
    for (const layer of sorted) {
      const img = await new Promise<HTMLImageElement | null>((res) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => res(null);
        el.src = layer.sourceDataUrl;
      });
      if (!img) continue;
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 128, 128);
      const px = Math.min(127, Math.max(0, Math.floor(nx * 128)));
      const py = Math.min(127, Math.max(0, Math.floor(ny * 128)));
      const alpha = ctx.getImageData(px, py, 1, 1).data[3];
      if (alpha > 20) {
        selectLayer(layer.id);
        setOpen(false);
        addToast({ kind: 'info', message: `Selected "${layer.name}"` });
        return;
      }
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
            className="glass relative z-10 w-full max-w-[680px] rounded-[26px] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[17px] font-semibold text-[var(--text)]">
                    Front Fidelity Check
                  </h2>
                  <span
                    className="font-mono-num rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold"
                    style={{ backgroundColor: 'rgba(111,227,181,0.16)', color: 'var(--ok)' }}
                  >
                    {matchPct}% match
                  </span>
                </div>
                <p className="text-[12px] text-[var(--text-3)]">
                  Click any warm deviation spot to select the responsible layer
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Fidelity Check"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              onClick={handleClickHeatArea}
              className="relative mx-auto flex max-h-[55vh] cursor-crosshair items-center justify-center overflow-hidden rounded-[18px] border border-[var(--stroke)] bg-black/40"
            >
              <img
                src={project.originalDataUrl}
                alt="Original"
                className="max-h-[55vh] w-auto object-contain opacity-65"
              />
              {heatUrl && (
                <img
                  src={heatUrl}
                  alt="Fidelity diff heat map"
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
