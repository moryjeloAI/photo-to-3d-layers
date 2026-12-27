import { useEffect } from 'react';
import { useStudioStore } from '../state/store';
import { clampDepth, sortLayersFrontToBack } from '../utils/frostMath';
import { stopMotionRecording } from '../export/recordController';

export function useHotkeys(handlers: {
  onUpload: () => void;
  onExportZip: () => void;
  onSaveSnapshot: () => void;
  onRecordToggle: () => void;
  onAddText: () => void;
}) {
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
        return true;
      }
      if (el.dataset.scrubField === 'true') {
        return true;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const store = useStudioStore.getState();
      const meta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Always allow Escape to exit present mode, stop recording, or close modals
      if (e.key === 'Escape') {
        if (store.recording) {
          stopMotionRecording();
          return;
        }
        if (store.presentMode) {
          store.setPresentMode(false);
          return;
        }
        if (store.apiKeyModalOpen) store.closeApiKeyModal();
        if (store.commandPaletteOpen) store.setCommandPaletteOpen(false);
        if (store.shortcutSheetOpen) store.setShortcutSheetOpen(false);
        if (store.uploadModalOpen) store.setUploadModalOpen(false);
        if (store.projectsOpen) store.setProjectsOpen(false);
        if (store.embedBuilderOpen) store.setEmbedBuilderOpen(false);
        if (store.brushModalOpen) store.setBrushModalOpen(false);
        if (store.partsModalOpen) store.setPartsModalOpen(false);
        if (store.fidelityModalOpen) store.setFidelityModalOpen(false);
        return;
      }

      // Meta shortcuts work unless typing in input
      if (meta) {
        if (key === 'k') {
          e.preventDefault();
          store.setCommandPaletteOpen(!store.commandPaletteOpen);
          return;
        }
        if (key === 'z' && e.shiftKey) {
          e.preventDefault();
          store.redo();
          return;
        }
        if (key === 'z') {
          e.preventDefault();
          store.undo();
          return;
        }
        if (key === 's') {
          e.preventDefault();
          handlers.onSaveSnapshot();
          return;
        }
        if (key === 'o') {
          e.preventDefault();
          handlers.onUpload();
          return;
        }
        if (key === 'e' && e.shiftKey) {
          e.preventDefault();
          handlers.onExportZip();
          return;
        }
        if (key === 'd' && e.shiftKey) {
          e.preventDefault();
          store.updateSettings({ theme: store.settings.theme === 'dark' ? 'light' : 'dark' });
          return;
        }
        if (key === 'd' && store.selectedLayerId) {
          e.preventDefault();
          store.duplicateLayer(store.selectedLayerId);
          return;
        }
        if (key === 'e' && store.selectedLayerId) {
          e.preventDefault();
          store.mergeLayerDown(store.selectedLayerId);
          return;
        }
        if (key === 'b') {
          e.preventDefault();
          store.updateSettings({ slabCollapsed: !store.settings.slabCollapsed });
          return;
        }
        if (e.key === '.') {
          e.preventDefault();
          store.updateSettings({ proMode: !store.settings.proMode });
          return;
        }
        if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
          e.preventDefault();
          const map: Record<string, Parameters<typeof store.setActiveTab>[0]> = {
            '1': 'layers',
            '2': 'scene',
            '3': 'export',
            '4': 'compose',
            '5': 'optics',
            '6': 'aiLab',
          };
          const targetTab = map[e.key];
          if (['4', '5', '6'].includes(e.key) && !store.settings.proMode) {
            store.updateSettings({ proMode: true });
          }
          store.setActiveTab(targetTab);
          return;
        }
        return;
      }

      if (isTypingTarget(e.target)) return;

      const project = store.project;
      if (e.key === '?') {
        e.preventDefault();
        store.setShortcutSheetOpen(!store.shortcutSheetOpen);
        return;
      }
      if (!project) return;

      // View shortcuts
      if (key === 'f' && e.shiftKey) {
        e.preventDefault();
        store.triggerFrameAll();
        return;
      }
      if (key === 'f') {
        store.setViewMode('front');
        return;
      }
      if (key === 'e') {
        store.setViewMode('exploded');
        return;
      }
      if (key === 'o' && e.shiftKey) {
        const next =
          project.scene.outlineMode === 'never'
            ? 'auto'
            : project.scene.outlineMode === 'auto'
              ? 'always'
              : 'never';
        store.updateScene({ outlineMode: next });
        return;
      }
      if (key === 'o') {
        store.setViewMode('orbit');
        return;
      }
      if (key === 'p') {
        store.toggle360();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        store.setViewMode(store.viewMode === 'front' ? 'exploded' : 'front');
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        store.setPresentMode(!store.presentMode);
        return;
      }
      if (e.key === '0') {
        store.triggerCameraReset();
        return;
      }
      if (key === 'g') {
        store.cycleGuides();
        return;
      }
      if (key === 'm') {
        store.setDepthOverlay(!store.depthOverlay);
        return;
      }
      if (key === 'c' && !e.repeat) {
        store.setCompareHold(true);
        return;
      }

      // Layer number selection (1-9) / Alt+1-9 solo
      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const ordered = sortLayersFrontToBack(project.layers);
        const target = ordered[idx];
        if (target) {
          if (e.altKey) {
            store.toggleLayerSolo(target.id);
          } else {
            store.selectLayer(target.id);
          }
        }
        return;
      }

      const selected = project.layers.find((l) => l.id === store.selectedLayerId);
      if (key === 'h' && selected) {
        store.toggleLayerVisibility(selected.id);
        return;
      }
      if (key === 'l' && selected) {
        store.toggleLayerLock(selected.id);
        return;
      }
      if (e.key === '[' && selected && selected.role !== 'background') {
        const delta = e.shiftKey ? 0.1 : 0.02;
        store.updateLayer(selected.id, { depth: clampDepth(selected.depth - delta) });
        return;
      }
      if (e.key === ']' && selected && selected.role !== 'background') {
        const delta = e.shiftKey ? 0.1 : 0.02;
        store.updateLayer(selected.id, { depth: clampDepth(selected.depth + delta) });
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        store.deleteLayer(selected.id);
        return;
      }

      // Spread / Parallax
      if (e.key === '-' || e.key === '_') {
        if (e.shiftKey) {
          store.updateScene({ parallax: Math.max(0, Number((project.scene.parallax - 0.1).toFixed(2))) });
        } else {
          store.updateScene({ spread: Math.max(0, Number((project.scene.spread - 0.06).toFixed(2))) });
        }
        return;
      }
      if (e.key === '=' || e.key === '+') {
        if (e.shiftKey) {
          store.updateScene({ parallax: Math.min(2.5, Number((project.scene.parallax + 0.1).toFixed(2))) });
        } else {
          store.updateScene({ spread: Math.min(1.5, Number((project.scene.spread + 0.06).toFixed(2))) });
        }
        return;
      }

      // Tools
      if (key === 't') {
        if (!store.settings.proMode) store.updateSettings({ proMode: true });
        store.setActiveTab('compose');
        handlers.onAddText();
        return;
      }
      if (key === 'b') {
        if (!store.settings.proMode) store.updateSettings({ proMode: true });
        store.setBrushModalOpen(true);
        return;
      }
      if (key === 'r') {
        handlers.onRecordToggle();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'c') {
        useStudioStore.getState().setCompareHold(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handlers]);
}
