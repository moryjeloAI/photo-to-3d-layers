import { createStore, del, get, keys, set } from 'idb-keyval';
import type { BrandKit, Project } from '../types/frost';

const projectStore = createStore('layer-explode-frost-db', 'projects');
const metaStore = createStore('layer-explode-frost-meta', 'meta');

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  width: number;
  height: number;
  projection: 'flat' | 'equirectangular';
  layerCount: number;
  variantCount: number;
  isSample?: boolean;
  thumbnailDataUrl: string;
  palette: string[];
}

export async function saveProjectToDb(project: Project): Promise<void> {
  await set(project.id, project, projectStore);
}

export async function loadProjectFromDb(id: string): Promise<Project | undefined> {
  return get<Project>(id, projectStore);
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  await del(id, projectStore);
}

export async function listProjectsFromDb(): Promise<ProjectSummary[]> {
  const allKeys = await keys<string>(projectStore);
  const items = await Promise.all(allKeys.map((k) => get<Project>(k, projectStore)));
  const summaries: ProjectSummary[] = [];
  for (const p of items) {
    if (!p) continue;
    summaries.push({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      width: p.width,
      height: p.height,
      projection: p.projection,
      layerCount: p.layers.length,
      variantCount: p.variants?.length ?? 0,
      isSample: p.isSample,
      thumbnailDataUrl: p.thumbnailDataUrl,
      palette: p.palette,
    });
  }
  return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function clearProjectCache(): Promise<void> {
  const allKeys = await keys<string>(projectStore);
  await Promise.all(allKeys.map((k) => del(k, projectStore)));
}

export async function estimateStorageUsage(): Promise<{ usedBytes: number; count: number }> {
  const allKeys = await keys<string>(projectStore);
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return { usedBytes: est.usage ?? 0, count: allKeys.length };
    } catch {
      // fall through
    }
  }
  return { usedBytes: allKeys.length * 1_500_000, count: allKeys.length };
}

export async function saveBrandKitToDb(kit: BrandKit): Promise<void> {
  await set('brand-kit', kit, metaStore);
}

export async function loadBrandKitFromDb(): Promise<BrandKit | undefined> {
  return get<BrandKit>('brand-kit', metaStore);
}
