import { create } from 'zustand';
import type {
  AppSettings,
  BrandKit,
  DeviceFrameMode,
  GuideMode,
  Layer,
  MotionSettings,
  OpticsSettings,
  PendingUpload,
  ProcessingState,
  Project,
  SceneSettings,
  TabId,
  ToastItem,
  ViewMode,
} from '../types/frost';
import {
  assignIdentityColors,
  autoSpaceLayerDepths,
  clampDepth,
  sortLayersFrontToBack,
  detectPanoramaRatio,
} from '../utils/frostMath';

const MAX_HISTORY = 100;

export interface StudioStore {
  // Core project & undo/redo
  project: Project | null;
  historyPast: Project[];
  historyFuture: Project[];
  selectedLayerId: string | null;

  // Viewport & interactive states
  viewMode: ViewMode;
  guideMode: GuideMode;
  compareHold: boolean;
  compareSplitOpen: boolean;
  compareSplitRatio: number; // 0..1
  depthOverlay: boolean;
  normalOverlay: boolean;
  overlayOpacity: number;
  deviceFrame: DeviceFrameMode;
  presentMode: boolean;
  recording: boolean;
  recordingProgress: number;
  recordingElapsedSec: number;
  recordingLabel: string;
  cameraResetNonce: number;
  frameAllNonce: number;

  // Navigation & overlays
  activeTab: TabId;
  newMenuOpen: boolean;
  uploadModalOpen: boolean;
  projectsOpen: boolean;
  commandPaletteOpen: boolean;
  shortcutSheetOpen: boolean;
  embedBuilderOpen: boolean;
  brushModalOpen: boolean;
  partsModalOpen: boolean;
  fidelityModalOpen: boolean;
  pendingUpload: PendingUpload | null;
  processing: ProcessingState;

  // Settings, persistence & onboarding
  settings: AppSettings;
  brandKit: BrandKit;
  saveState: 'saved' | 'saving';
  coachStep: number; // 0, 1, 2 = active marks; 3 = done
  showTipCard: boolean;
  toasts: ToastItem[];
  recentCommandIds: string[];
  hasServerKey: boolean;
  /** True when AI requests have a key, from the server or from this browser. */
  hasAiKey: boolean;
  availableModels: string[];
  activeModel: string;

  // Actions
  setAiStatus: (hasServerKey: boolean, hasUserKey: boolean, models: string[], active: string) => void;
  apiKeyModalOpen: boolean;
  /** Runs once after a key is saved, so the action that needed it continues. */
  apiKeyResume: (() => void) | null;
  openApiKeyModal: (resume?: () => void) => void;
  closeApiKeyModal: () => void;
  loadProject: (project: Project, pushHistory?: boolean) => void;
  closeProjectToEmpty: () => void;
  updateProjectMeta: (patch: Partial<Project>, recordHistory?: boolean) => void;
  setExtractedPalette: (palette: string[]) => void;

  selectLayer: (id: string | null) => void;
  addLayer: (layer: Layer) => void;
  updateLayer: (id: string, patch: Partial<Layer>, recordHistory?: boolean) => void;
  reorderLayers: (fromIndex: number, toIndex: number) => void;
  deleteLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  mergeLayerDown: (id: string) => void;
  toggleLayerVisibility: (id: string) => void;
  toggleLayerSolo: (id: string) => void;
  toggleLayerLock: (id: string) => void;
  autoSpaceDepths: () => void;
  resetDepths: () => void;

  updateScene: (patch: Partial<SceneSettings>, recordHistory?: boolean) => void;
  updateOptics: (patch: Partial<OpticsSettings>, recordHistory?: boolean) => void;
  updateMotion: (patch: Partial<MotionSettings>, recordHistory?: boolean) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateBrandKit: (patch: Partial<BrandKit>) => void;

