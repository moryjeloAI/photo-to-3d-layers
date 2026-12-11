import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { ThemeProvider } from './theme/ThemeProvider';
import { useStudioStore } from './state/store';
import { Stage } from './three/Stage';
import { BrandCapsule } from './ui/BrandCapsule';
import { ActionsCapsule } from './ui/ActionsCapsule';
import { Slab } from './ui/Slab';
import { DepthRail } from './ui/DepthRail';
import { CameraDock } from './ui/CameraDock';
import { EmptyDropCard } from './ui/EmptyDropCard';
import { ProjectsSheet } from './ui/ProjectsSheet';
import { CommandPalette } from './ui/CommandPalette';
import { ShortcutSheet } from './ui/ShortcutSheet';
import { EmbedBuilder } from './ui/EmbedBuilder';
import { MaskBrushModal } from './ui/MaskBrushModal';
import { LayerPartsModal } from './ui/LayerPartsModal';
import { FidelityDiffModal } from './ui/FidelityDiffModal';
import { Toasts } from './ui/Toasts';
import { CoachMarks } from './ui/CoachMarks';
import { useHotkeys } from './hooks/useHotkeys';
import { buildLastLetterWideSample } from './samples/lastLetterWide';
import { fileToPendingUpload } from './ai/pipeline';
import { getModelDisplayName } from './ai/models';
import { exportLayersZip } from './export/zip';
import { isRecordingActive, startMotionRecording, stopMotionRecording } from './export/recordController';
import { importLxsProject } from './export/lxs';
import { loadBrandKitFromDb, saveProjectToDb } from './persist/db';
import { createDefaultLayer } from './utils/frostMath';
import { createDefaultTextSpec, renderTextLayerToDataUrl } from './utils/textLayer';

