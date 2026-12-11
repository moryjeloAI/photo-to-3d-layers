import JSZip from 'jszip';
import type { Project } from '../types/frost';
import { slugifyName } from '../utils/frostMath';
import { dataUrlToUint8Array, triggerBlobDownload } from './zip';

export async function exportLxsProject(project: Project): Promise<void> {
  const zip = new JSZip();
  const layerFiles: Record<string, string> = {};

  for (let i = 0; i < project.layers.length; i++) {
    const l = project.layers[i];
    const path = `layers/${String(i + 1).padStart(2, '0')}_${slugifyName(l.name)}.png`;
    layerFiles[l.id] = path;
    zip.file(path, await dataUrlToUint8Array(l.sourceDataUrl));
  }

  zip.file('source.jpg', await dataUrlToUint8Array(project.originalDataUrl));
  if (project.depthMapDataUrl) {
    zip.file('maps/depth.png', await dataUrlToUint8Array(project.depthMapDataUrl));
  }
  if (project.normalMapDataUrl) {
    zip.file('maps/normal.png', await dataUrlToUint8Array(project.normalMapDataUrl));
  }

  const strippedProject = {
    ...project,
    originalDataUrl: 'source.jpg',
    depthMapDataUrl: project.depthMapDataUrl ? 'maps/depth.png' : undefined,
    normalMapDataUrl: project.normalMapDataUrl ? 'maps/normal.png' : undefined,
    layers: project.layers.map((l) => ({
      ...l,
      sourceDataUrl: layerFiles[l.id],
      rawSourceDataUrl: undefined,
    })),
  };

  zip.file('project.json', JSON.stringify(strippedProject, null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}.lxs`);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed reading .lxs asset'));
    reader.readAsDataURL(blob);
  });
}

export async function importLxsProject(file: File): Promise<Project> {
  const zip = await JSZip.loadAsync(file);
  const projectJsonFile = zip.file('project.json');
  if (!projectJsonFile) {
    throw new Error('Invalid .lxs file (missing project.json).');
  }
  const parsed = JSON.parse(await projectJsonFile.async('string')) as Project;

  const loadEntry = async (entryPath?: string, mime = 'image/png'): Promise<string | undefined> => {
    if (!entryPath) return undefined;
    const f = zip.file(entryPath);
    if (!f) return undefined;
    const bytes = await f.async('uint8array');
    const blob = new Blob([new Uint8Array(bytes)], { type: mime });
    return blobToDataUrl(blob);
  };

  const originalDataUrl = (await loadEntry(parsed.originalDataUrl, 'image/jpeg')) ?? parsed.originalDataUrl;
  const depthMapDataUrl = await loadEntry(parsed.depthMapDataUrl, 'image/png');
  const normalMapDataUrl = await loadEntry(parsed.normalMapDataUrl, 'image/png');

  const restoredLayers = await Promise.all(
    parsed.layers.map(async (l) => {
      const url = (await loadEntry(l.sourceDataUrl, 'image/png')) ?? l.sourceDataUrl;
      return {
        ...l,
        sourceDataUrl: url,
        rawSourceDataUrl: url,
      };
    })
  );

  return {
    ...parsed,
    id: `proj-${Date.now()}`,
    updatedAt: Date.now(),
    originalDataUrl,
    depthMapDataUrl,
    normalMapDataUrl,
    layers: restoredLayers,
  };
}
