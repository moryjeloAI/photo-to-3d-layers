import type { LayerRole, OpticsSettings } from '../types/frost';

export interface ResolvedLighting {
  enabled: boolean;
  /** Key light position across the frame, -1..1 (left..right). */
  x: number;
  /** Key light position across the frame, -1..1 (bottom..top). */
  y: number;
  /** 0..1, how far in front of the layer stack the light sits. */
  height: number;
  intensity: number;
  rim: number;
  shadowStrength: number;
  shadowSoftness: number;
  color: string;
}

export const LIGHTING_DEFAULTS = {
  lightEnabled: true,
  lightHeight: 0.35,
  lightIntensity: 1,
  rimStrength: 0.7,
  lightColor: '#FFE7C7',
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

/** Fills in defaults so projects saved before lighting existed still render. */
export function resolveLighting(optics: Partial<OpticsSettings> | undefined): ResolvedLighting {
  const o = optics ?? {};
  return {
    enabled: o.lightEnabled ?? LIGHTING_DEFAULTS.lightEnabled,
    x: clamp(num(o.shadowDirX, -0.4), -1.5, 1.5),
    y: clamp(num(o.shadowDirY, 0.6), -1.5, 1.5),
    height: clamp(num(o.lightHeight, LIGHTING_DEFAULTS.lightHeight), 0, 1),
    intensity: clamp(num(o.lightIntensity, LIGHTING_DEFAULTS.lightIntensity), 0, 2),
    rim: clamp(num(o.rimStrength, LIGHTING_DEFAULTS.rimStrength), 0, 1.5),
    shadowStrength: clamp(num(o.shadowStrength, 0.25), 0, 1),
    shadowSoftness: clamp(num(o.shadowSoftness, 0.5), 0, 1),
    color: typeof o.lightColor === 'string' && o.lightColor ? o.lightColor : LIGHTING_DEFAULTS.lightColor,
  };
}

/**
 * Key light position in layer-group space. The card is cardW x cardH and centered
 * on the origin; frontZ is the world Z of the nearest layer.
 */
export function computeLightPosition(
  light: Pick<ResolvedLighting, 'x' | 'y' | 'height'>,
  cardW: number,
  cardH: number,
  frontZ: number
): { x: number; y: number; z: number } {
  return {
    x: light.x * cardW * 0.6,
    y: light.y * cardH * 0.6,
    z: frontZ + 1.2 + light.height * 9,
  };
}

/** How strongly a layer of this role is relit (backgrounds keep their baked light). */
export function roleLightWeight(role: LayerRole, isBackmost: boolean): number {
  if (isBackmost || role === 'background') return 0;
  switch (role) {
    case 'subject':
    case 'foreground':
    case 'ai':
      return 1;
    case 'midground':
    case 'image':
      return 0.75;
    case 'far':
      return 0.35;
    case 'text':
      return 0.4;
    default:
      return 0.75;
  }
}

/** How dark a shadow this role casts onto layers behind it. */
export function roleShadowWeight(role: LayerRole, isBackmost: boolean): number {
  if (isBackmost || role === 'background') return 0;
  if (role === 'text') return 0.5;
  if (role === 'far') return 0.6;
  return 1;
}

/**
 * Projects a point on a receiver plane back toward the light onto the caster plane
 * (the same math the shadow shader runs). Exposed for tests.
 */
export function projectToCasterPlane(
  light: { x: number; y: number; z: number },
  p: { x: number; y: number; z: number },
  casterZ: number
): { x: number; y: number } | null {
  const denom = p.z - light.z;
  if (denom > -1e-4) return null;
  const t = (casterZ - light.z) / denom;
  return { x: light.x + (p.x - light.x) * t, y: light.y + (p.y - light.y) * t };
}
