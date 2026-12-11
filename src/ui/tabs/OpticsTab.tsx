import { useRef, useState } from 'react';
import { Pipette, Sparkles, Wand2 } from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { ScrubField } from '../ScrubField';
import { processLayerEdgesInWorker } from '../../workers/workerClient';
import type { LayerEdges, LayerGrade } from '../../types/frost';

export function OpticsTab() {
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const updateOptics = useStudioStore((s) => s.updateOptics);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const addToast = useStudioStore((s) => s.addToast);

  const [rackRunning, setRackRunning] = useState(false);
  const [processingEdges, setProcessingEdges] = useState(false);
  const rackTimerRef = useRef<number | null>(null);

  if (!project) return null;

  const { optics } = project;
  const selected = project.layers.find((l) => l.id === selectedLayerId) ?? project.layers[0];

  const handleRackFocus = () => {
    if (rackRunning) {
      if (rackTimerRef.current) cancelAnimationFrame(rackTimerRef.current);
      setRackRunning(false);
      return;
    }
    updateOptics({ dofEnabled: true });
    setRackRunning(true);
    const start = performance.now();
    const duration = 2600;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const depth = Number((1 - t).toFixed(3));
      updateOptics({ focalDepth: depth }, false);
      if (t < 1) {
        rackTimerRef.current = requestAnimationFrame(step);
      } else {
        setRackRunning(false);
      }
    };
    rackTimerRef.current = requestAnimationFrame(step);
  };

  const applyGrade = (patch: Partial<LayerGrade>) => {
    if (!selected) return;
    updateLayer(selected.id, { grade: { ...selected.grade, ...patch } }, false);
  };

  const handleMatchToBackground = () => {
    if (!selected) return;
    applyGrade({
      warmth: project.optics.hazeDensity > 0 ? 0.12 : 0.06,
      saturation: -0.05,
      contrast: -0.04,
      exposure: 0.03,
    });
    addToast({ kind: 'ok', message: `Matched "${selected.name}" color grade to backdrop` });
  };

  const applyEdgeOps = async (patch: Partial<LayerEdges>) => {
    if (!selected) return;
    const nextEdges: LayerEdges = { ...selected.edges, ...patch };
    const raw = selected.rawSourceDataUrl || selected.sourceDataUrl;
    updateLayer(selected.id, { edges: nextEdges, rawSourceDataUrl: raw }, false);

    setProcessingEdges(true);
    try {
      const processedUrl = await processLayerEdgesInWorker(raw, nextEdges);
      updateLayer(selected.id, { sourceDataUrl: processedUrl }, false);
    } catch (err) {
      addToast({ kind: 'err', message: 'Edge processing failed', detail: (err as Error).message });
    } finally {
      setProcessingEdges(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">Optics</h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          Depth of field, atmosphere haze, color grade & edges
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-5 overflow-y-auto px-4 pt-3 pb-6">
        {/* Depth of field */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Depth of field</h3>
            <button
              type="button"
              onClick={() => updateOptics({ dofEnabled: !optics.dofEnabled })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                optics.dofEnabled
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {optics.dofEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-1.5">
            <span className="text-[12px] text-[var(--text-2)]">Focus on</span>
            <select
              value={optics.focalLayerId ?? ''}
              onChange={(e) => {
                const l = project.layers.find((item) => item.id === e.target.value);
                if (l) updateOptics({ focalLayerId: l.id, focalDepth: l.depth, dofEnabled: true });
              }}
              className="max-w-[160px] bg-transparent text-right text-[12px] font-medium text-[var(--text)] outline-none"
            >
              <option value="" className="bg-[#16171c]">Custom plane</option>
              {project.layers.map((l) => (
                <option key={l.id} value={l.id} className="bg-[#16171c]">
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <ScrubField
            label="Aperture"
            min={0.05}
            max={1}
            step={0.05}
            value={optics.aperture}
            defaultValue={0.35}
            hint="Bokeh blur strength outside the focal plane"
            onChange={(aperture) => updateOptics({ aperture }, false)}
          />

          <button
            type="button"
            onClick={handleRackFocus}
            className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            {rackRunning ? 'Stop Rack Focus' : 'Preview Rack Focus sweep'}
          </button>
        </section>

        {/* Atmosphere Haze */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Atmosphere haze</h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                title="Pick haze tint from scene palette"
                onClick={() => {
                  const next = project.palette[0] || '#AFC0FF';
                  updateOptics({ hazeColor: next });
                }}
                className="text-[var(--text-2)] hover:text-[var(--accent)]"
              >
                <Pipette className="h-3.5 w-3.5" />
              </button>
              <input
                type="color"
                value={optics.hazeColor}
                onChange={(e) => updateOptics({ hazeColor: e.target.value })}
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent"
              />
            </div>
          </div>
          <ScrubField
            label="Density"
            min={0}
            max={0.85}
            step={0.02}
            value={optics.hazeDensity}
            defaultValue={0.14}
            onChange={(hazeDensity) => updateOptics({ hazeDensity }, false)}
          />
          <ScrubField
            label="Falloff"
            min={0.5}
            max={3.0}
            step={0.1}
            value={optics.hazeFalloff}
            defaultValue={1.4}
            onChange={(hazeFalloff) => updateOptics({ hazeFalloff }, false)}
          />
        </section>

        {/* Relief */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">3D Relief</h3>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">
              {project.depthMapDataUrl ? 'Depth map ready' : 'Needs AI depth map'}
            </span>
          </div>
          <ScrubField
            label="Displacement"
            min={0}
            max={0.5}
            step={0.02}
            value={optics.reliefStrength}
            defaultValue={0}
            disabled={!project.depthMapDataUrl}
            onChange={(reliefStrength) => updateOptics({ reliefStrength }, false)}
          />
        </section>

        {/* Per-layer Color Grade */}
        {selected && (
          <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="truncate text-[12.5px] font-medium text-[var(--text-2)]">
                Color · {selected.name}
              </h3>
              <button
                type="button"
                onClick={handleMatchToBackground}
                className="flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                <Sparkles className="h-3 w-3" />
                <span>Match to background</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <ScrubField
                variant="stacked"
                label="Exposure"
                min={-1}
                max={1}
                step={0.02}
                value={selected.grade.exposure}
                defaultValue={0}
                onChange={(exposure) => applyGrade({ exposure })}
              />
              <ScrubField
                variant="stacked"
                label="Warmth"
                min={-1}
                max={1}
                step={0.02}
                value={selected.grade.warmth}
                defaultValue={0}
                onChange={(warmth) => applyGrade({ warmth })}
              />
              <ScrubField
                variant="stacked"
                label="Saturation"
                min={-1}
                max={1}
                step={0.02}
                value={selected.grade.saturation}
                defaultValue={0}
                onChange={(saturation) => applyGrade({ saturation })}
              />
              <ScrubField
                variant="stacked"
                label="Contrast"
                min={-1}
                max={1}
                step={0.02}
                value={selected.grade.contrast}
                defaultValue={0}
                onChange={(contrast) => applyGrade({ contrast })}
              />
            </div>
          </section>
        )}

        {/* Non-destructive Edge ops */}
        {selected && selected.role !== 'background' && (
          <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-2)]">
                <Wand2 className="h-3.5 w-3.5" />
                <span>Edges · {selected.name}</span>
              </h3>
              {processingEdges && (
                <span className="font-mono-num text-[10.5px] text-[var(--accent)]">
                  Processing…
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <ScrubField
                variant="stacked"
                label="Feather"
                min={0}
                max={12}
                step={0.5}
                value={selected.edges.feather}
                defaultValue={0}
                unit="px"
                onChange={(feather) => void applyEdgeOps({ feather })}
              />
              <ScrubField
                variant="stacked"
                label="Choke"
                min={-6}
                max={6}
                step={1}
                value={selected.edges.choke}
                defaultValue={0}
                unit="px"
                onChange={(choke) => void applyEdgeOps({ choke })}
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => void applyEdgeOps({ defringe: !selected.edges.defringe })}
                className={`rounded-[10px] border border-[var(--stroke)] py-1.5 text-[11.5px] font-medium ${
                  selected.edges.defringe
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                }`}
              >
                Defringe
              </button>
              <button
                type="button"
                onClick={() => void applyEdgeOps({ cleanSpill: !selected.edges.cleanSpill })}
                className={`rounded-[10px] border border-[var(--stroke)] py-1.5 text-[11.5px] font-medium ${
                  selected.edges.cleanSpill
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                }`}
              >
                Clean spill
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
