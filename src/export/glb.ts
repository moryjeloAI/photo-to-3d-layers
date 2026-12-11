import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Project } from '../types/frost';
import {
  computePanoramaSphereRadius,
  computeWorldZ,
  slugifyName,
  sortLayersFrontToBack,
} from '../utils/frostMath';
import { triggerBlobDownload } from './zip';

export async function exportProjectGlb(
  project: Project,
  options?: { reliefSubdivide?: boolean }
): Promise<void> {
  const exportScene = new THREE.Scene();
  exportScene.name = slugifyName(project.name);

  const aspect = project.width / Math.max(1, project.height);
  const baseH = 4.0;
  const baseW = baseH * aspect;
  const isPano = project.projection === 'equirectangular';
  const visible = sortLayersFrontToBack(project.layers).filter((l) => l.visible);

  const texturesToDispose: THREE.Texture[] = [];
  const geomsToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  for (const layer of [...visible].reverse()) {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed loading ${layer.name} for GLB`));
      el.src = layer.sourceDataUrl;
    });
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    texturesToDispose.push(tex);

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: layer.opacity,
      alphaTest: 0.01,
      side: THREE.DoubleSide,
    });
    matsToDispose.push(mat);

    const segs = options?.reliefSubdivide ? 128 : 1;
    const geom = isPano
      ? new THREE.SphereGeometry(computePanoramaSphereRadius(layer.depth, project.scene.spread), 48, 32)
      : new THREE.PlaneGeometry(baseW, baseH, segs, segs);
    geomsToDispose.push(geom);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = layer.name;
    if (!isPano) {
      mesh.position.set(
        layer.offset.x * 2.5,
        layer.offset.y * 2.5,
        computeWorldZ(layer.depth, project.scene.spread)
      );
      mesh.scale.setScalar(layer.scale);
    }
    exportScene.add(mesh);
  }

  const cam = new THREE.PerspectiveCamera(project.scene.fov, aspect, 0.1, 200);
  cam.name = 'StudioCamera';
  cam.position.set(0, 0, 12);
  exportScene.add(cam);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      exportScene,
      (res) => resolve(res as ArrayBuffer),
      (err) => reject(err),
      { binary: true }
    );
  });

  texturesToDispose.forEach((t) => t.dispose());
  geomsToDispose.forEach((g) => g.dispose());
  matsToDispose.forEach((m) => m.dispose());

  const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}.glb`);
}
