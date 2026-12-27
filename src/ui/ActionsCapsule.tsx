import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Moon, Search, Sun, Upload } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { exportAppSourceZip, exportLayersZip } from '../export/zip';
import { exportProjectPsd } from '../export/psd';
import { exportProjectGlb } from '../export/glb';
import { exportAfterEffectsScene } from '../export/aeJsx';
import { exportContactSheet } from '../export/contactSheet';
import { exportGifLoop } from '../export/video';
import { startMotionRecording } from '../export/recordController';

export function ActionsCapsule() {
  const project = useStudioStore((s) => s.project);
  const theme = useStudioStore((s) => s.settings.theme);
  const hasAiKey = useStudioStore((s) => s.hasAiKey);
  const openApiKeyModal = useStudioStore((s) => s.openApiKeyModal);
  const activeModel = useStudioStore((s) => s.activeModel);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const setCommandPaletteOpen = useStudioStore((s) => s.setCommandPaletteOpen);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setEmbedBuilderOpen = useStudioStore((s) => s.setEmbedBuilderOpen);
  const setUploadModalOpen = useStudioStore((s) => s.setUploadModalOpen);
  const addToast = useStudioStore((s) => s.addToast);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, []);

  const runZipExport = async () => {
    if (!project) return;
    addToast({ kind: 'info', message: 'Preparing layers ZIP…' });
    await exportLayersZip(project);
    addToast({ kind: 'ok', message: 'Downloaded layers ZIP' });
  };

  return (
    <div ref={menuRef} className="relative z-30 shrink-0">
      <div className="glass flex h-[40px] sm:h-[46px] items-center gap-1 sm:gap-1.5 rounded-full pr-1 sm:pr-1.5 pl-1.5 sm:pl-2">
        {/* Upload photo / open upload dialog */}
        <button
          type="button"
          title="Upload image or open .lxs project"
          aria-label="Upload image"
          onClick={() => setUploadModalOpen(true)}
          className="frost-interactive flex h-8 sm:h-9 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[12px] sm:text-[12.5px] font-medium whitespace-nowrap text-[var(--text)] hover:bg-[var(--glass-2)]"
        >
          <Upload className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
          <span>Upload</span>
        </button>

        {/* Search / Command Palette */}
        <button
          type="button"
          title="Command Palette (⌘K)"
          aria-label="Open Command Palette"
          onClick={() => setCommandPaletteOpen(true)}
          className="frost-interactive flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
        >
          <Search className="h-4 w-4" strokeWidth={1.6} />
        </button>

        {/* Active AI Model status */}
        <button
          type="button"
          title={
            hasAiKey
              ? `Active AI model: ${activeModel}. Click for model settings.`
              : 'Add a Gemini API key to split your own photos'
          }
          onClick={() => (hasAiKey ? setActiveTab('settings') : openApiKeyModal())}
          className="frost-interactive hidden items-center gap-2 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium whitespace-nowrap text-[var(--text)] md:flex"
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: hasAiKey ? 'var(--ok)' : 'var(--warn)',
              boxShadow: hasAiKey ? '0 0 8px var(--ok)' : '0 0 8px var(--warn)',
            }}
          />
          <span>{hasAiKey ? activeModel : 'Add API key'}</span>
        </button>

        {/* Theme toggle */}
        <button
          type="button"
          title={`Switch to ${theme === 'dark' ? 'Frost Light' : 'Frost Dark'} (⌘⇧D)`}
          aria-label="Toggle color theme"
          onClick={() => updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
          className="frost-interactive flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" strokeWidth={1.6} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.6} />
          )}
        </button>

        {/* Primary Export Split Button */}
        <div
          style={{
            background: 'var(--primary-bg)',
            color: 'var(--primary-fg)',
          }}
          className={`flex h-8 sm:h-9 items-center overflow-hidden rounded-full shadow-md ${
            !project ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          <button
            type="button"
            disabled={!project}
            onClick={runZipExport}
            title="Download full-res RGBA layers ZIP (⌘⇧E)"
            className="flex h-full items-center gap-1.5 pr-2 pl-2.5 sm:pr-2.5 sm:pl-3.5 text-[12px] sm:text-[12.5px] font-semibold whitespace-nowrap transition-opacity hover:opacity-85"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Export</span>
          </button>
          <span className="h-4 w-[1px] bg-current opacity-20" />
          <button
            type="button"
            disabled={!project}
            aria-label="More export formats"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-full items-center pr-2 pl-1.5 sm:pr-2.5 sm:pl-2 transition-opacity hover:opacity-75"
          >
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Export dropdown menu */}
      {menuOpen && project && (
        <div className="glass absolute top-[54px] right-0 z-50 w-56 rounded-[18px] p-1.5 shadow-2xl">
          {[
            {
              label: 'Layered PSD',
              sub: 'Photoshop / Figma',
              action: async () => {
                addToast({ kind: 'info', message: 'Building layered PSD…' });
                await exportProjectPsd(project);
                addToast({ kind: 'ok', message: 'Downloaded layered PSD' });
              },
            },
            {
              label: 'Web Embed…',
              sub: 'HTML / React / Webflow',
              action: () => setEmbedBuilderOpen(true),
            },
            {
              label: 'Video loop (MP4)',
              sub: 'Frame-accurate loop',
              action: async () => {
                await startMotionRecording(project);
              },
            },
            {
              label: 'GIF loop',
              sub: '480px · 15fps',
              action: async () => {
                addToast({ kind: 'info', message: 'Encoding GIF loop…' });
                await exportGifLoop(project);
                addToast({ kind: 'ok', message: 'Downloaded GIF loop' });
              },
            },
            {
              label: '3D model (GLB)',
              sub: 'Blender / Unity / Web',
              action: async () => {
                addToast({ kind: 'info', message: 'Exporting GLB scene…' });
                await exportProjectGlb(project);
                addToast({ kind: 'ok', message: 'Downloaded GLB model' });
              },
            },
            {
              label: 'After Effects (.jsx)',
              sub: '3D comp + camera',
              action: async () => {
                await exportAfterEffectsScene(project);
                addToast({ kind: 'ok', message: 'Downloaded AE .jsx bundle' });
              },
            },
            {
              label: 'Contact sheet',
              sub: 'PNG breakdown',
              action: async () => {
                await exportContactSheet(project);
                addToast({ kind: 'ok', message: 'Downloaded contact sheet' });
              },
            },
            {
              label: 'Design tokens',
              sub: 'CSS / Tailwind / JSON',
              action: () => setActiveTab('export'),
            },
            {
              label: 'App source (.zip)',
              sub: 'Full codebase',
              action: async () => {
                addToast({ kind: 'info', message: 'Packaging full app ZIP…' });
                await exportAppSourceZip();
                addToast({ kind: 'ok', message: 'Downloaded full app ZIP' });
              },
            },
            {
              label: 'All formats…',
              sub: 'Open Export panel',
              action: () => setActiveTab('export'),
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void item.action();
              }}
              className="flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-[12.5px] text-[var(--text)] hover:bg-[var(--glass-2)]"
            >
              <span className="font-medium">{item.label}</span>
              <span className="text-[11px] text-[var(--text-3)]">{item.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