  setViewMode: (mode: ViewMode) => void;
  /** One-click 360°: wraps the image into a panorama sphere, or back to a flat stack. */
  toggle360: () => void;
  cycleGuides: () => void;
  setGuideMode: (mode: GuideMode) => void;
  setCompareHold: (active: boolean) => void;
  setCompareSplitOpen: (open: boolean) => void;
  setCompareSplitRatio: (ratio: number) => void;
  setDepthOverlay: (on: boolean) => void;
  setNormalOverlay: (on: boolean) => void;
  setOverlayOpacity: (opacity: number) => void;
  setDeviceFrame: (frame: DeviceFrameMode) => void;
  setPresentMode: (on: boolean) => void;
  setRecordingState: (patch: {
    recording?: boolean;
    recordingProgress?: number;
    recordingElapsedSec?: number;
    recordingLabel?: string;
  }) => void;
  triggerCameraReset: () => void;
  triggerFrameAll: () => void;

  setActiveTab: (tab: TabId) => void;
  setUploadModalOpen: (open: boolean) => void;
  setProjectsOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutSheetOpen: (open: boolean) => void;
  setEmbedBuilderOpen: (open: boolean) => void;
  setBrushModalOpen: (open: boolean) => void;
  setPartsModalOpen: (open: boolean) => void;
  setFidelityModalOpen: (open: boolean) => void;
  setPendingUpload: (pending: PendingUpload | null) => void;
  setProcessing: (patch: Partial<ProcessingState>) => void;

  setSaveState: (state: 'saved' | 'saving') => void;
  advanceCoachStep: () => void;
  dismissCoach: () => void;
  resetCoachAndTips: () => void;
  dismissTipCard: () => void;

  addToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  recordRecentCommand: (id: string) => void;

  undo: () => void;
  redo: () => void;
}

const SETTINGS_KEY = 'lxs.settings.v2';
const COACH_KEY = 'lxs.coach.v2';
const TIP_KEY = 'lxs.tip.v2';

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        tintFromImage: parsed.tintFromImage ?? true,
        reduceTransparency: Boolean(parsed.reduceTransparency),
        previewQuality: parsed.previewQuality ?? 'sharp',
        modelOverride: parsed.modelOverride ?? 'auto',
        proMode: Boolean(parsed.proMode),
        slabCollapsed: Boolean(parsed.slabCollapsed),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    theme: 'dark',
    tintFromImage: true,
    reduceTransparency: false,
    previewQuality: 'sharp',
    modelOverride: 'auto',
    proMode: false,
    slabCollapsed: false,
  };
}

function loadCoachStep(): number {
  try {
    const val = Number(localStorage.getItem(COACH_KEY));
    if (!Number.isNaN(val) && val >= 0) return val;
  } catch {
    // ignore
  }
  return 0;
}

function loadShowTip(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) !== 'dismissed';
  } catch {
    return true;
  }
}

