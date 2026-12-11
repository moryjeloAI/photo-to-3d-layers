export type ThemeMode = 'dark' | 'light';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 175, g: 192, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function relativeLuminance({ r, g, b }: RGB): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function blendOver(fg: RGB, fgAlpha: number, bg: RGB): RGB {
  const a = Math.max(0, Math.min(1, fgAlpha));
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

/**
 * Ensures text on a frosted panel meets WCAG AA >= 4.5:1 contrast by raising
 * white glass alpha up to 0.22 (Dark) or 0.75 (Light) when the blurred backdrop is bright/dark.
 */
export function computeSafeGlassAlpha(
  avgBackdropRgb: RGB,
  theme: ThemeMode
): number {
  const baseAlpha = theme === 'dark' ? 0.075 : 0.5;
  const maxAlpha = theme === 'dark' ? 0.22 : 0.75;
  const textRgb: RGB = theme === 'dark' ? { r: 242, g: 244, b: 250 } : { r: 16, g: 18, b: 26 };
  const glassRgb: RGB = { r: 255, g: 255, b: 255 };

  // Account for ambient CSS brightness filter + veil approximation
  const filteredBg: RGB =
    theme === 'dark'
      ? {
          r: avgBackdropRgb.r * 0.4,
          g: avgBackdropRgb.g * 0.4,
          b: avgBackdropRgb.b * 0.4,
        }
      : blendOver({ r: 250, g: 249, b: 252 }, 0.58, {
          r: Math.min(255, avgBackdropRgb.r * 1.12),
          g: Math.min(255, avgBackdropRgb.g * 1.12),
          b: Math.min(255, avgBackdropRgb.b * 1.12),
        });

  let alpha = baseAlpha;
  while (alpha < maxAlpha) {
    const surface = blendOver(glassRgb, alpha, filteredBg);
    if (contrastRatio(textRgb, surface) >= 4.5) {
      return Number(alpha.toFixed(3));
    }
    alpha += 0.025;
  }
  return maxAlpha;
}

/**
 * Clamps or adapts a vivid palette hex color so it remains legible on glass
 * (>= 4.5:1 against dark/light panel surface). Falls back to theme default if saturation is low.
 */
export function clampAccentForTheme(
  paletteHexes: string[],
  theme: ThemeMode
): { accent: string; accentSoft: string } {
  const defaultHex = theme === 'dark' ? '#AFC0FF' : '#5164F0';
  const surfaceRef: RGB = theme === 'dark' ? { r: 26, g: 27, b: 34 } : { r: 242, g: 242, b: 248 };

  let bestHex: string | null = null;
  let bestSat = 0;

  for (const hex of paletteHexes) {
    const rgb = hexToRgb(hex);
    const maxC = Math.max(rgb.r, rgb.g, rgb.b) / 255;
    const minC = Math.min(rgb.r, rgb.g, rgb.b) / 255;
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    if (sat > bestSat && sat > 0.22) {
      bestSat = sat;
      bestHex = hex;
    }
  }

  if (!bestHex) {
    const rgb = hexToRgb(defaultHex);
    return {
      accent: defaultHex,
      accentSoft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${theme === 'dark' ? 0.2 : 0.13})`,
    };
  }

  let candidate = hexToRgb(bestHex);
  for (let i = 0; i < 12; i++) {
    if (contrastRatio(candidate, surfaceRef) >= 4.5) {
      const hex = rgbToHex(candidate);
      return {
        accent: hex,
        accentSoft: `rgba(${candidate.r}, ${candidate.g}, ${candidate.b}, ${theme === 'dark' ? 0.22 : 0.15})`,
      };
    }
    if (theme === 'dark') {
      candidate = blendOver({ r: 255, g: 255, b: 255 }, 0.16, candidate);
    } else {
      candidate = blendOver({ r: 16, g: 18, b: 26 }, 0.16, candidate);
    }
  }

  const fallbackRgb = hexToRgb(defaultHex);
  return {
    accent: defaultHex,
    accentSoft: `rgba(${fallbackRgb.r}, ${fallbackRgb.g}, ${fallbackRgb.b}, ${theme === 'dark' ? 0.2 : 0.13})`,
  };
}

export interface AmbientAnalysis {
  dataUrl: string;
  leftPanelRgb: RGB;
  rightRailRgb: RGB;
  palette: string[];
}

function loadBitmapOrImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load layer for ambient composite'));
    img.src = src;
  });
}

/**
 * Renders a 96px-wide downscaled composite of visible layers for the ambient
 * backdrop and samples luminance behind the left slab and right depth rail.
 */
export async function buildAmbientComposite(
  layerUrls: Array<{ url: string; opacity: number }>,
  aspectRatio: number
): Promise<AmbientAnalysis | null> {
  if (typeof document === 'undefined' || layerUrls.length === 0) return null;

  const w = 96;
  const h = Math.max(32, Math.min(160, Math.round(w / Math.max(0.25, aspectRatio))));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  // Draw back-to-front
  const imgs = await Promise.allSettled(layerUrls.map((l) => loadBitmapOrImage(l.url)));
  imgs.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, layerUrls[idx].opacity));
      ctx.drawImage(res.value, 0, 0, w, h);
      ctx.restore();
    }
  });

  const imgData = ctx.getImageData(0, 0, w, h).data;

  const sampleRegion = (xStart: number, xEnd: number): RGB => {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let y = 8; y < h - 8; y++) {
      for (let x = xStart; x < xEnd; x++) {
        const i = (y * w + x) * 4;
        r += imgData[i];
        g += imgData[i + 1];
        b += imgData[i + 2];
        count++;
      }
    }
    if (count === 0) return { r: 24, g: 24, b: 30 };
    return { r: r / count, g: g / count, b: b / count };
  };

  const leftPanelRgb = sampleRegion(0, Math.max(8, Math.round(w * 0.28)));
  const rightRailRgb = sampleRegion(Math.max(0, w - Math.max(6, Math.round(w * 0.1))), w);

  // Extract 5 representative saturated/tonal colors
  const buckets = new Map<string, { r: number; g: number; b: number; score: number }>();
  for (let i = 0; i < imgData.length; i += 16) {
    const r = imgData[i];
    const g = imgData[i + 1];
    const b = imgData[i + 2];
    const qr = Math.round(r / 32) * 32;
    const qg = Math.round(g / 32) * 32;
    const qb = Math.round(b / 32) * 32;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const key = `${qr},${qg},${qb}`;
    const prev = buckets.get(key);
    const weight = 1 + sat * 3;
    if (prev) {
      prev.score += weight;
    } else {
      buckets.set(key, { r, g, b, score: weight });
    }
  }
  const palette = Array.from(buckets.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((c) => rgbToHex(c));

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.75),
    leftPanelRgb,
    rightRailRgb,
    palette,
  };
}
