import JSZip from 'jszip';
import type { Project } from '../types/frost';
import { slugifyName, sortLayersFrontToBack } from '../utils/frostMath';

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function dataUrlToUint8Array(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function exportLayersZip(project: Project): Promise<void> {
  const zip = new JSZip();
  const visibleLayers = sortLayersFrontToBack(project.layers).filter((l) => l.visible);
  const manifestLayers: Array<{
    index: number;
    file: string;
    name: string;
    role: string;
    depth: number;
    opacity: number;
    scale: number;
  }> = [];

  for (let i = 0; i < visibleLayers.length; i++) {
    const layer = visibleLayers[i];
    const num = String(i + 1).padStart(2, '0');
    const file = `${num}_${slugifyName(layer.name)}.png`;
    const bytes = await dataUrlToUint8Array(layer.sourceDataUrl);
    zip.file(file, bytes);
    manifestLayers.push({
      index: i + 1,
      file,
      name: layer.name,
      role: layer.role,
      depth: layer.depth,
      opacity: layer.opacity,
      scale: layer.scale,
    });
  }

  if (project.depthMapDataUrl) {
    zip.file('depth.png', await dataUrlToUint8Array(project.depthMapDataUrl));
  }
  if (project.normalMapDataUrl) {
    zip.file('normal.png', await dataUrlToUint8Array(project.normalMapDataUrl));
  }

  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        name: project.name,
        width: project.width,
        height: project.height,
        projection: project.projection,
        palette: project.palette,
        altText: project.altText ?? '',
        spread: project.scene.spread,
        parallax: project.scene.parallax,
        layers: manifestLayers,
      },
      null,
      2
    )
  );

  zip.file(
    'README.txt',
    `Layer Explode Studio — Layers Export\nProject: ${project.name}\nDimensions: ${project.width}x${project.height}\nLayers (front-to-back): ${manifestLayers.length}\n\nEach PNG keeps the full canvas resolution and pixel alignment.\n`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}_layers.zip`);
}

export async function exportAppSourceZip(): Promise<void> {
  const res = await fetch('/api/download-source');
  if (!res.ok) {
    let msg = `Download failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // ignore non-json
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, 'layer-explode-studio-source.zip');
}