function pushHistoryProject(past: Project[], current: Project | null): Project[] {
  if (!current) return past;
  const next = [...past, current];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export const useStudioStore = create<StudioStore>((set, get) => ({
  project: null,
  historyPast: [],
  historyFuture: [],
  selectedLayerId: null,

  viewMode: 'front',
  guideMode: 'off',
  compareHold: false,
  compareSplitOpen: false,
  compareSplitRatio: 0.5,
  depthOverlay: false,
  normalOverlay: false,
  overlayOpacity: 0.65,
  deviceFrame: 'desktop',
  presentMode: false,
  recording: false,
  recordingProgress: 0,
  recordingElapsedSec: 0,
  recordingLabel: '1080p · MP4',
  cameraResetNonce: 0,
  frameAllNonce: 0,

  activeTab: 'layers',
  newMenuOpen: false,
  uploadModalOpen: false,
  projectsOpen: false,
  commandPaletteOpen: false,
  shortcutSheetOpen: false,
  embedBuilderOpen: false,
  brushModalOpen: false,
  partsModalOpen: false,
  fidelityModalOpen: false,
  pendingUpload: null,
  processing: {
    active: false,
    steps: [],
    revealedCount: 0,
    totalExpected: 0,
  },

  settings: loadInitialSettings(),
  brandKit: {
    colors: ['#FF8A7A', '#7CB6FF', '#F7CF6B', '#10121A', '#FFFFFF'],
    fontFamily: 'Anton',
  },
  saveState: 'saved',
  coachStep: loadCoachStep(),
  showTipCard: loadShowTip(),
  toasts: [],
  recentCommandIds: [],
  hasServerKey: false,
  hasAiKey: true, // assumed until the health check answers
  apiKeyModalOpen: false,
  apiKeyResume: null,
  availableModels: ['gemini-nano-banana-3'],
  activeModel: 'Nano Banana 3',

  setAiStatus: (hasServerKey, hasUserKey, models, active) =>
    set({
      hasServerKey,
      hasAiKey: hasServerKey || hasUserKey,
      availableModels: models,
      activeModel: active,
    }),
  openApiKeyModal: (resume) => set({ apiKeyModalOpen: true, apiKeyResume: resume ?? null }),
  closeApiKeyModal: () => set({ apiKeyModalOpen: false, apiKeyResume: null }),

  loadProject: (project, pushHistory = false) =>
    set((state) => {
      const sorted = assignIdentityColors(project.layers);
      const nextProj: Project = { ...project, layers: sorted };
      const defaultSelected =
        sorted.find((l) => l.role === 'subject')?.id ?? sorted[0]?.id ?? null;
      return {
        project: nextProj,
        historyPast: pushHistory ? pushHistoryProject(state.historyPast, state.project) : [],
        historyFuture: [],
        selectedLayerId: defaultSelected,
        viewMode: nextProj.projection === 'equirectangular' ? 'panorama' : 'front',
        pendingUpload: null,
        uploadModalOpen: false,
        projectsOpen: false,
      };
    }),

  closeProjectToEmpty: () =>
    set({
      project: null,
      selectedLayerId: null,
      historyPast: [],
      historyFuture: [],
    }),

  updateProjectMeta: (patch, recordHistory = true) =>
    set((state) => {
      if (!state.project) return state;
      const updated = { ...state.project, ...patch, updatedAt: Date.now() };
      return {
        project: updated,
        historyPast: recordHistory ? pushHistoryProject(state.historyPast, state.project) : state.historyPast,
        historyFuture: recordHistory ? [] : state.historyFuture,
        saveState: 'saving',
      };
    }),

  setExtractedPalette: (palette) =>
    set((state) => {
      if (!state.project) return state;
      return {
        project: { ...state.project, palette },
      };
    }),

  selectLayer: (id) => set({ selectedLayerId: id }),

  addLayer: (layer) =>
    set((state) => {
      if (!state.project) return state;
      const nextLayers = assignIdentityColors([...state.project.layers, layer]);
      return {
        project: { ...state.project, layers: nextLayers, updatedAt: Date.now() },
        selectedLayerId: layer.id,
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  updateLayer: (id, patch, recordHistory = true) =>
    set((state) => {
      if (!state.project) return state;
      const nextLayers = state.project.layers.map((l) =>
        l.id === id ? { ...l, ...patch, depth: patch.depth !== undefined ? clampDepth(patch.depth) : l.depth } : l
      );
      const resorted = patch.depth !== undefined ? sortLayersFrontToBack(nextLayers) : nextLayers;
      return {
        project: { ...state.project, layers: resorted, updatedAt: Date.now() },
        historyPast: recordHistory ? pushHistoryProject(state.historyPast, state.project) : state.historyPast,
        historyFuture: recordHistory ? [] : state.historyFuture,
        saveState: 'saving',
      };
    }),

  reorderLayers: (fromIndex, toIndex) =>
    set((state) => {
      if (!state.project) return state;
      const list = [...state.project.layers];
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= list.length ||
        toIndex >= list.length ||
        fromIndex === toIndex
      ) {
        return state;
      }
      // Keep background pinned at last position
      const moving = list[fromIndex];
      const bgIndex = list.findIndex((l) => l.role === 'background');
      if (moving.role === 'background') return state;
      const clampedTo = bgIndex >= 0 && toIndex >= bgIndex ? bgIndex - 1 : toIndex;
      if (clampedTo === fromIndex) return state;

      const [removed] = list.splice(fromIndex, 1);
      list.splice(clampedTo, 0, removed);

      // Re-assign depths matching new front-to-back order
      const fgCount = list.filter((l) => l.role !== 'background').length;
      let idxFg = 0;
      const reweighted = list.map((l) => {
        if (l.role === 'background') return { ...l, depth: 0 };
        const d = fgCount <= 1 ? 0.75 : Number((1.0 - (idxFg / (fgCount - 1)) * 0.78).toFixed(2));
        idxFg++;
        return { ...l, depth: d };
      });
      const colored = assignIdentityColors(reweighted);
      return {
        project: { ...state.project, layers: colored, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  deleteLayer: (id) => {
    const state = get();
    if (!state.project) return;
    const target = state.project.layers.find((l) => l.id === id);
    if (!target || target.role === 'background') return;
    const nextLayers = assignIdentityColors(state.project.layers.filter((l) => l.id !== id));
    set({
      project: { ...state.project, layers: nextLayers, updatedAt: Date.now() },
      selectedLayerId:
        state.selectedLayerId === id ? nextLayers[0]?.id ?? null : state.selectedLayerId,
      historyPast: pushHistoryProject(state.historyPast, state.project),
      historyFuture: [],
      saveState: 'saving',
    });
    get().addToast({
      kind: 'info',
      message: `Removed "${target.name}"`,
      actionLabel: 'Undo',
      onAction: () => get().undo(),
    });
  },

  duplicateLayer: (id) =>
    set((state) => {
      if (!state.project) return state;
      const target = state.project.layers.find((l) => l.id === id);
      if (!target) return state;
      const copy: Layer = {
        ...target,
        id: `layer-${Date.now()}`,
        name: `${target.name} Copy`,
        role: target.role === 'background' ? 'far' : target.role,
        depth: clampDepth(target.depth + 0.04),
        solo: false,
      };
      const nextLayers = assignIdentityColors([...state.project.layers, copy]);
      return {
        project: { ...state.project, layers: nextLayers, updatedAt: Date.now() },
        selectedLayerId: copy.id,
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  mergeLayerDown: (id) =>
    set((state) => {
      if (!state.project) return state;
      const idx = state.project.layers.findIndex((l) => l.id === id);
      if (idx < 0 || idx >= state.project.layers.length - 1) return state;
      const upper = state.project.layers[idx];
      const lower = state.project.layers[idx + 1];
      if (upper.role === 'background') return state;
      // Raster merge done asynchronously or immediately in UI helper; here combine metadata + remove upper
      const merged: Layer = {
        ...lower,
        name: `${upper.name} + ${lower.name}`,
      };
      const list = [...state.project.layers];
      list.splice(idx, 2, merged);
      return {
        project: { ...state.project, layers: assignIdentityColors(list), updatedAt: Date.now() },
        selectedLayerId: merged.id,
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  toggleLayerVisibility: (id) =>
    set((state) => {
      if (!state.project) return state;
      const next = state.project.layers.map((l) =>
        l.id === id ? { ...l, visible: !l.visible } : l
      );
      return {
        project: { ...state.project, layers: next, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  toggleLayerSolo: (id) =>
    set((state) => {
      if (!state.project) return state;
      const target = state.project.layers.find((l) => l.id === id);
      if (!target) return state;
      const turningOn = !target.solo;
      const next = state.project.layers.map((l) => ({
        ...l,
        solo: turningOn ? l.id === id : false,
        visible: turningOn ? l.id === id : true,
      }));
      return {
        project: { ...state.project, layers: next, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  toggleLayerLock: (id) =>
    set((state) => {
      if (!state.project) return state;
      const next = state.project.layers.map((l) =>
        l.id === id ? { ...l, locked: !l.locked } : l
      );
      return {
        project: { ...state.project, layers: next, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  autoSpaceDepths: () =>
    set((state) => {
      if (!state.project) return state;
      const spaced = assignIdentityColors(autoSpaceLayerDepths(state.project.layers));
      return {
        project: { ...state.project, layers: spaced, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  resetDepths: () =>
    set((state) => {
      if (!state.project) return state;
      const reset = assignIdentityColors(
        state.project.layers.map((l) => ({ ...l, depth: l.initialDepth }))
      );
      return {
        project: { ...state.project, layers: reset, updatedAt: Date.now() },
        historyPast: pushHistoryProject(state.historyPast, state.project),
        historyFuture: [],
        saveState: 'saving',
      };
    }),

  updateScene: (patch, recordHistory = true) =>
    set((state) => {
      if (!state.project) return state;
      const nextProj: Project = {
        ...state.project,
        projection: patch.projection ?? state.project.projection,
        scene: { ...state.project.scene, ...patch },
        updatedAt: Date.now(),
      };
      return {
        project: nextProj,
        viewMode:
          patch.projection === 'equirectangular'
            ? 'panorama'
            : patch.projection === 'flat' && state.viewMode === 'panorama'
              ? 'front'
              : state.viewMode,
        historyPast: recordHistory ? pushHistoryProject(state.historyPast, state.project) : state.historyPast,
        historyFuture: recordHistory ? [] : state.historyFuture,
        saveState: 'saving',
      };
    }),

  updateOptics: (patch, recordHistory = true) =>
    set((state) => {
      if (!state.project) return state;
      return {
        project: {
          ...state.project,
          optics: { ...state.project.optics, ...patch },
          updatedAt: Date.now(),
        },
        historyPast: recordHistory ? pushHistoryProject(state.historyPast, state.project) : state.historyPast,
        historyFuture: recordHistory ? [] : state.historyFuture,
        saveState: 'saving',
      };
    }),

  updateMotion: (patch, recordHistory = true) =>
    set((state) => {
      if (!state.project) return state;
      return {
        project: {
          ...state.project,
          motion: { ...state.project.motion, ...patch },
          updatedAt: Date.now(),
        },
        historyPast: recordHistory ? pushHistoryProject(state.historyPast, state.project) : state.historyPast,
        historyFuture: recordHistory ? [] : state.historyFuture,
        saveState: 'saving',
      };
    }),

  updateSettings: (patch) =>
    set((state) => {
      const next = { ...state.settings, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      const nextTab =
        !next.proMode && ['compose', 'optics', 'aiLab'].includes(state.activeTab)
          ? 'layers'
          : state.activeTab;
      return { settings: next, activeTab: nextTab };
    }),

  updateBrandKit: (patch) =>
    set((state) => ({ brandKit: { ...state.brandKit, ...patch } })),

  setViewMode: (mode) => {
    const proj = get().project;
    // A regular photo that was wrapped into 360° goes back to a flat stack
    // when the user picks Front / Exploded / Orbit.
    if (
      mode !== 'panorama' &&
      proj?.projection === 'equirectangular' &&
      !detectPanoramaRatio(proj.width, proj.height)
    ) {
      get().updateScene({ projection: 'flat' });
    }
    set({ viewMode: mode });
  },
  toggle360: () => {
    const state = get();
    const proj = state.project;
    if (!proj) return;
    if (proj.projection !== 'equirectangular') {
      state.updateScene({ projection: 'equirectangular' });
    } else if (state.viewMode !== 'panorama') {
      set({ viewMode: 'panorama' });
    } else {
      state.updateScene({ projection: 'flat' });
    }
  },
  cycleGuides: () =>
    set((state) => {
      const order: GuideMode[] = ['off', 'thirds', 'safe', 'grid'];
      const next = order[(order.indexOf(state.guideMode) + 1) % order.length];
      return { guideMode: next };
    }),
  setGuideMode: (mode) => set({ guideMode: mode }),
  setCompareHold: (active) => set({ compareHold: active }),
  setCompareSplitOpen: (open) => set({ compareSplitOpen: open }),
  setCompareSplitRatio: (ratio) => set({ compareSplitRatio: Math.max(0.05, Math.min(0.95, ratio)) }),
  setDepthOverlay: (on) => set({ depthOverlay: on }),
  setNormalOverlay: (on) => set({ normalOverlay: on }),
  setOverlayOpacity: (opacity) => set({ overlayOpacity: opacity }),
  setDeviceFrame: (frame) => set({ deviceFrame: frame }),
  setPresentMode: (on) => set({ presentMode: on }),
  setRecordingState: (patch) => set((state) => ({ ...state, ...patch })),
  triggerCameraReset: () => set((state) => ({ cameraResetNonce: state.cameraResetNonce + 1 })),
  triggerFrameAll: () => set((state) => ({ frameAllNonce: state.frameAllNonce + 1 })),

  setActiveTab: (tab) =>
    set((state) => ({
      activeTab: tab,
      settings: state.settings.slabCollapsed
        ? { ...state.settings, slabCollapsed: false }
        : state.settings,
    })),
  setUploadModalOpen: (open) => set({ uploadModalOpen: open }),
  setProjectsOpen: (open) => set({ projectsOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setShortcutSheetOpen: (open) => set({ shortcutSheetOpen: open }),
  setEmbedBuilderOpen: (open) => set({ embedBuilderOpen: open }),
  setBrushModalOpen: (open) => set({ brushModalOpen: open }),
  setPartsModalOpen: (open) => set({ partsModalOpen: open }),
  setFidelityModalOpen: (open) => set({ fidelityModalOpen: open }),
  setPendingUpload: (pending) =>
    set((state) => ({
      pendingUpload: pending,
      uploadModalOpen: pending ? false : state.uploadModalOpen,
      settings:
        pending && state.settings.slabCollapsed
          ? { ...state.settings, slabCollapsed: false }
          : state.settings,
    })),
  setProcessing: (patch) =>
    set((state) => ({
      processing: { ...state.processing, ...patch },
      settings:
        patch.active && state.settings.slabCollapsed
          ? { ...state.settings, slabCollapsed: false }
          : state.settings,
    })),

  setSaveState: (saveState) => set({ saveState }),
  advanceCoachStep: () =>
    set((state) => {
      const next = Math.min(3, state.coachStep + 1);
      try {
        localStorage.setItem(COACH_KEY, String(next));
      } catch {
        // ignore
      }
      return { coachStep: next };
    }),
  dismissCoach: () => {
    try {
      localStorage.setItem(COACH_KEY, '3');
    } catch {
      // ignore
    }
    set({ coachStep: 3 });
  },
  resetCoachAndTips: () => {
    try {
      localStorage.setItem(COACH_KEY, '0');
      localStorage.removeItem(TIP_KEY);
    } catch {
      // ignore
    }
    set({ coachStep: 0, showTipCard: true });
  },
  dismissTipCard: () => {
    try {
      localStorage.setItem(TIP_KEY, 'dismissed');
    } catch {
      // ignore
    }
    set({ showTipCard: false });
  },

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  recordRecentCommand: (id) =>
    set((state) => ({
      recentCommandIds: [id, ...state.recentCommandIds.filter((c) => c !== id)].slice(0, 6),
    })),

  undo: () =>
    set((state) => {
      if (state.historyPast.length === 0) return state;
      const prev = state.historyPast[state.historyPast.length - 1];
      const nextPast = state.historyPast.slice(0, -1);
      const nextFuture = state.project ? [state.project, ...state.historyFuture] : state.historyFuture;
      return {
        project: prev,
        historyPast: nextPast,
        historyFuture: nextFuture.slice(0, MAX_HISTORY),
        saveState: 'saving',
      };
    }),

  redo: () =>
    set((state) => {
      if (state.historyFuture.length === 0) return state;
      const next = state.historyFuture[0];
      const nextFuture = state.historyFuture.slice(1);
      const nextPast = state.project ? pushHistoryProject(state.historyPast, state.project) : state.historyPast;
      return {
        project: next,
        historyPast: nextPast,
        historyFuture: nextFuture,
        saveState: 'saving',
      };
    }),
}));
