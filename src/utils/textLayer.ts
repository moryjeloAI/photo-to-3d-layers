import type { TextSpec } from '../types/frost';

export const COMPOSE_DISPLAY_FONTS = [
  'Anton',
  'Bebas Neue',
  'Syne',
  'Playfair Display',
  'Oswald',
  'Space Grotesk',
  'Archivo Black',
  'Fraunces',
  'DM Serif Display',
  'Righteous',
  'Montserrat',
  'Cormorant Garamond',
] as const;

export function createDefaultTextSpec(content = 'WANDER'): TextSpec {
  return {
    content,
    fontFamily: 'Anton',
    fontWeight: 700,
    fontSizePct: 24,
    tracking: 4,
    lineHeight: 1.0,
    color: '#FFFFFF',
    align: 'center',
    uppercase: true,
    knockout: false,
  };
}

/**
 * Renders a TextSpec into a full-resolution transparent RGBA PNG data URL.
 */
export function renderTextLayerToDataUrl(
  spec: TextSpec,
  width: number,
  height: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, width);
  canvas.height = Math.max(64, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const text = spec.uppercase ? spec.content.toUpperCase() : spec.content;
  const lines = text.split('\n');
  const fontSize = Math.max(16, Math.round((spec.fontSizePct / 100) * height));
  const lineH = fontSize * spec.lineHeight;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (spec.knockout) {
    // Knockout punches translucent dark glass plate with knocked-out letters
    ctx.fillStyle = 'rgba(12, 14, 20, 0.72)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-out';
  }

  ctx.font = `${spec.fontWeight} ${fontSize}px "${spec.fontFamily}", Impact, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = spec.color;

  const anchorX =
    spec.align === 'left'
      ? canvas.width * 0.08
      : spec.align === 'right'
        ? canvas.width * 0.92
        : canvas.width * 0.5;

  const totalH = lines.length * lineH;
  const startY = canvas.height * 0.48 - totalH / 2 + lineH / 2;
  const letterSpacingPx = (spec.tracking / 100) * fontSize;

  lines.forEach((line, idx) => {
    const y = startY + idx * lineH;
    drawTrackedLine(ctx, line, anchorX, y, spec.align, letterSpacingPx);
  });

  ctx.globalCompositeOperation = 'source-over';
  return canvas.toDataURL('image/png');
}

function drawTrackedLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  anchorX: number,
  y: number,
  align: 'left' | 'center' | 'right',
  trackingPx: number
) {
  if (Math.abs(trackingPx) < 0.25) {
    ctx.textAlign = align;
    ctx.fillText(line, anchorX, y);
    return;
  }

  const chars = Array.from(line);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * trackingPx;

  let cursorX =
    align === 'center'
      ? anchorX - totalWidth / 2
      : align === 'right'
        ? anchorX - totalWidth
        : anchorX;

  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cursorX, y);
    cursorX += widths[i] + trackingPx;
  });
}
