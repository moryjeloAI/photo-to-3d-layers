import { useStudioStore } from './store';
import { clampDepth } from '../utils/frostMath';

export interface StudioAction {
  id: string;
  label: string;
  category: 'View' | 'Layers' | 'Scene' | 'Tools' | 'File';
  shortcut?: string;
  proOnly?: boolean;
  run: () => void;
}

export function getStudioActions(handlers?: {
  onUpload?: () => void;
  onExportZip?: () => void;
  onAddText?: () => void;
  onRecordToggle?: () => void;
  onSaveSnapshot?: () => void;
}): StudioAction[] {
  const store = useStudioStore.getState();
  const project = store.project;
  const selected = project?.layers.find((l) => l.id === store.selectedLayerId) ?? null;

  return [
    {
      id: 'view.front',
      label: 'Switch to Front view',
      category: 'View',
      shortcut: 'F',
      run: () => store.setViewMode('front'),
    },
    {
      id: 'view.exploded',
      label: 'Switch to Exploded 3D view',
      category: 'View',
      shortcut: 'E',
      run: () => store.setViewMode('exploded'),
    },
    {
      id: 'view.orbit',
      label: 'Switch to Orbit auto-rotate view',
      category: 'View',
      shortcut: 'O',
      run: () => store.setViewMode('orbit'),
    },
    {
      id: 'view.panorama',
      label: 'Switch to 360° Panorama view',
      category: 'View',
      shortcut: 'P',
      run: () => {
        if (project?.projection === 'equirectangular') store.setViewMode('panorama');
      },
    },
    {
      id: 'view.toggle',
      label: 'Toggle Front / Exploded',
      category: 'View',
      shortcut: 'Space',
      run: () => store.setViewMode(store.viewMode === 'front' ? 'exploded' : 'front'),
    },
    {
      id: 'view.present',
      label: 'Toggle Present mode (hide UI)',
      category: 'View',
      shortcut: 'Tab',
      run: () => store.setPresentMode(!store.presentMode),
    },
    {
      id: 'view.resetCamera',
      label: 'Reset camera',
      category: 'View',
      shortcut: '0',
      run: () => store.triggerCameraReset(),
    },
    {
      id: 'view.frameAll',
      label: 'Frame all layers',
      category: 'View',
      shortcut: '⇧F',
      run: () => store.triggerFrameAll(),
    },
    {
      id: 'view.guides',
      label: 'Cycle viewport guides',
      category: 'View',
      shortcut: 'G',
      run: () => store.cycleGuides(),
    },
    {
      id: 'view.depthOverlay',
      label: 'Toggle depth-map overlay',
      category: 'View',
      shortcut: 'M',
      run: () => store.setDepthOverlay(!store.depthOverlay),
    },
    {
      id: 'view.outlines',
      label: 'Toggle 3D card outlines',
      category: 'View',
      shortcut: '⇧O',
      run: () => {
        const next =
          project?.scene.outlineMode === 'never'
            ? 'auto'
            : project?.scene.outlineMode === 'auto'
              ? 'always'
              : 'never';
        store.updateScene({ outlineMode: next });
      },
    },
    {
      id: 'view.compareSplit',
      label: 'Toggle Compare Split wiper',
      category: 'View',
      shortcut: 'C',
      run: () => store.setCompareSplitOpen(!store.compareSplitOpen),
    },
    {
      id: 'scene.spreadUp',
      label: 'Increase layer spread',
      category: 'Scene',
      shortcut: '=',
      run: () =>
        project && store.updateScene({ spread: Math.min(1.5, Number((project.scene.spread + 0.08).toFixed(2))) }),
    },
    {
      id: 'scene.spreadDown',
      label: 'Decrease layer spread',
      category: 'Scene',
      shortcut: '-',
      run: () =>
        project && store.updateScene({ spread: Math.max(0, Number((project.scene.spread - 0.08).toFixed(2))) }),
    },
    {
      id: 'scene.toggleTheme',
      label: `Switch to ${store.settings.theme === 'dark' ? 'Frost Light' : 'Frost Dark'}`,
      category: 'Scene',
      shortcut: '⌘⇧D',
      run: () =>
        store.updateSettings({ theme: store.settings.theme === 'dark' ? 'light' : 'dark' }),
    },
    {
      id: 'scene.toggleSlab',
      label: store.settings.slabCollapsed ? 'Expand side panel' : 'Collapse side panel',
      category: 'Scene',
      shortcut: '⌘B',
      run: () => store.updateSettings({ slabCollapsed: !store.settings.slabCollapsed }),
    },
    {
      id: 'scene.togglePro',
      label: store.settings.proMode ? 'Switch to Basic mode' : 'Enable Pro Studio tools',
      category: 'Tools',
      shortcut: '⌘.',
      run: () => store.updateSettings({ proMode: !store.settings.proMode }),
    },
    {
      id: 'layers.hideToggle',
      label: 'Hide / Show selected layer',
      category: 'Layers',
      shortcut: 'H',
      run: () => selected && store.toggleLayerVisibility(selected.id),
    },
    {
      id: 'layers.lockToggle',
      label: 'Lock / Unlock selected layer',
      category: 'Layers',
      shortcut: 'L',
      run: () => selected && store.toggleLayerLock(selected.id),
    },
    {
      id: 'layers.pullForward',
      label: 'Pull selected layer forward',
      category: 'Layers',
      shortcut: ']',
      run: () =>
        selected &&
        selected.role !== 'background' &&
        store.updateLayer(selected.id, { depth: clampDepth(selected.depth + 0.02) }),
    },
    {
      id: 'layers.pushBack',
      label: 'Push selected layer back',
      category: 'Layers',
      shortcut: '[',
      run: () =>
        selected &&
        selected.role !== 'background' &&
        store.updateLayer(selected.id, { depth: clampDepth(selected.depth - 0.02) }),
    },
    {
      id: 'layers.autoSpace',
      label: 'Auto-space layer depths evenly',
      category: 'Layers',
      run: () => store.autoSpaceDepths(),
    },
    {
      id: 'layers.resetDepths',
      label: 'Reset layer depths',
      category: 'Layers',
      run: () => store.resetDepths(),
    },
    {
      id: 'layers.duplicate',
      label: 'Duplicate selected layer',
      category: 'Layers',
      shortcut: '⌘D',
      run: () => selected && store.duplicateLayer(selected.id),
    },
    {
      id: 'layers.delete',
      label: 'Delete selected layer',
      category: 'Layers',
      shortcut: 'Del',
      run: () => selected && store.deleteLayer(selected.id),
    },
    {
      id: 'tools.addText',
      label: 'Add Text layer behind subject',
      category: 'Tools',
      shortcut: 'T',
      proOnly: true,
      run: () => {
        if (!store.settings.proMode) store.updateSettings({ proMode: true });
        store.setActiveTab('compose');
        handlers?.onAddText?.();
      },
    },
    {
      id: 'tools.layerParts',
      label: 'Edit layer sections & part colors',
      category: 'Tools',
      run: () => store.setPartsModalOpen(true),
    },
    {
      id: 'tools.aiBrush',
      label: 'Open AI Brush touch-up',
      category: 'Tools',
      shortcut: 'B',
      proOnly: true,
      run: () => {
        if (!store.settings.proMode) store.updateSettings({ proMode: true });
        store.setBrushModalOpen(true);
      },
    },
    {
      id: 'tools.record',
      label: store.recording ? 'Stop motion recording' : 'Record motion loop',
      category: 'Tools',
      shortcut: 'R',
      run: () => handlers?.onRecordToggle?.(),
    },
    {
      id: 'tools.embedBuilder',
      label: 'Open Web Embed Builder',
      category: 'Tools',
      run: () => store.setEmbedBuilderOpen(true),
    },
    {
      id: 'tools.fidelityDiff',
      label: 'Run Front fidelity check',
      category: 'Tools',
      run: () => store.setFidelityModalOpen(true),
    },
    {
      id: 'file.undo',
      label: 'Undo last edit',
      category: 'File',
      shortcut: '⌘Z',
      run: () => store.undo(),
    },
    {
      id: 'file.redo',
      label: 'Redo edit',
      category: 'File',
      shortcut: '⌘⇧Z',
      run: () => store.redo(),
    },
    {
      id: 'file.upload',
      label: 'Upload new image',
      category: 'File',
      shortcut: '⌘O',
      run: () => handlers?.onUpload?.(),
    },
    {
      id: 'file.projects',
      label: 'Open Projects library',
      category: 'File',
      run: () => store.setProjectsOpen(true),
    },
    {
      id: 'file.exportZip',
      label: 'Download layers (ZIP)',
      category: 'File',
      shortcut: '⌘⇧E',
      run: () => handlers?.onExportZip?.(),
    },
    {
      id: 'file.saveSnapshot',
      label: 'Save project snapshot',
      category: 'File',
      shortcut: '⌘S',
      run: () => handlers?.onSaveSnapshot?.(),
    },
    {
      id: 'file.shortcuts',
      label: 'Keyboard shortcuts sheet',
      category: 'File',
      shortcut: '?',
      run: () => store.setShortcutSheetOpen(true),
    },
  ];
}
