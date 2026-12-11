import type { Layer, LayerRole } from '../types/frost';

export const LAYER_IDENTITY_PALETTE = [
  '#FF8A7A', // L1 coral
  '#7CB6FF', // L2 sky
  '#5EE0B0', // L3 mint
  '#F7CF6B', // L4 butter
  '#C3A3FF', // L5 lilac
  '#5ED8EC', // L6 aqua
] as const;

export const BACKGROUND_TAG_COLOR = '#B9BCC6'; // silver

export const Z_SCALE = 4.0;
export const FRONT_CAMERA_D = 12.0;

export function getIdentityColorForIndex(index: number, isBackground: boolean): string {
  if (isBackground) return BACKGROUND_TAG_COLOR;
  return LAYER_IDENTITY_PALETTE[index % LAYER_IDENTITY_PALETTE.length];
}

export function assignIdentityColors(layers: Layer[]): Layer[] {
  const ordered = sortLayersFrontToBack(layers);
  return ordered.map((layer, idx) => ({
    ...layer,
    tagColor: getIdentityColorForIndex(idx, layer.role === 'background'),
  }));
}

export function clampDepth(depth: number): number {
  return Math.max(0, Math.min(1, Number(depth.toFixed(3))));
}

/**
 * Computes world Z coordinate for a layer in flat stack mode.
 */
export function computeWorldZ(depth: number, spread: number): number {
  return (depth - 0.5) * spread * Z_SCALE;
}

/**
 * Projective scale compensation in Front view so every layer projects
 * to the exact original image rectangle regardless of its Z position.
 */
export function computeProjectiveScaleCompensation(
  zWorld: number,
  cameraDistance = FRONT_CAMERA_D
): number {
  const safeD = Math.max(2.0, cameraDistance);
  const denom = safeD;
  const num = Math.max(0.5, safeD - zWorld);
  return Number((num / denom).toFixed(6));
}

/**
 * Computes minimum overscan scale so parallax offset never exposes card edges.
 */
export function computeAutoOverscan(
  depth: number,
  focalDepth: number,
  parallax: number,
  maxTiltDeg = 4
): number {
  const relDepth = Math.abs(depth - focalDepth);
  const shiftFrac = relDepth * 0.045 * parallax + Math.tan((maxTiltDeg * Math.PI) / 180) * 0.15 * parallax;
  return Number(Math.max(1.0, Math.min(1.35, 1 + shiftFrac)).toFixed(3));
}

/**
 * Computes concentric sphere radius for 360° equirectangular panorama mode.
 */
export function computePanoramaSphereRadius(depth: number, spread: number): number {
  const outer = 50;
  return Math.max(12, outer * (1 - 0.6 * depth * Math.max(0.15, spread)));
}

/**
 * Sorts layers front-to-back (highest depth first), pinning background role last.
 */
export function sortLayersFrontToBack(layers: Layer[]): Layer[] {
  return [...layers].sort((a, b) => {
    if (a.role === 'background' && b.role !== 'background') return 1;
    if (b.role === 'background' && a.role !== 'background') return -1;
    return b.depth - a.depth;
  });
}

/**
 * Distributes non-background layers evenly from 1.0 down to 0.18, keeping background at 0.0.
 */
export function autoSpaceLayerDepths(layers: Layer[]): Layer[] {
  const ordered = sortLayersFrontToBack(layers);
  const fgCount = ordered.filter((l) => l.role !== 'background').length;
  let fgIdx = 0;
  return ordered.map((l) => {
    if (l.role === 'background') {
      return { ...l, depth: 0 };
    }
    const nextDepth =
      fgCount <= 1 ? 0.75 : Number((1.0 - (fgIdx / (fgCount - 1)) * 0.78).toFixed(2));
    fgIdx++;
    return { ...l, depth: nextDepth };
  });
}

export function detectPanoramaRatio(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  const ratio = width / height;
  return Math.abs(ratio - 2.0) <= 0.04 && width >= 640;
}

