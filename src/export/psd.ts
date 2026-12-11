import { writePsdBuffer } from 'ag-psd';
import type { Layer as PsdLayer } from 'ag-psd';
import type { Project } from '../types/frost';
import { slugifyName, sortLayersFrontToBack } from '../utils/frostMath';
import { triggerBlobDownload } from './zip';

async function renderDataUrlToCanvas(
  dataUrl: string,
  width: number,
  height: number
): Promise<HTMLCanvasElement> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode layer for PSD'));
    el.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

export async function exportProjectPsd(project: Project): Promise<void> {
  const ordered = sortLayersFrontToBack(project.layers);
  // ag-psd children are ordered bottom-to-top
  const bottomToTop = [...ordered].reverse();

  const children: PsdLayer[] = [];
  for (const layer of bottomToTop) {
    const canvas = await renderDataUrlToCanvas(layer.sourceDataUrl, project.width, project.height);
    children.push({
      name: layer.name,
      hidden: !layer.visible,
      opacity: layer.opacity,
      blendMode: layer.blend,
      canvas,
    });
  }

  // Hidden "AI Maps" group if depth/normal maps exist
  const mapChildren: PsdLayer[] = [];
  if (project.depthMapDataUrl) {
    mapChildren.push({
      name: 'Depth Map',
      hidden: true,
      canvas: await renderDataUrlToCanvas(project.depthMapDataUrl, project.width, project.height),
    });
  }
  if (project.normalMapDataUrl) {
    mapChildren.push({
      name: 'Normal Map',
      hidden: true,
      canvas: await renderDataUrlToCanvas(project.normalMapDataUrl, project.width, project.height),
    });
  }
  if (mapChildren.length > 0) {
    children.push({
      name: 'AI Maps',
      hidden: true,
      opened: false,
      children: mapChildren,
    });
  }

  const buffer = writePsdBuffer({
    width: project.width,
    height: project.height,
    children,
  });

  const blob = new Blob([new Uint8Array(buffer)], { type: 'image/vnd.adobe.photoshop' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}_layers.psd`);
}