export default function App() {
  const project = useStudioStore((s) => s.project);
  const viewMode = useStudioStore((s) => s.viewMode);
  const presentMode = useStudioStore((s) => s.presentMode);
  const setPresentMode = useStudioStore((s) => s.setPresentMode);
  const loadProject = useStudioStore((s) => s.loadProject);
  const setPendingUpload = useStudioStore((s) => s.setPendingUpload);
  const setServerHealth = useStudioStore((s) => s.setServerHealth);
  const setSaveState = useStudioStore((s) => s.setSaveState);
  const addToast = useStudioStore((s) => s.addToast);
  const addLayer = useStudioStore((s) => s.addLayer);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [hintVisible, setHintVisible] = useState(true);
  const hintTimerRef = useRef<number | null>(null);
  const [activeHotspot, setActiveHotspot] = useState<{
    title: string;
    description: string;
    url?: string;
  } | null>(null);

  // Initialize sample scene + server health + Brand Kit
  useEffect(() => {
    const initialSample = buildLastLetterWideSample();
    loadProject(initialSample);
    void saveProjectToDb(initialSample);
    void loadBrandKitFromDb().then((kit) => {
      if (kit) updateBrandKit(kit);
    });

    void fetch('/api/health')
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          setServerHealth(
            Boolean(data.hasServerKey),
            data.availableModels ?? ['gemini-nano-banana-3'],
            getModelDisplayName(data.activeModel ?? 'gemini-nano-banana-3')
          );
        }
      })
      .catch(() => {
        // Offline / local dev fallback
      });
  }, [loadProject, setServerHealth, updateBrandKit]);

  // Debounced 1.5s IndexedDB autosave
  useEffect(() => {
    if (!project) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      void saveProjectToDb(project).then(() => {
        setSaveState('saved');
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [project, setSaveState]);

  // Fade top-center hint 4s after last mouse move
  useEffect(() => {
    const bump = () => {
      setHintVisible(true);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      hintTimerRef.current = window.setTimeout(() => setHintVisible(false), 4000);
    };
    bump();
    window.addEventListener('pointermove', bump, { passive: true });
    return () => {
      window.removeEventListener('pointermove', bump);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  // Handle global file upload / drop / paste
  const handleFileChosen = useCallback(
    async (file: File) => {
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
        addToast({ kind: 'err', message: 'Upload error', detail: (err as Error).message });
      }
    },
    [addToast, loadProject, setPendingUpload]
  );

  // Global clipboard paste listener (Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) void handleFileChosen(file);
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileChosen]);

  const actionHandlers = useMemo(
    () => ({
      onUpload: () => fileInputRef.current?.click(),
      onExportZip: () => {
        const p = useStudioStore.getState().project;
        if (!p) return;
        addToast({ kind: 'info', message: 'Preparing layers ZIP…' });
        void exportLayersZip(p).then(() =>
          addToast({ kind: 'ok', message: 'Downloaded layers ZIP' })
        );
      },
      onSaveSnapshot: () => {
        const p = useStudioStore.getState().project;
        if (!p) return;
        void saveProjectToDb(p).then(() => {
          setSaveState('saved');
          addToast({ kind: 'ok', message: 'Saved project snapshot' });
        });
      },
      onAddText: () => {
        const p = useStudioStore.getState().project;
        if (!p) return;
        const spec = createDefaultTextSpec('WANDER');
        const url = renderTextLayerToDataUrl(spec, p.width, p.height);
        addLayer({
          ...createDefaultLayer({
            id: `txt-${Date.now()}`,
            name: '“WANDER” Headline',
            role: 'text',
            depth: 0.42,
            sourceDataUrl: url,
            scale: 1.0,
          }),
          text: spec,
        });
      },
      onRecordToggle: () => {
        if (isRecordingActive()) {
          stopMotionRecording();
          return;
        }
        const p = useStudioStore.getState().project;
        if (!p) return;
        void startMotionRecording(p);
      },
    }),
    [addLayer, addToast, setSaveState]
  );

  useHotkeys(actionHandlers);

  const hintText =
    viewMode === 'exploded' || viewMode === 'orbit'
      ? 'Drag to orbit · Drag the selected layer to move it · Scroll to zoom · Right-drag to pan'
      : viewMode === 'panorama'
        ? 'Drag to look around · Scroll to zoom · Arrows / WASD'
        : 'Drag to tilt · Click a layer, then drag it to move · Scroll to zoom · P for 360° · C to compare';

  return (
    <ThemeProvider>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFileChosen(f);
        }}
        className="relative h-full w-full overflow-hidden"
      >
        {/* Hidden global file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.heic,.heif,.avif,.bmp,.tiff,.lxs"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void handleFileChosen(f);
          }}
        />

        {/* Full-bleed Transparent WebGL 3D Stage */}
        <Stage
          onSelectHotspot={(title, description, url) =>
            setActiveHotspot({ title, description, url })
          }
        />

        {/* Top Floating Capsules & Auto-fading Hint */}
        {!presentMode && (
          <header className="pointer-events-none fixed top-3 right-3 left-3 sm:top-4 sm:right-4 sm:left-4 z-40 flex items-center justify-between gap-2 sm:gap-4">
            <div className="pointer-events-auto min-w-0">
              <BrandCapsule />
            </div>

            {project && (
              <div
                style={{ opacity: hintVisible ? 1 : 0 }}
                className="hidden text-center text-[12px] whitespace-nowrap text-[var(--text-3)] transition-opacity duration-500 xl:block"
              >
                {hintText}
              </div>
            )}

            <div className="pointer-events-auto shrink-0">
              <ActionsCapsule />
            </div>
          </header>
        )}

        {/* Left Glass Slab & Mobile Sheet */}
        <Slab onTriggerFilePicker={() => fileInputRef.current?.click()} />

        {/* Right Depth Rail */}
        <DepthRail />

        {/* Bottom Camera Dock */}
        <CameraDock />

        {/* Present Mode exit button */}
        {presentMode && (
          <button
            type="button"
            onClick={() => setPresentMode(false)}
            className="glass fixed right-4 bottom-4 z-40 flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] text-[var(--text-2)] hover:text-[var(--text)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Exit Present (Esc)</span>
          </button>
        )}

        {/* Hotspot Info Popover */}
        {activeHotspot && (
          <div className="glass fixed top-20 left-1/2 z-50 w-72 -translate-x-1/2 rounded-[18px] p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-[var(--text)]">
                {activeHotspot.title}
              </h3>
              <button
                type="button"
                onClick={() => setActiveHotspot(null)}
                className="text-[var(--text-3)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {activeHotspot.description && (
              <p className="mt-1 text-[12px] text-[var(--text-2)]">{activeHotspot.description}</p>
            )}
            {activeHotspot.url && (
              <a
                href={activeHotspot.url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-[12px] font-medium text-[var(--accent)] hover:underline"
              >
                Visit link →
              </a>
            )}
          </div>
        )}

        {/* Empty State Drop Card */}
        <EmptyDropCard onTriggerFilePicker={() => fileInputRef.current?.click()} />

        {/* Slide-overs, Modals, Coach Marks & Toasts */}
        <ProjectsSheet onTriggerFilePicker={() => fileInputRef.current?.click()} />
        <CommandPalette handlers={actionHandlers} />
        <ShortcutSheet />
        <EmbedBuilder />
        <MaskBrushModal />
        <LayerPartsModal />
        <FidelityDiffModal />
        <CoachMarks />
        <Toasts />
      </div>
    </ThemeProvider>
  );
}