export function slugifyName(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'layer-explode'
  );
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeDate(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function defaultLayerGrade() {
  return { exposure: 0, warmth: 0, tint: 0, saturation: 0, contrast: 0 };
}

export function defaultLayerEdges() {
  return { choke: 0, feather: 0, defringe: false, cleanSpill: false };
}

export function createDefaultLayer(partial: {
  id: string;
  name: string;
  role: LayerRole;
  depth: number;
  sourceDataUrl: string;
  tagColor?: string;
  scale?: number;
  byteSize?: number;
}): Layer {
  return {
    id: partial.id,
    name: partial.name,
    role: partial.role,
    depth: clampDepth(partial.depth),
    initialDepth: clampDepth(partial.depth),
    tagColor: partial.tagColor ?? (partial.role === 'background' ? BACKGROUND_TAG_COLOR : '#7CB6FF'),
    visible: true,
    locked: false,
    solo: false,
    opacity: 1,
    offset: { x: 0, y: 0 },
    scale: partial.scale ?? 1.0,
    overscan: 1.04,
    blend: 'normal',
    grade: defaultLayerGrade(),
    edges: defaultLayerEdges(),
    sourceDataUrl: partial.sourceDataUrl,
    rawSourceDataUrl: partial.sourceDataUrl,
    byteSize: partial.byteSize,
  };
}

export interface StageViewportLayout {
  centerPxX: number;
  centerPxY: number;
  viewOffsetX: number;
  viewOffsetY: number;
  freeWidth: number;
  freeHeight: number;
  frontDistance: number;
  explodedDistance: number;
}

/**
 * Computes free-stage optical center and camera distances so the 3D layer stack
 * frames cleanly inside the unobscured viewport on desktop, tablet, and mobile.
 */
export function computeStageViewportLayout(
  viewportW: number,
  viewportH: number,
  cardW: number,
  cardH: number,
  fovDeg: number,
  opts: {
    presentMode: boolean;
    slabCollapsed: boolean;
  }
): StageViewportLayout {
  const safeW = Math.max(320, viewportW);
  const safeH = Math.max(320, viewportH);

  const hasDesktopSlab = !opts.presentMode && !opts.slabCollapsed && safeW >= 768;
  const hasCollapsedRail = !opts.presentMode && opts.slabCollapsed && safeW >= 768;
  const hasDesktopDepthRail = !opts.presentMode && safeW >= 1024;

  const leftPad = hasDesktopSlab ? Math.min(392, safeW * 0.31 + 24) : hasCollapsedRail ? 92 : 14;
  const rightPad = hasDesktopDepthRail ? 82 : 14;
  const topPad = opts.presentMode ? 24 : safeW < 640 ? 64 : 78;
  const bottomPad = opts.presentMode ? 24 : safeW < 640 ? 116 : 96;

  const freeWidth = Math.max(220, safeW - leftPad - rightPad);
  const freeHeight = Math.max(220, safeH - topPad - bottomPad);

  const centerPxX = leftPad + freeWidth * 0.5;
  const centerPxY = topPad + freeHeight * 0.5;

  const viewOffsetX = safeW * 0.5 - centerPxX;
  const viewOffsetY = safeH * 0.5 - centerPxY;

  const tanHalfFov = Math.tan(((fovDeg * 0.5) * Math.PI) / 180);
  const aspect = safeW / safeH;

  const frontAvailH = (freeHeight * 0.72) / safeH;
  const frontAvailW = (freeWidth * 0.80) / safeW;
  const frontByH = cardH / Math.max(0.05, 2 * tanHalfFov * frontAvailH);
  const frontByW = cardW / Math.max(0.05, 2 * tanHalfFov * aspect * frontAvailW);
  const frontDistance = Number(Math.max(10.5, frontByH, frontByW).toFixed(3));

  const expAvailH = (freeHeight * 0.66) / safeH;
  const expAvailW = (freeWidth * 0.72) / safeW;
  const expByH = (cardH * 1.15) / Math.max(0.05, 2 * tanHalfFov * expAvailH);
  const expByW = (cardW * 1.12) / Math.max(0.05, 2 * tanHalfFov * aspect * expAvailW);
  const explodedDistance = Number(Math.max(frontDistance * 1.14, expByH, expByW).toFixed(3));

  return {
    centerPxX,
    centerPxY,
    viewOffsetX,
    viewOffsetY,
    freeWidth,
    freeHeight,
    frontDistance,
    explodedDistance,
  };
}

