import { useRef, useState } from 'react';
import { useStudioStore } from '../state/store';
import { clampDepth, sortLayersFrontToBack } from '../utils/frostMath';

export function DepthRail() {
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const updateOptics = useStudioStore((s) => s.updateOptics);
  const autoSpaceDepths = useStudioStore((s) => s.autoSpaceDepths);
  const presentMode = useStudioStore((s) => s.presentMode);
  const recording = useStudioStore((s) => s.recording);
  const addToast = useStudioStore((s) => s.addToast);

  const desktopTrackRef = useRef<HTMLDivElement>(null);
  const tabletTrackRef = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (!project || presentMode || recording) return null;

  const ordered = sortLayersFrontToBack(project.layers);
  const dofEnabled = project.optics.dofEnabled;
  const focalDepth = project.optics.focalDepth;

  const startDotDrag = (
    e: React.PointerEvent,
    layerId: string,
    isHorizontal: boolean
  ) => {
    e.stopPropagation();
    e.preventDefault();
    selectLayer(layerId);

    const layer = project.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked) return;
    if (layer.role === 'background' && !e.shiftKey) return;

    const track = isHorizontal ? tabletTrackRef.current : desktopTrackRef.current;
    if (!track) return;

    const snapshot = project.layers.map((l) => ({ id: l.id, depth: l.depth, role: l.role }));
    const rect = track.getBoundingClientRect();

    const onMove = (m: PointerEvent) => {
      let nextRatio: number;
      if (isHorizontal) {
        nextRatio = (m.clientX - rect.left) / Math.max(1, rect.width);
      } else {
        // Top = NEAR (1.0), Bottom = FAR (0.0)
        nextRatio = 1 - (m.clientY - rect.top) / Math.max(1, rect.height);
      }
      const clamped = clampDepth(nextRatio);

      if (m.shiftKey) {
        const delta = clamped - layer.depth;
        snapshot.forEach((item) => {
          if (item.role !== 'background') {
            updateLayer(item.id, { depth: clampDepth(item.depth + delta) }, false);
          }
        });
      } else if (layer.role !== 'background') {
        updateLayer(layerId, { depth: clamped }, false);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startFocusDrag = (e: React.PointerEvent, isHorizontal: boolean) => {
    e.stopPropagation();
    e.preventDefault();
    const track = isHorizontal ? tabletTrackRef.current : desktopTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();

    const onMove = (m: PointerEvent) => {
      const ratio = isHorizontal
        ? (m.clientX - rect.left) / Math.max(1, rect.width)
        : 1 - (m.clientY - rect.top) / Math.max(1, rect.height);
      updateOptics({ focalDepth: clampDepth(ratio), focalLayerId: null }, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      {/* Desktop Vertical Depth Rail */}
      <aside
        aria-label="Layer Depth Rail"
        className="glass fixed top-1/2 right-4 z-30 hidden h-[56vh] min-h-[340px] max-h-[540px] w-[48px] -translate-y-1/2 flex-col items-center justify-between rounded-full py-4 lg:flex"
      >
        <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[var(--text-3)]">
          NEAR
        </span>

        <div
          ref={desktopTrackRef}
          title="Double-click to auto-space depths · Shift-drag a dot to move all"
          onDoubleClick={() => {
            autoSpaceDepths();
            addToast({ kind: 'info', message: 'Auto-spaced layer depths' });
          }}
          className="relative my-3 w-full flex-1 cursor-pointer"
        >
          {/* 2px center gradient track */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[2px] -translate-x-1/2 rounded-full opacity-55"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.65), rgba(255,255,255,0.12))',
            }}
          />

          {/* DoF Focus bracket [ ] */}
          {dofEnabled && (
            <div
              role="slider"
              aria-label="Focal plane depth"
              aria-valuemin={0}
              aria-valuemax={1}
              aria-valuenow={focalDepth}
              tabIndex={0}
              onPointerDown={(e) => startFocusDrag(e, false)}
              style={{ top: `${(1 - focalDepth) * 100}%` }}
              className="font-mono-num absolute left-1/2 z-10 flex h-6 w-8 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize items-center justify-between text-[13px] font-bold text-[var(--accent)] drop-shadow-[0_0_8px_var(--accent)]"
            >
              <span>[</span>
              <span>]</span>
            </div>
          )}

          {/* Glowing layer dots */}
          {ordered.map((layer, idx) => {
            const topPct = (1 - layer.depth) * 100;
            const isSel = layer.id === selectedLayerId;
            const isHovered = layer.id === hoveredId;

            return (
              <div
                key={layer.id}
                style={{ top: `${topPct}%` }}
                className="absolute left-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
              >
                <button
                  type="button"
                  aria-label={`${layer.name} depth ${layer.depth.toFixed(2)}`}
                  onMouseEnter={() => setHoveredId(layer.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onPointerDown={(e) => startDotDrag(e, layer.id, false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectLayer(layer.id);
                  }}
                  style={{
                    backgroundColor: layer.tagColor,
                    boxShadow: isSel
                      ? `0 0 14px ${layer.tagColor}`
                      : `0 0 8px ${layer.tagColor}88`,
                    opacity: layer.visible ? 1 : 0.35,
                  }}
                  className={`block rounded-full transition-transform ${
                    isSel
                      ? 'h-3.5 w-3.5 ring-2 ring-white scale-110'
                      : 'h-2.5 w-2.5 hover:scale-125'
                  }`}
                />

                {/* L# colored badge to the left of selected dot */}
                {isSel && (
                  <span
                    style={{ backgroundColor: layer.tagColor, color: '#0C0D12' }}
                    className="font-mono-num pointer-events-none absolute top-1/2 right-6 -translate-y-1/2 rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold shadow-md"
                  >
                    L{idx + 1}
                  </span>
                )}

                {/* Hover layer name pill */}
                {isHovered && !isSel && (
                  <span className="glass pointer-events-none absolute top-1/2 right-7 -translate-y-1/2 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--text)]">
                    {layer.name}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[var(--text-3)]">
          FAR
        </span>
      </aside>

      {/* Tablet Horizontal Depth Rail (md .. < lg) */}
      <aside
        aria-label="Horizontal Layer Depth Rail"
        className="glass fixed bottom-[86px] left-[calc(50%+178px)] z-30 hidden h-9 w-[280px] -translate-x-1/2 items-center gap-3 rounded-full px-4 md:flex lg:hidden"
      >
        <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[var(--text-3)]">
          FAR
        </span>
        <div
          ref={tabletTrackRef}
          onDoubleClick={() => {
            autoSpaceDepths();
            addToast({ kind: 'info', message: 'Auto-spaced layer depths' });
          }}
          className="relative h-full flex-1 cursor-pointer"
        >
          <div className="pointer-events-none absolute top-1/2 right-0 left-0 h-[2px] -translate-y-1/2 rounded-full bg-white/30" />
          {ordered.map((layer) => {
            const leftPct = layer.depth * 100;
            const isSel = layer.id === selectedLayerId;
            return (
              <button
                key={layer.id}
                type="button"
                aria-label={`${layer.name} depth ${layer.depth.toFixed(2)}`}
                onPointerDown={(e) => startDotDrag(e, layer.id, true)}
                onClick={(e) => {
                  e.stopPropagation();
                  selectLayer(layer.id);
                }}
                style={{
                  left: `${leftPct}%`,
                  backgroundColor: layer.tagColor,
                  boxShadow: isSel ? `0 0 10px ${layer.tagColor}` : undefined,
                }}
                className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isSel ? 'h-3 w-3 ring-2 ring-white' : 'h-2.5 w-2.5'
                }`}
              />
            );
          })}
        </div>
        <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[var(--text-3)]">
          NEAR
        </span>
      </aside>
    </>
  );
}
