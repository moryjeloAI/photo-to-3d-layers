import { useState, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Check, ChevronLeft, Layers, Loader2, Sparkles, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { Rail } from './Rail';
import { LayersTab } from './tabs/LayersTab';
import { SceneTab } from './tabs/SceneTab';
import { ExportTab } from './tabs/ExportTab';
import { ComposeTab } from './tabs/ComposeTab';
import { OpticsTab } from './tabs/OpticsTab';
import { AILabTab } from './tabs/AILabTab';
import { SettingsTab } from './tabs/SettingsTab';
import { withApiKey } from '../ai/apiKey';
import { runDecompositionPipeline } from '../ai/pipeline';
import type { PendingUpload } from '../types/frost';

export function Slab({ onTriggerFilePicker }: { onTriggerFilePicker: () => void }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const project = useStudioStore((s) => s.project);
  const activeTab = useStudioStore((s) => s.activeTab);
  const slabCollapsed = useStudioStore((s) => s.settings.slabCollapsed);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const presentMode = useStudioStore((s) => s.presentMode);
  const pendingUpload = useStudioStore((s) => s.pendingUpload);
  const setPendingUpload = useStudioStore((s) => s.setPendingUpload);
  const processing = useStudioStore((s) => s.processing);
  const setProcessing = useStudioStore((s) => s.setProcessing);

  const abortRef = useRef<AbortController | null>(null);
  const lastUploadRef = useRef<PendingUpload | null>(null);

  if (presentMode) return null;

  const startDecomposition = (targetUpload: PendingUpload | null = pendingUpload) => {
    if (!targetUpload) return;
    lastUploadRef.current = targetUpload;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    void runDecompositionPipeline(targetUpload, ctrl.signal);
  };

  const renderPanelContent = () => {
    if (pendingUpload) {
      const layerCountNum = pendingUpload.layerCount === 'auto' ? 5 : pendingUpload.layerCount;
      const estCalls =
        pendingUpload.quality === 'fast' ? layerCountNum + 2 : layerCountNum * 2 + 1;

      return (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-4 pt-4 pb-1">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Decompose</h2>
            <button
              type="button"
              onClick={() => setPendingUpload(null)}
              className="text-[var(--text-3)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="px-4 text-[12px] text-[var(--text-3)]">
            Prepare depth layers & clean background plates
          </p>

          <div className="slab-scroll flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-6">
            <div className="glass-inner overflow-hidden rounded-[16px] p-2">
              <img
                src={pendingUpload.dataUrl}
                alt={pendingUpload.fileName}
                className="max-h-36 w-full rounded-[10px] object-contain"
              />
              <div className="mt-2 flex items-center justify-between px-1 text-[11.5px]">
                <span className="truncate font-medium text-[var(--text)]">
                  {pendingUpload.fileName}
                </span>
                <span className="font-mono-num shrink-0 text-[var(--text-3)]">
                  {pendingUpload.width}×{pendingUpload.height}
                </span>
              </div>
              {pendingUpload.isPanoramaDetected && (
                <div className="mt-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-center text-[11px] font-medium text-[var(--accent)]">
                  Looks like a 360° panorama (2:1)
                </div>
              )}
            </div>

            {/* Projection */}
            <div>
              <span className="mb-1 block text-[12px] font-medium text-[var(--text-2)]">
                Projection
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
                {(['auto', 'flat', 'equirectangular'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPendingUpload({ ...pendingUpload, projection: p })}
                    className={`rounded-[8px] py-1.5 text-[11px] capitalize ${
                      pendingUpload.projection === p
                        ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                        : 'text-[var(--text-3)]'
                    }`}
                  >
                    {p === 'equirectangular' ? '360°' : p}
                  </button>
                ))}
              </div>
            </div>

            {/* Layer count */}
            <div>
              <span className="mb-1 block text-[12px] font-medium text-[var(--text-2)]">
                Layers
              </span>
              <div className="grid grid-cols-5 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
                {(['auto', 3, 4, 5, 6] as const).map((n) => (
                  <button
                    key={String(n)}
                    type="button"
                    onClick={() => setPendingUpload({ ...pendingUpload, layerCount: n })}
                    className={`font-mono-num rounded-[8px] py-1.5 text-[11px] capitalize ${
                      pendingUpload.layerCount === n
                        ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                        : 'text-[var(--text-3)]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Quality */}
            <div>
              <span className="mb-1 block text-[12px] font-medium text-[var(--text-2)]">
                Quality
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'fast', title: 'Fast', desc: '1 clean plate (BG)' },
                    { id: 'studio', title: 'Studio', desc: 'Clean plate per layer' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setPendingUpload({ ...pendingUpload, quality: q.id })}
                    className={`rounded-[14px] border p-2.5 text-left ${
                      pendingUpload.quality === q.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--stroke)] bg-[var(--glass-in)]'
                    }`}
                  >
                    <div className="text-[12.5px] font-semibold text-[var(--text)]">{q.title}</div>
                    <div className="text-[11px] text-[var(--text-3)]">{q.desc}</div>
                  </button>
                ))}
              </div>
              <div className="font-mono-num mt-1.5 text-right text-[11px] text-[var(--text-3)]">
                Est. ~{estCalls} API calls
              </div>
            </div>

            {/* Focus hint */}
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[var(--text-2)]">
                Focus hint (optional)
              </label>
              <input
                value={pendingUpload.focusHint}
                onChange={(e) => setPendingUpload({ ...pendingUpload, focusHint: e.target.value })}
                placeholder="What matters most? e.g. the van"
                className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => withApiKey(() => startDecomposition(pendingUpload))}
              style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
              className="flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-semibold shadow-lg transition-transform active:scale-95"
            >
              <Sparkles className="h-4 w-4" />
              <span>Explode image</span>
            </button>
          </div>
        </div>
      );
    }

    if (processing.active) {
      return (
        <div className="flex h-full flex-col">
          <div className="px-4 pt-4 pb-1">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Decomposing</h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
              Analyzing scene depth and isolating layers…
            </p>
          </div>

          <div className="flex-1 space-y-2.5 px-4 pt-4">
            {processing.steps.map((st) => (
              <div
                key={st.id}
                className="glass-inner flex items-center justify-between rounded-[14px] px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {st.status === 'done' ? (
                    <Check className="h-4 w-4 shrink-0 text-[var(--ok)]" />
                  ) : st.status === 'active' ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]" />
                  ) : st.status === 'error' ? (
                    <AlertCircle className="h-4 w-4 shrink-0 text-[var(--err)]" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--text-3)]/40" />
                  )}
                  <span
                    className={`truncate text-[12.5px] ${
                      st.status === 'pending' ? 'text-[var(--text-3)]' : 'text-[var(--text)]'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
                {st.progress && (
                  <span className="font-mono-num shrink-0 text-[11px] text-[var(--text-2)]">
                    {st.progress}
                  </span>
                )}
              </div>
            ))}

            {processing.canRetryStepId && (
              <div className="space-y-2 rounded-[14px] border border-[var(--err)]/40 bg-[var(--err)]/10 p-3 text-[12px] text-[var(--err)]">
                <p className="font-medium">
                  {processing.steps.find((s) => s.status === 'error')?.errorMsg ||
                    'A step encountered an error. Finished layers remain loaded.'}
                </p>
                <div className="flex gap-2">
                  {lastUploadRef.current && (
                    <button
                      type="button"
                      onClick={() => withApiKey(() => startDecomposition(lastUploadRef.current))}
                      style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                      className="flex-1 rounded-full py-1.5 text-[11.5px] font-semibold"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setProcessing({ active: false, canRetryStepId: undefined })}
                    className="flex-1 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setProcessing({ active: false, canRetryStepId: undefined });
              }}
              className="mt-4 w-full rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12.5px] font-medium text-[var(--text)] hover:bg-[var(--glass-2)]"
            >
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (!project && activeTab !== 'settings') {
      return (
        <div className="flex h-full flex-col items-center justify-center p-6 text-center">
          <p className="text-[13px] font-medium text-[var(--text-2)]">No active scene</p>
          <p className="mt-1 text-[12px] text-[var(--text-3)]">
            Drop an image or pick a sample on the canvas to inspect layers.
          </p>
        </div>
      );
    }

    switch (activeTab) {
      case 'layers':
        return <LayersTab />;
      case 'scene':
        return <SceneTab />;
      case 'export':
        return <ExportTab />;
      case 'compose':
        return <ComposeTab />;
      case 'optics':
        return <OpticsTab />;
      case 'aiLab':
        return <AILabTab />;
      case 'settings':
        return <SettingsTab />;
    }
  };

  const expandedWidth = 'var(--slab-width)';
  const sheetVisible = mobileOpen || Boolean(pendingUpload) || processing.active;

  return (
    <>
      <motion.aside
        initial={{ opacity: 0, y: 8, filter: 'blur(8px)' }}
        animate={{
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          width: slabCollapsed ? 60 : expandedWidth,
        }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        className="glass fixed top-[74px] bottom-4 left-4 z-30 hidden overflow-hidden rounded-[26px] md:flex"
      >
        <Rail onTriggerFilePicker={onTriggerFilePicker} />

        {!slabCollapsed && (
          <div className="relative flex min-w-0 flex-1 flex-col">
            {/* Collapse toggle button */}
            <button
              type="button"
              title="Collapse side panel (⌘B)"
              aria-label="Collapse side panel"
              onClick={() => updateSettings({ slabCollapsed: true })}
              className="absolute top-3.5 right-2.5 z-20 hidden h-6 w-6 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--glass-2)] hover:text-[var(--text)] lg:flex"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <AnimatePresence mode="wait">
              <motion.div
                key={pendingUpload ? 'pending' : processing.active ? 'proc' : activeTab}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6 }}
                transition={{ duration: 0.16 }}
                className="h-full w-full"
              >
                {renderPanelContent()}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </motion.aside>

      {/* Mobile trigger pill & bottom sheet (< md) */}
      <div className="md:hidden">
        {!sheetVisible && project && (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="glass fixed bottom-[72px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-[var(--text)] shadow-lg"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Layers ({project.layers.length})</span>
          </button>
        )}

        <AnimatePresence>
          {sheetVisible && (
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="glass fixed inset-x-2 bottom-2 z-40 flex h-[68vh] overflow-hidden rounded-[24px] shadow-2xl"
            >
              <Rail onTriggerFilePicker={onTriggerFilePicker} />
              <div className="relative flex min-w-0 flex-1 flex-col">
                <button
                  type="button"
                  aria-label="Close mobile sheet"
                  onClick={() => setMobileOpen(false)}
                  className="absolute top-3 right-3 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[var(--glass-in)] text-[var(--text-2)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                {renderPanelContent()}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
