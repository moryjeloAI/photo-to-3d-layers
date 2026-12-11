import * as THREE from 'three';

/**
 * Creates a rounded-rectangle outline + soft outer glow ring matching each layer's identity color.
 */
export function createRoundedCardOutline(
  width: number,
  height: number,
  colorHex: string,
  radiusRatio = 0.028
): {
  group: THREE.Group;
  innerMat: THREE.LineBasicMaterial;
  glowMat: THREE.LineBasicMaterial;
} {
  const r = Math.min(width, height) * radiusRatio;
  const hw = width / 2;
  const hh = height / 2;

  const pts: THREE.Vector3[] = [];
  const segs = 10;

  // Top-right corner
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector3(hw - r + Math.cos(a) * r, hh - r + Math.sin(a) * r, 0));
  }
  // Top-left corner
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 + (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector3(-hw + r + Math.cos(a) * r, hh - r + Math.sin(a) * r, 0));
  }
  // Bottom-left corner
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI + (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector3(-hw + r + Math.cos(a) * r, -hh + r + Math.sin(a) * r, 0));
  }
  // Bottom-right corner
  for (let i = 0; i <= segs; i++) {
    const a = (3 * Math.PI) / 2 + (i / segs) * (Math.PI / 2);
    pts.push(new THREE.Vector3(hw - r + Math.cos(a) * r, -hh + r + Math.sin(a) * r, 0));
  }

  const innerGeom = new THREE.BufferGeometry().setFromPoints(pts);
  const innerMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const innerLine = new THREE.LineLoop(innerGeom, innerMat);

  // Subtle expanded outer glow ring
  const glowPts = pts.map((p) => new THREE.Vector3(p.x * 1.005, p.y * 1.005, -0.002));
  const glowGeom = new THREE.BufferGeometry().setFromPoints(glowPts);
  const glowMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowLine = new THREE.LineLoop(glowGeom, glowMat);

  const group = new THREE.Group();
  group.add(glowLine);
  group.add(innerLine);

  return { group, innerMat, glowMat };
}

/**
 * Generates a soft radial shadow texture for the floor contact shadow underneath floated cards.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}
