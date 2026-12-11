import type { Project } from '../types/frost';
import { formatBytesCompact, slugifyName, sortLayersFrontToBack } from '../utils/frostMath';
import { triggerBlobDownload } from './zip';

export async function exportContactSheet(project: Project): Promise<void> {
  const layers = sortLayersFrontToBack(project.layers);
  const cols = 3;
  const rows = Math.ceil(layers.length / cols);
  const cardW = 420;
  const cardH = 310;
  const pad = 42;
  const headerH = 140;
  const footerH = 110;

  const canvas = document.createElement('canvas');
  canvas.width = cols * cardW + (cols + 1) * pad;
  canvas.height = headerH + rows * cardH + (rows + 1) * pad + footerH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0E1016';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.font = '600 32px Geist, sans-serif';
  ctx.fillText(project.name, pad, 62);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '400 18px "Geist Mono", monospace';
  ctx.fillText(
    `${project.width} × ${project.height} · ${layers.length} layers · ${project.projection}`,
    pad,
    98
  );

  // Palette swatches top-right
  project.palette.slice(0, 5).forEach((hex, idx) => {
    const sx = canvas.width - pad - (5 - idx) * 44;
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.roundRect(sx, 42, 34, 34, 8);
    ctx.fill();
  });

  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cardW + pad);
    const y = headerH + row * (cardH + pad);

    // Card frame
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.strokeStyle = l.tagColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    // Checkerboard preview well
    const wellX = x + 16;
    const wellY = y + 16;
    const wellW = cardW - 32;
    const wellH = 210;
    ctx.fillStyle = '#181A22';
    ctx.beginPath();
    ctx.roundRect(wellX, wellY, wellW, wellH, 10);
    ctx.fill();

    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = l.sourceDataUrl;
    });
    if (img) {
      const scale = Math.min(wellW / img.width, wellH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, wellX + (wellW - dw) / 2, wellY + (wellH - dh) / 2, dw, dh);
    }

    // Metadata footer
    ctx.fillStyle = l.tagColor;
    ctx.beginPath();
    ctx.arc(x + 24, y + 254, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 18px Geist, sans-serif';
    ctx.fillText(l.name, x + 40, y + 260);

    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = '400 14px "Geist Mono", monospace';
    ctx.fillText(
      `Z ${l.depth.toFixed(2)} · ${Math.round(l.opacity * 100)}% · ${formatBytesCompact(l.byteSize)}`,
      x + 20,
      y + 288
    );
  }

  // Alt text footer
  if (project.altText) {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '400 16px Geist, sans-serif';
    ctx.fillText(`Alt text: ${project.altText}`, pad, canvas.height - 46);
  }

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/png')
  );
  triggerBlobDownload(blob, `${slugifyName(project.name)}_contact-sheet.png`);
}
