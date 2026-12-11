import { useState } from 'react';
import { Clipboard, Link2, Sparkles, Upload, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { fileToPendingUpload, urlToPendingUpload } from '../ai/pipeline';
import { importLxsProject } from '../export/lxs';
import { buildLastLetterWideSample } from '../samples/lastLetterWide';
import { buildDesertCamperSample } from '../samples/desertCamper';
import { buildNightCanyon360Sample } from '../samples/nightCanyon360';
import { Keycap } from './Keycap';

export function EmptyDropCard({ onTriggerFilePicker }: { onTriggerFilePicker: () => void }) {
  const project = useStudioStore((s) => s.project);
  const pendingUpload = useStudioStore((s) => s.pendingUpload);
  const uploadModalOpen = useStudioStore((s) => s.uploadModalOpen);
  const setUploadModalOpen = useStudioStore((s) => s.setUploadModalOpen);
  const setPendingUpload = useStudioStore((s) => s.setPendingUpload);
  const loadProject = useStudioStore((s) => s.loadProject);
  const addToast = useStudioStore((s) => s.addToast);

  const [dragOver, setDragOver] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlVal, setUrlVal] = useState('');

  const isOverlayModal = Boolean(project) && uploadModalOpen && !pendingUpload;
  const isEmptyState = !project && !pendingUpload;

  if (!isOverlayModal && !isEmptyState) return null;

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.lxs')) {
        const proj = await importLxsProject(file);
        loadProject(proj);
        addToast({ kind: 'ok', message: `Opened ${proj.name}` });
        return;
      }
      const pending = await fileToPendingUpload(file);
      setPendingUpload(pending);
    } catch (err) {
      addToast({ kind: 'err', message: (err as Error).message });
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={(e) => {
        if (isOverlayModal && e.target === e.currentTarget) {
          setUploadModalOpen(false);
        }
      }}
      className={`fixed inset-0 flex items-center justify-center p-6 ${
        isOverlayModal ? 'z-50 bg-black/55 backdrop-blur-sm' : 'z-20'
      }`}
    >
      <div
        style={{
          borderColor: dragOver ? 'var(--accent)' : 'var(--stroke)',
          boxShadow: dragOver ? '0 0 0 4px var(--accent-soft), var(--shadow)' : undefined,
        }}
        className="glass relative w-full max-w-[600px] rounded-[26px] p-8 text-center transition-all"
      >
        {isOverlayModal && (
          <button
            type="button"
            aria-label="Close upload dialog"
            onClick={() => setUploadModalOpen(false)}
            className="frost-interactive absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--glass-2)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--glass-in)] text-[var(--accent)]">
          <Sparkles className="h-5 w-5" strokeWidth={1.6} />
        </div>

        <h1 className="font-serif-brand text-[34px] leading-tight italic text-[var(--text)]">
          Drop an image to pull it apart.
        </h1>
        <p className="mt-2 text-[12.5px] text-[var(--text-3)]">
          JPG, PNG, WebP, HEIC, AVIF, .lxs · up to 40 MB · 360° panoramas detected automatically
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onTriggerFilePicker}
            style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
            className="flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-semibold shadow-md transition-transform active:scale-95"
          >
            <Upload className="h-4 w-4" />
            <span>Choose photo</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              try {
                const items = await navigator.clipboard.read();
                for (const item of items) {
                  const type = item.types.find((t) => t.startsWith('image/'));
                  if (type) {
                    const blob = await item.getType(type);
                    const p = await fileToPendingUpload(new File([blob], 'pasted.png', { type }));
                    setPendingUpload(p);
                    return;
                  }
                }
                addToast({ kind: 'info', message: 'Copy an image first, then press ⌘V.' });
              } catch {
                addToast({ kind: 'info', message: 'Press ⌘V to paste an image.' });
              }
            }}
            className="glass-inner frost-interactive flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-[var(--text)]"
          >
            <Clipboard className="h-3.5 w-3.5 opacity-75" />
            <span>Paste</span>
            <Keycap subtle>⌘V</Keycap>
          </button>

          <button
            type="button"
            onClick={() => setUrlOpen((o) => !o)}
            className="glass-inner frost-interactive flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-[var(--text)]"
          >
            <Link2 className="h-3.5 w-3.5 opacity-75" />
            <span>From URL</span>
          </button>
        </div>

        {urlOpen && (
          <div className="mt-4 flex gap-2">
            <input
              autoFocus
              placeholder="Paste CORS-enabled image URL…"
              value={urlVal}
              onChange={(e) => setUrlVal(e.target.value)}
              className="flex-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!urlVal.trim()) return;
                try {
                  const p = await urlToPendingUpload(urlVal.trim());
                  setPendingUpload(p);
                } catch {
                  addToast({
                    kind: 'err',
                    message: 'URL blocked by CORS — download and upload instead.',
                  });
                }
              }}
              style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
              className="rounded-[12px] px-4 text-[12.5px] font-semibold"
            >
              Load
            </button>
          </div>
        )}

        <div className="mt-7 border-t border-[var(--stroke)] pt-5">
          <div className="mb-3 text-[12px] font-medium text-[var(--text-3)]">Try a sample</div>
          <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
            <button
              type="button"
              onClick={() => loadProject(buildLastLetterWideSample())}
              className="glass-inner frost-interactive rounded-[16px] p-2.5"
            >
              <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#1D2948] via-[#7B5BA6] to-[#E490A4]" />
              <div className="mt-2 truncate text-[12.5px] font-semibold text-[var(--text)]">
                The Last Letter
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-3)]">16:9 · 5 layers</div>
            </button>

            <button
              type="button"
              onClick={() => loadProject(buildDesertCamperSample())}
              className="glass-inner frost-interactive rounded-[16px] p-2.5"
            >
              <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#2A2246] via-[#C86D51] to-[#FCE39C]" />
              <div className="mt-2 truncate text-[12.5px] font-semibold text-[var(--text)]">
                Desert Camper
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-3)]">3:2 · 6 layers</div>
            </button>

            <button
              type="button"
              onClick={() => loadProject(buildNightCanyon360Sample())}
              className="glass-inner frost-interactive rounded-[16px] p-2.5"
            >
              <div className="h-16 w-full rounded-[10px] bg-gradient-to-br from-[#070B19] via-[#27294F] to-[#CC5833]" />
              <div className="mt-2 truncate text-[12.5px] font-semibold text-[var(--text)]">
                Night Canyon 360°
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-3)]">2:1 · 4 spheres</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
