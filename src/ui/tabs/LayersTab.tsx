import { useState } from 'react';
import { motion, Reorder } from 'motion/react';
import {
  ArrowDownUp,
  Eye,
  EyeOff,
  Lock,
  MoreHorizontal,
  Plus,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { ScrubField } from '../ScrubField';
import { Keycap } from '../Keycap';
import { formatBytesCompact, sortLayersFrontToBack } from '../../utils/frostMath';
import { createDefaultTextSpec, renderTextLayerToDataUrl } from '../../utils/textLayer';
import { createDefaultLayer } from '../../utils/frostMath';
import type { BlendMode, Layer } from '../../types/frost';

export function LayersTab() {
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const reorderLayers = useStudioStore((s) => s.reorderLayers);
  const toggleLayerVisibility = useStudioStore((s) => s.toggleLayerVisibility);
  const toggleLayerSolo = useStudioStore((s) => s.toggleLayerSolo);
  const toggleLayerLock = useStudioStore((s) => s.toggleLayerLock);
  const duplicateLayer = useStudioStore((s) => s.duplicateLayer);
  const mergeLayerDown = useStudioStore((s) => s.mergeLayerDown);
  const deleteLayer = useStudioStore((s) => s.deleteLayer);
  const autoSpaceDepths = useStudioStore((s) => s.autoSpaceDepths);
  const resetDepths = useStudioStore((s) => s.resetDepths);
  const addLayer = useStudioStore((s) => s.addLayer);
  const proMode = useStudioStore((s) => s.settings.proMode);
  const showTipCard = useStudioStore((s) => s.showTipCard);
  const dismissTipCard = useStudioStore((s) => s.dismissTipCard);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setFidelityModalOpen = useStudioStore((s) => s.setFidelityModalOpen);
  const setPartsModalOpen = useStudioStore((s) => s.setPartsModalOpen);
  const addToast = useStudioStore((s) => s.addToast);

  const [menuLayerId, setMenuLayerId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  if (!project) return null;

  const ordered = sortLayersFrontToBack(project.layers);

  const handleReorder = (nextOrder: Layer[]) => {
    // Find moved layer index vs current ordered index
    const bgIndex = nextOrder.findIndex((l) => l.role === 'background');
    if (bgIndex >= 0 && bgIndex !== nextOrder.length - 1) return;
    for (let i = 0; i < nextOrder.length; i++) {
      if (nextOrder[i].id !== ordered[i]?.id) {
        const from = ordered.findIndex((l) => l.id === nextOrder[i].id);
        if (from >= 0) {
          reorderLayers(from, i);
        }
        break;
      }
    }
  };

  const handleQuickAddText = () => {
    const spec = createDefaultTextSpec('LAYER');
    const url = renderTextLayerToDataUrl(spec, project.width, project.height);
    const layer = {
      ...createDefaultLayer({
        id: `txt-${Date.now()}`,
        name: 'Headline Text',
        role: 'text' as const,
        depth: 0.45,
        sourceDataUrl: url,
        scale: 1.0,
      }),
      text: spec,
    };
    addLayer(layer);
    setAddMenuOpen(false);
    setActiveTab('compose');
  };

  const handleDownloadLayerPng = (layer: Layer) => {
    const a = document.createElement('a');
    a.href = layer.sourceDataUrl;
    a.download = `${layer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-1">
        <div className="flex items-center gap-2">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">
            Layers
          </h2>
          <span className="font-mono-num rounded-full bg-[var(--glass-in)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
            {ordered.length}
          </span>
        </div>

        <div className="relative flex items-center gap-1">
          <button
            type="button"
            title="Auto-space depths evenly"
            onClick={() => {
              autoSpaceDepths();
              addToast({ kind: 'info', message: 'Auto-spaced depths' });
            }}
            className="frost-interactive flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
          >
            <ArrowDownUp className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            title="Reset depths to detected values"
            onClick={() => {
              resetDepths();
              addToast({ kind: 'info', message: 'Reset depths' });
            }}
            className="frost-interactive flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          {proMode && (
            <button
              type="button"
              title="Add Text, Logo, or AI element"
              onClick={() => setAddMenuOpen((o) => !o)}
              className="frost-interactive flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          )}

          {addMenuOpen && (
            <div className="glass absolute top-8 right-0 z-40 w-44 rounded-[14px] p-1 shadow-xl">
              <button
                type="button"
                onClick={handleQuickAddText}
                className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                Text behind subject
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setActiveTab('compose');
                }}
                className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                Image / Logo layer
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setActiveTab('compose');
                }}
                className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                AI element…
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="px-4 pb-2 text-[12px] text-[var(--text-3)]">
        Front to back · drag to reorder
      </p>

      {/* Scrollable Layer List */}
      <div className="slab-scroll slab-scroll-mask flex-1 overflow-y-auto px-3 pt-1 pb-4">
        <Reorder.Group
          axis="y"
          values={ordered}
          onReorder={handleReorder}
          className="space-y-1.5"
        >
          {ordered.map((layer) => {
            const isSel = layer.id === selectedLayerId;
            const isBg = layer.role === 'background';
            const isRenaming = renamingId === layer.id;

            return (
              <Reorder.Item
                key={layer.id}
                value={layer}
                dragListener={!isBg && !layer.locked && !isRenaming}
                layout
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                onClick={() => selectLayer(layer.id)}
                className={`group relative rounded-[16px] px-2.5 py-2 transition-colors ${
                  isSel
                    ? 'glass-selected'
                    : 'hover:bg-[var(--glass-in)] border border-transparent'
                }`}
              >
                {/* Row main line */}
                <div className="flex items-center gap-2.5">
                  {/* 42x30 checkerboard thumbnail with identity color ring */}
                  <div
                    style={{
                      borderColor: layer.tagColor,
                      boxShadow: `0 0 10px ${layer.tagColor}55`,
                    }}
                    className="checkerboard-bg relative h-[30px] w-[42px] shrink-0 overflow-hidden rounded-[9px] border-[1.5px]"
                  >
                    <img
                      src={layer.sourceDataUrl}
                      alt={layer.name}
                      className="h-full w-full object-contain"
                      style={{ opacity: layer.visible ? 1 : 0.35 }}
                    />
                  </div>

                  {/* Name & mono meta */}
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={draftName}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => {
                          if (draftName.trim()) {
                            updateLayer(layer.id, { name: draftName.trim() });
                          }
                          setRenamingId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            if (draftName.trim()) {
                              updateLayer(layer.id, { name: draftName.trim() });
                            }
                            setRenamingId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingId(null);
                          }
                        }}
                        className="w-full rounded bg-[var(--glass-in)] px-1.5 py-0.5 text-[12.5px] font-medium text-[var(--text)] outline-none"
                      />
                    ) : (
                      <div
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setDraftName(layer.name);
                          setRenamingId(layer.id);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <span
                          className={`truncate text-[13px] font-medium ${
                            layer.visible ? 'text-[var(--text)]' : 'text-[var(--text-3)] line-through'
                          }`}
                        >
                          {layer.name}
                        </span>
                        {layer.role === 'text' && (
                          <span className="font-mono-num shrink-0 rounded bg-[var(--glass-in)] px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[var(--text-2)]">
                            TEXT
                          </span>
                        )}
                      </div>
                    )}
                    <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-3)]">
                      Z {layer.depth.toFixed(2)} · {formatBytesCompact(layer.byteSize)}
                      {layer.blend !== 'normal' ? ` · ${layer.blend}` : ''}
                    </div>
                  </div>

                  {/* Hover / Selected actions (hidden eyes always visible) */}
                  <div
                    className={`flex items-center gap-0.5 ${
                      isSel || !layer.visible || layer.locked
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                    } transition-opacity`}
                  >
                    <button
                      type="button"
                      title={layer.visible ? 'Hide layer (H) · Alt+click to solo' : 'Show layer (H)'}
                      aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.altKey) {
                          toggleLayerSolo(layer.id);
                        } else {
                          toggleLayerVisibility(layer.id);
                        }
                      }}
                      className={`flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--glass-2)] ${
                        !layer.visible ? 'text-[var(--warn)]' : 'text-[var(--text-2)]'
                      }`}
                    >
                      {layer.visible ? (
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.6} />
                      )}
                    </button>

                    {(isSel || layer.locked) && (
                      <button
                        type="button"
                        title={layer.locked ? 'Unlock layer (L)' : 'Lock layer (L)'}
                        aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLayerLock(layer.id);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
                      >
                        {layer.locked ? (
                          <Lock className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                        ) : (
                          <Unlock className="h-3.5 w-3.5" strokeWidth={1.6} />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      title="Layer actions"
                      aria-label="Layer actions"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuLayerId(menuLayerId === layer.id ? null : layer.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>

                {/* Context menu for row */}
                {menuLayerId === layer.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="glass absolute top-11 right-2 z-50 w-44 rounded-[14px] p-1 shadow-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectLayer(layer.id);
                        setPartsModalOpen(true);
                        setMenuLayerId(null);
                      }}
                      className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--glass-2)]"
                    >
                      Edit sections &amp; parts…
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleLayerSolo(layer.id);
                        setMenuLayerId(null);
                      }}
                      className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
                    >
                      {layer.solo ? 'Unsolo layer' : 'Solo layer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        duplicateLayer(layer.id);
                        setMenuLayerId(null);
                      }}
                      className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
                    >
                      Duplicate
                    </button>
                    {!isBg && (
                      <button
                        type="button"
                        onClick={() => {
                          mergeLayerDown(layer.id);
                          setMenuLayerId(null);
                        }}
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
                      >
                        Merge down
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        handleDownloadLayerPng(layer);
                        setMenuLayerId(null);
                      }}
                      className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
                    >
                      Download PNG
                    </button>
                    {!isBg && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuLayerId(null);
                          deleteLayer(layer.id);
                        }}
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-left text-[12px] text-[var(--err)] hover:bg-[var(--glass-2)]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}

                {/* Expanded stacked ScrubFields on selected row */}
                {isSel && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                    className="mt-2.5 space-y-2 overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="grid grid-cols-3 gap-1.5">
                      <ScrubField
                        variant="stacked"
                        label="Depth"
                        min={0}
                        max={1}
                        step={0.01}
                        value={layer.depth}
                        defaultValue={layer.initialDepth}
                        disabled={isBg || layer.locked}
                        hint="Z depth (0 = back, 1 = front)"
                        onChange={(depth) => updateLayer(layer.id, { depth }, false)}
                      />
                      <ScrubField
                        variant="stacked"
                        label="Opacity"
                        min={0}
                        max={100}
                        step={1}
                        value={Math.round(layer.opacity * 100)}
                        defaultValue={100}
                        unit="%"
                        disabled={layer.locked}
                        hint="Layer opacity"
                        onChange={(v) => updateLayer(layer.id, { opacity: v / 100 }, false)}
                      />
                      <ScrubField
                        variant="stacked"
                        label="Scale"
                        min={0.5}
                        max={1.6}
                        step={0.01}
                        value={layer.scale}
                        defaultValue={isBg ? 1.04 : 1.0}
                        unit="×"
                        disabled={layer.locked}
                        hint="Scale / overscan multiplier"
                        onChange={(scale) => updateLayer(layer.id, { scale }, false)}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="flex flex-col justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-2">
                        <span className="text-[11px] font-medium text-[var(--text-2)]">
                          Blend
                        </span>
                        <select
                          aria-label="Layer blend mode"
                          value={layer.blend}
                          disabled={layer.locked}
                          onChange={(e) =>
                            updateLayer(layer.id, { blend: e.target.value as BlendMode })
                          }
                          className="mt-0.5 w-full bg-transparent text-[12px] font-semibold capitalize text-[var(--text)] outline-none"
                        >
                          <option value="normal" className="bg-[#16171c]">Normal</option>
                          <option value="multiply" className="bg-[#16171c]">Multiply</option>
                          <option value="screen" className="bg-[#16171c]">Screen</option>
                          <option value="overlay" className="bg-[#16171c]">Overlay</option>
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={layer.locked}
                        onClick={() => {
                          selectLayer(layer.id);
                          setPartsModalOpen(true);
                        }}
                        className="frost-interactive flex flex-col items-start justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-2 text-left hover:border-[var(--accent)]/45 hover:bg-[var(--glass-2)] disabled:opacity-45"
                      >
                        <span className="flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                          <ScanSearch className="h-3 w-3" />
                          <span>Sections</span>
                        </span>
                        <span className="mt-0.5 text-[12px] font-semibold text-[var(--text)]">
                          Parts &amp; Color
                        </span>
                      </button>
                    </div>

                    {proMode && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <ScrubField
                          variant="stacked"
                          label="X"
                          min={-0.5}
                          max={0.5}
                          step={0.01}
                          value={layer.offset.x}
                          defaultValue={0}
                          disabled={layer.locked}
                          hint="Horizontal offset"
                          onChange={(x) =>
                            updateLayer(layer.id, { offset: { ...layer.offset, x } }, false)
                          }
                        />
                        <ScrubField
                          variant="stacked"
                          label="Y"
                          min={-0.5}
                          max={0.5}
                          step={0.01}
                          value={layer.offset.y}
                          defaultValue={0}
                          disabled={layer.locked}
                          hint="Vertical offset"
                          onChange={(y) =>
                            updateLayer(layer.id, { offset: { ...layer.offset, y } }, false)
                          }
                        />
                      </div>
                    )}
                  </motion.div>
                )}
              </Reorder.Item>
            );
          })}
        </Reorder.Group>

        {/* One-time friendly Tip card */}
        {showTipCard && (
          <div className="glass-inner relative mt-4 rounded-[16px] p-3 text-[12px] leading-relaxed text-[var(--text-2)]">
            <button
              type="button"
              aria-label="Dismiss tip"
              onClick={dismissTipCard}
              className="absolute top-2.5 right-2.5 text-[var(--text-3)] hover:text-[var(--text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <div className="flex items-start gap-2.5 pr-4">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
              <p>
                <strong className="text-[var(--text)]">Tip:</strong> drag the glowing dots on the
                depth rail to push layers nearer or farther. Press <Keycap>Space</Keycap> to flip
                views.
              </p>
            </div>
          </div>
        )}

        {/* Bottom mono status line + fidelity trigger */}
        <button
          type="button"
          onClick={() => setFidelityModalOpen(true)}
          title="Open Front Fidelity Diff inspector"
          className="font-mono-num mt-4 flex w-full items-center gap-1.5 px-1 text-[11px] text-[var(--text-3)] hover:text-[var(--text)] transition-colors"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: 'var(--ok)' }}
          />
          <span className="capitalize">{project.stats.quality}</span>
          <span>·</span>
          <span>{project.stats.apiCalls} calls</span>
          <span>·</span>
          <span>{project.stats.durationSec} s</span>
          <span>·</span>
          <span style={{ color: 'var(--ok)' }}>{project.stats.fidelityPct}% match</span>
        </button>
      </div>
    </div>
  );
}
