import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Aperture,
  Camera,
  Clipboard,
  Download,
  FileArchive,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Link2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '../state/store';
import type { TabId } from '../types/frost';
import { fileToPendingUpload, urlToPendingUpload } from '../ai/pipeline';
import { importLxsProject } from '../export/lxs';
import { buildLastLetterWideSample } from '../samples/lastLetterWide';
import { buildDesertCamperSample } from '../samples/desertCamper';
import { buildNightCanyon360Sample } from '../samples/nightCanyon360';

export function Rail({ onTriggerFilePicker }: { onTriggerFilePicker: () => void }) {
  const activeTab = useStudioStore((s) => s.activeTab);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setUploadModalOpen = useStudioStore((s) => s.setUploadModalOpen);
  const setProjectsOpen = useStudioStore((s) => s.setProjectsOpen);
  const setShortcutSheetOpen = useStudioStore((s) => s.setShortcutSheetOpen);
  const proMode = useStudioStore((s) => s.settings.proMode);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const setPendingUpload = useStudioStore((s) => s.setPendingUpload);
  const loadProject = useStudioStore((s) => s.loadProject);
  const addToast = useStudioStore((s) => s.addToast);

  const [newOpen, setNewOpen] = useState(false);
  const [urlPromptOpen, setUrlPromptOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const newMenuRef = useRef<HTMLDivElement>(null);
  const lxsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const primaryTabs: Array<{ id: TabId; label: string; shortcut: string; icon: typeof Layers }> = [
    { id: 'layers', label: 'Layers', shortcut: '⌘1', icon: Layers },
    { id: 'scene', label: 'Scene', shortcut: '⌘2', icon: Camera },
    { id: 'export', label: 'Export', shortcut: '⌘3', icon: Download },
  ];

  const proTabs: Array<{ id: TabId; label: string; shortcut: string; icon: typeof Layers }> = [
    { id: 'compose', label: 'Compose', shortcut: '⌘4', icon: Type },
    { id: 'optics', label: 'Optics', shortcut: '⌘5', icon: Aperture },
    { id: 'aiLab', label: 'AI Lab', shortcut: '⌘6', icon: Sparkles },
  ];

  const handlePasteClipboard = async () => {
    setNewOpen(false);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const pending = await fileToPendingUpload(new File([blob], 'pasted-image.png', { type: imgType }));
          setPendingUpload(pending);
          return;
        }
      }
      addToast({ kind: 'info', message: 'No image found on clipboard — try copying an image first.' });
    } catch {
      addToast({ kind: 'info', message: 'Press ⌘V anywhere to paste an image.' });
    }
  };

  return (
    <div className="flex h-full w-[58px] shrink-0 flex-col items-center justify-between border-r border-[var(--stroke)] py-3">
      {/* Top group */}
      <div className="flex flex-col items-center gap-1.5">
        {/* New "+" primary circle */}
        <div ref={newMenuRef} className="relative">
          <button
            type="button"
            title="New project / Upload image (⌘O)"
            aria-label="New project"
            onClick={() => setNewOpen((o) => !o)}
            style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
            className="flex h-9 w-9 items-center justify-center rounded-full shadow-md transition-transform hover:scale-105 active:scale-95"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
          </button>

          {newOpen && (
            <div className="glass absolute top-0 left-[54px] z-50 w-56 rounded-[18px] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  onTriggerFilePicker();
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] hover:bg-[var(--glass-2)]"
              >
                <Upload className="h-3.5 w-3.5 opacity-80" />
                <span>Upload photo…</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  setUploadModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] hover:bg-[var(--glass-2)]"
              >
                <Sparkles className="h-3.5 w-3.5 opacity-80" />
                <span>Open upload page…</span>
              </button>
              <button
                type="button"
                onClick={handlePasteClipboard}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] hover:bg-[var(--glass-2)]"
              >
                <Clipboard className="h-3.5 w-3.5 opacity-80" />
                <span>Paste image (⌘V)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  setUrlPromptOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] hover:bg-[var(--glass-2)]"
              >
                <Link2 className="h-3.5 w-3.5 opacity-80" />
                <span>From URL…</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  lxsInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[12.5px] hover:bg-[var(--glass-2)]"
              >
                <FileArchive className="h-3.5 w-3.5 opacity-80" />
                <span>Open .lxs file…</span>
              </button>
              <div className="my-1 h-[1px] bg-[var(--stroke)]" />
              <div className="px-3 py-1 text-[10.5px] font-medium text-[var(--text-3)]">Samples</div>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  loadProject(buildLastLetterWideSample());
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#C3A3FF]" />
                <span>The Last Letter (16:9)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  loadProject(buildDesertCamperSample());
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#FF8A7A]" />
                <span>Desert Camper</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewOpen(false);
                  loadProject(buildNightCanyon360Sample());
                }}
                className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-1.5 text-left text-[12px] hover:bg-[var(--glass-2)]"
              >
                <ImageIcon className="h-3.5 w-3.5 text-[#7CB6FF]" />
                <span>Night Canyon 360°</span>
              </button>
            </div>
          )}

          {urlPromptOpen && (
            <div className="glass absolute top-0 left-[54px] z-50 w-72 rounded-[18px] p-3 shadow-2xl">
              <div className="text-[12px] font-medium text-[var(--text)]">Load image from URL</div>
              <input
                autoFocus
                placeholder="https://example.com/photo.jpg"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Escape') setUrlPromptOpen(false);
                  if (e.key === 'Enter' && urlInput.trim()) {
                    try {
                      const pending = await urlToPendingUpload(urlInput.trim());
                      setPendingUpload(pending);
                      setUrlPromptOpen(false);
                      setUrlInput('');
                    } catch (err) {
                      addToast({
                        kind: 'err',
                        message: 'Could not fetch URL (CORS blocked)',
                        detail: (err as Error).message,
                      });
                    }
                  }
                }}
                className="mt-2 w-full rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] text-[var(--text)] outline-none"
              />
              <div className="mt-2 flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setUrlPromptOpen(false)}
                  className="rounded-full px-2.5 py-1 text-[11px] text-[var(--text-2)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!urlInput.trim()) return;
                    try {
                      const pending = await urlToPendingUpload(urlInput.trim());
                      setPendingUpload(pending);
                      setUrlPromptOpen(false);
                      setUrlInput('');
                    } catch {
                      addToast({
                        kind: 'err',
                        message: 'CORS blocked — download the image first and upload.',
                      });
                    }
                  }}
                  style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                  className="rounded-full px-3 py-1 text-[11px] font-semibold"
                >
                  Load
                </button>
              </div>
            </div>
          )}

          <input
            ref={lxsInputRef}
            type="file"
            accept=".lxs,.zip"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                const proj = await importLxsProject(file);
                loadProject(proj);
                addToast({ kind: 'ok', message: `Opened ${proj.name}` });
              } catch (err) {
                addToast({ kind: 'err', message: 'Invalid .lxs archive', detail: (err as Error).message });
              }
            }}
          />
        </div>

        {/* Projects drawer trigger */}
        <button
          type="button"
          title="Projects library"
          aria-label="Projects library"
          onClick={() => setProjectsOpen(true)}
          className="frost-interactive flex h-9 w-9 items-center justify-center rounded-[12px] text-[var(--text-2)] hover:text-[var(--text)]"
        >
          <FolderOpen className="h-[18px] w-[18px]" strokeWidth={1.6} />
        </button>

        <div className="my-1 h-[1px] w-7 bg-[var(--stroke)]" />

        {/* Core Tabs */}
        {primaryTabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              title={`${t.label} (${t.shortcut})`}
              aria-label={t.label}
              onClick={() => setActiveTab(t.id)}
              className={`frost-interactive flex h-9 w-9 items-center justify-center rounded-[12px] ${
                active
                  ? 'glass-selected text-[var(--text)]'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>
          );
        })}

        {/* Pro Tools (staggered 40ms entrance) */}
        <AnimatePresence>
          {proMode && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-1.5"
            >
              <div className="my-1 h-[1px] w-7 bg-[var(--stroke)]" />
              {proTabs.map((t, idx) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <motion.button
                    key={t.id}
                    type="button"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ delay: idx * 0.04, type: 'spring', stiffness: 360, damping: 28 }}
                    title={`${t.label} (${t.shortcut})`}
                    aria-label={t.label}
                    onClick={() => setActiveTab(t.id)}
                    className={`frost-interactive flex h-9 w-9 items-center justify-center rounded-[12px] ${
                      active
                        ? 'glass-selected text-[var(--text)]'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom group: PRO switch, Settings, Help */}
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={proMode}
          aria-label="Toggle Pro mode"
          title="Toggle Pro Studio tools (⌘.)"
          onClick={() => updateSettings({ proMode: !proMode })}
          className="flex flex-col items-center gap-1"
        >
          <span
            style={{
              backgroundColor: proMode ? 'var(--accent-soft)' : 'var(--glass-in)',
              borderColor: proMode ? 'var(--accent)' : 'var(--stroke)',
              boxShadow: proMode ? '0 0 12px var(--accent-soft)' : undefined,
            }}
            className="flex h-[18px] w-[34px] items-center rounded-full border p-[2px] transition-colors"
          >
            <span
              style={{
                backgroundColor: proMode ? 'var(--accent)' : 'var(--text-2)',
              }}
              className={`h-3 w-3 rounded-full transition-transform ${
                proMode ? 'translate-x-[14px]' : 'translate-x-0'
              }`}
            />
          </span>
          <span
            className={`text-[9.5px] font-semibold tracking-[0.1em] uppercase ${
              proMode ? 'text-[var(--accent)]' : 'text-[var(--text-3)]'
            }`}
          >
            PRO
          </span>
        </button>

        <button
          type="button"
          title="Settings & AI model"
          aria-label="Settings"
          onClick={() => setActiveTab('settings')}
          className={`frost-interactive flex h-9 w-9 items-center justify-center rounded-[12px] ${
            activeTab === 'settings'
              ? 'glass-selected text-[var(--text)]'
              : 'text-[var(--text-2)] hover:text-[var(--text)]'
          }`}
        >
          <SlidersHorizontal className="h-[17px] w-[17px]" strokeWidth={1.6} />
        </button>

        <button
          type="button"
          title="Keyboard shortcuts (?)"
          aria-label="Help and shortcuts"
          onClick={() => setShortcutSheetOpen(true)}
          className="frost-interactive flex h-9 w-9 items-center justify-center rounded-[12px] text-[var(--text-2)] hover:text-[var(--text)]"
        >
          <Keyboard className="h-[17px] w-[17px]" strokeWidth={1.6} />
        </button>
      </div>
    </div>
  );
}
