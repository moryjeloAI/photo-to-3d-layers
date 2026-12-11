export type LayerRole =
  | 'foreground'
  | 'subject'
  | 'midground'
  | 'far'
  | 'background'
  | 'text'
  | 'image'
  | 'ai';

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export interface LayerGrade {
  exposure: number; // -1..1
  warmth: number; // -1..1
  tint: number; // -1..1
  saturation: number; // -1..1
  contrast: number; // -1..1
}

export interface LayerEdges {
  choke: number; // -10..10 px
  feather: number; // 0..16 px
  defringe: boolean;
  cleanSpill: boolean;
}

export interface TextSpec {
  content: string;
  fontFamily: string;
  fontWeight: number;
  fontSizePct: number; // % of canvas height
  tracking: number; // em * 100
  lineHeight: number;
  color: string;
  align: 'left' | 'center' | 'right';
  uppercase: boolean;
  knockout: boolean;
}

export interface Hotspot {
  id: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  title: string;
  description: string;
  url?: string;
}

export interface LayerPart {
  id: string;
  name: string;
  category: string;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] in 0..1000
  dominantHex: string;
  description: string;
  maskDataUrl?: string;
}

export interface Layer {
  id: string;
  name: string;
  tagColor: string;
  role: LayerRole;
  depth: number; // 0 (background) .. 1 (nearest)
  initialDepth: number;
  visible: boolean;
  locked: boolean;
  solo: boolean;
  opacity: number; // 0..1
  offset: { x: number; y: number };
  scale: number; // 0.5..2.0
  overscan: number; // 1.0..1.35
  blend: BlendMode;
  grade: LayerGrade;
  edges: LayerEdges;
  sourceDataUrl: string;
  rawSourceDataUrl?: string; // preserved before edge ops
  sourceRevision?: number;
  parts?: LayerPart[];
  byteSize?: number;
  segmentLabel?: string;
  text?: TextSpec;
  hotspots?: Hotspot[];
}

export type ViewMode = 'front' | 'exploded' | 'orbit' | 'panorama';
export type GuideMode = 'off' | 'thirds' | 'safe' | 'grid';
export type StageBgMode = 'ambient' | 'checker' | 'black' | 'white';
export type DeviceFrameMode = 'desktop' | 'tablet' | 'phone';
export type OutlineMode = 'auto' | 'always' | 'never';
export type InteractionPreviewMode = 'mouse' | 'gyro' | 'scroll' | 'autoplay';
export type PreviewQuality = 'balanced' | 'sharp' | 'native4k';
export type TabId = 'layers' | 'scene' | 'export' | 'compose' | 'optics' | 'aiLab' | 'settings';

export interface SceneSettings {
  spread: number; // 0..1.5 default 0.15 (sample 0.62)
  parallax: number; // 0..2.5 default 1.10
  fov: number; // 20..60 default 36
  orbitDamping: number; // 0.02..0.25 default 0.08
  autoRotateOrbit: boolean;
  autoRotateSpeed: number; // 0.2..3.0 default 0.8
  interactionMode: InteractionPreviewMode;
  autoOverscan: boolean;
  stageBg: StageBgMode;
  floorShadow: boolean;
  outlineMode: OutlineMode;
  showLabels: boolean;
  projection: 'flat' | 'equirectangular';
}

export interface OpticsSettings {
  dofEnabled: boolean;
  focalDepth: number; // 0..1
  focalLayerId: string | null;
  aperture: number; // 0..1 (blur strength)
  hazeColor: string;
  hazeDensity: number; // 0..1
  hazeFalloff: number; // 0.5..3
  shadowStrength: number; // 0..1
  shadowSoftness: number; // 0..1
  shadowDirX: number; // -1..1 key light position across the frame (left..right)
  shadowDirY: number; // -1..1 key light position across the frame (bottom..top)
  reliefStrength: number; // 0..0.5
  // Interactive scene lighting (optional so older saved projects still load)
  lightEnabled?: boolean;
  lightHeight?: number; // 0..1 how far in front of the stack the key light sits
  lightIntensity?: number; // 0..2 how strongly layers are relit by the key light
  rimStrength?: number; // 0..1.5 rim / edge light strength
  lightColor?: string; // key + rim light color
}

export type MotionPresetId =
  | 'pendulum'
  | 'slow-orbit'
  | 'dolly-push'
  | 'rack-focus'
  | 'vertigo'
  | 'unstack'
  | 'scroll-story'
  | 'ken-burns';

export type VideoFormatId = '16:9-hd' | '16:9-4k' | '9:16-hd' | '9:16-4k' | '1:1' | '4:5' | 'custom';
export type EasingId = 'linear' | 'easeInOut' | 'spring';

export interface MotionKeyframe {
  id: string;
  t: number; // 0..1
  spread: number;
  parallax: number;
  focalDepth: number;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  easing: EasingId;
}

export interface MotionSettings {
  preset: MotionPresetId;
  format: VideoFormatId;
  customWidth: number;
  customHeight: number;
  durationSec: 4 | 6 | 8 | 10;
  fps: 24 | 30 | 60;
  seamlessLoop: boolean;
  keyframes: MotionKeyframe[];
}

export interface ProjectVariant {
  id: string;
  name: string;
  aspectLabel: string;
  createdAt: number;
  thumbnailUrl: string;
  layers: Layer[];
  width: number;
  height: number;
}

export interface ProjectStats {
  quality: 'fast' | 'studio' | 'sample';
  modelUsed: string;
  apiCalls: number;
  durationSec: number;
  fidelityPct: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  width: number;
  height: number;
  projection: 'flat' | 'equirectangular';
  isSample?: boolean;
  originalDataUrl: string;
  thumbnailDataUrl: string;
  depthMapDataUrl?: string;
  normalMapDataUrl?: string;
  palette: string[];
  altText?: string;
  seoDescription?: string;
  seoKeywords?: string[];
  layers: Layer[];
  variants?: ProjectVariant[];
  scene: SceneSettings;
  optics: OpticsSettings;
  motion: MotionSettings;
  stats: ProjectStats;
}

export interface BrandKit {
  colors: string[];
  fontFamily: string;
  logoDataUrl?: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  tintFromImage: boolean;
  reduceTransparency: boolean;
  previewQuality: PreviewQuality;
  modelOverride: string; // 'auto' or explicit candidate
  proMode: boolean;
  slabCollapsed: boolean;
}

export interface ToastItem {
  id: string;
  kind: 'ok' | 'warn' | 'err' | 'info';
  message: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface PendingUpload {
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
  isPanoramaDetected: boolean;
  projection: 'auto' | 'flat' | 'equirectangular';
  layerCount: 'auto' | 3 | 4 | 5 | 6;
  quality: 'fast' | 'studio';
  focusHint: string;
}

export interface ProcessingStep {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'done' | 'error';
  progress?: string;
  errorMsg?: string;
}

export interface ProcessingState {
  active: boolean;
  steps: ProcessingStep[];
  revealedCount: number;
  totalExpected: number;
  canRetryStepId?: string;
}
