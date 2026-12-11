import type { Project } from '../types/frost';
import { assignIdentityColors, createDefaultLayer } from '../utils/frostMath';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/**
 * Generates a seamless 2:1 equirectangular 360° panorama sample ("Night Canyon 360°").
 * Periodic sine harmonics ensure the left (x=0) and right (x=W) seams wrap cleanly.
 */
export function buildNightCanyon360Sample(): Project {
  const W = 1600;
  const H = 800;

  // 1. Starry Sky (background)
  const [skyC, sky] = makeCanvas(W, H);
  const skyGrad = sky.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0, '#070B19');
  skyGrad.addColorStop(0.45, '#121B3A');
  skyGrad.addColorStop(0.75, '#27294F');
  skyGrad.addColorStop(1, '#181426');
  sky.fillStyle = skyGrad;
  sky.fillRect(0, 0, W, H);

  // Subtle milky way band
  const mw = sky.createRadialGradient(W * 0.5, H * 0.25, 20, W * 0.5, H * 0.25, 420);
  mw.addColorStop(0, 'rgba(130, 160, 255, 0.22)');
  mw.addColorStop(1, 'rgba(130, 160, 255, 0)');
  sky.fillStyle = mw;
  sky.fillRect(0, 0, W, H);

  // Stars (wrap-safe)
  for (let i = 0; i < 240; i++) {
    const sx = ((i * 733) % W);
    const sy = ((i * 397) % Math.round(H * 0.55));
    const r = (i % 7 === 0 ? 1.8 : 0.9);
    sky.fillStyle = i % 5 === 0 ? 'rgba(190, 215, 255, 0.9)' : 'rgba(255, 255, 255, 0.78)';
    sky.beginPath();
    sky.arc(sx, sy, r, 0, Math.PI * 2);
    sky.fill();
  }
  const skyUrl = skyC.toDataURL('image/png');

  // Helper for seamless periodic terrain ridges
  const drawSeamlessRidge = (
    ctx: CanvasRenderingContext2D,
    baseY: number,
    amp1: number,
    amp2: number,
    phase: number,
    fill: string | CanvasGradient
  ) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const t = (x / W) * Math.PI * 2;
      const y =
        baseY +
        Math.sin(t * 2 + phase) * amp1 +
        Math.cos(t * 5 - phase * 0.7) * amp2 +
        Math.sin(t * 9 + phase) * (amp2 * 0.35);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };

  // 2. Distant Ridges (far)
  const [ridgeC, ridge] = makeCanvas(W, H);
  ridge.clearRect(0, 0, W, H);
  const rGrad = ridge.createLinearGradient(0, H * 0.35, 0, H * 0.85);
  rGrad.addColorStop(0, '#2A2F58');
  rGrad.addColorStop(1, '#1A1C35');
  drawSeamlessRidge(ridge, H * 0.52, 42, 18, 0.4, rGrad);
  const ridgeUrl = ridgeC.toDataURL('image/png');

  // 3. Canyon Walls (midground)
  const [wallC, wall] = makeCanvas(W, H);
  wall.clearRect(0, 0, W, H);
  const wGrad = wall.createLinearGradient(0, H * 0.46, 0, H);
  wGrad.addColorStop(0, '#4E3147');
  wGrad.addColorStop(0.5, '#332032');
  wGrad.addColorStop(1, '#18101C');
  drawSeamlessRidge(wall, H * 0.62, 56, 26, 2.1, wGrad);
  const wallUrl = wallC.toDataURL('image/png');

  // 4. Campfire & Tent (foreground)
  const [campC, camp] = makeCanvas(W, H);
  camp.clearRect(0, 0, W, H);

  // Foreground desert floor
  const floorGrad = camp.createLinearGradient(0, H * 0.72, 0, H);
  floorGrad.addColorStop(0, '#2B1F24');
  floorGrad.addColorStop(1, '#140E14');
  drawSeamlessRidge(camp, H * 0.76, 14, 6, 1.2, floorGrad);

  // Warm campfire glow
  const fireX = W * 0.48;
  const fireY = H * 0.77;
  const glow = camp.createRadialGradient(fireX, fireY, 4, fireX, fireY, 170);
  glow.addColorStop(0, 'rgba(255, 195, 95, 0.85)');
  glow.addColorStop(0.35, 'rgba(255, 120, 55, 0.35)');
  glow.addColorStop(1, 'rgba(255, 120, 55, 0)');
  camp.fillStyle = glow;
  camp.fillRect(fireX - 180, fireY - 180, 360, 260);

  // Glowing dome tent to the left of campfire
  camp.save();
  camp.translate(W * 0.34, H * 0.74);
  const tentGrad = camp.createLinearGradient(-50, -55, 50, 20);
  tentGrad.addColorStop(0, '#FFB86B');
  tentGrad.addColorStop(1, '#CC5833');
  camp.fillStyle = tentGrad;
  camp.beginPath();
  camp.moveTo(-64, 24);
  camp.quadraticCurveTo(0, -82, 64, 24);
  camp.closePath();
  camp.fill();
  camp.fillStyle = '#382022';
  camp.beginPath();
  camp.moveTo(-18, 24);
  camp.quadraticCurveTo(0, -24, 18, 24);
  camp.closePath();
  camp.fill();
  camp.restore();

  // Flame tongue
  camp.fillStyle = '#FFE084';
  camp.beginPath();
  camp.moveTo(fireX - 12, fireY + 8);
  camp.quadraticCurveTo(fireX, fireY - 34, fireX + 12, fireY + 8);
  camp.closePath();
  camp.fill();
  const campUrl = campC.toDataURL('image/png');

  // Composite original & thumbnail
  const [origC, orig] = makeCanvas(W, H);
  [skyC, ridgeC, wallC, campC].forEach((layerC) => orig.drawImage(layerC, 0, 0));
  const originalDataUrl = origC.toDataURL('image/jpeg', 0.9);

  const [thumbC, thumb] = makeCanvas(360, 180);
  thumb.drawImage(origC, 0, 0, 360, 180);
  const thumbnailDataUrl = thumbC.toDataURL('image/jpeg', 0.85);

  const approxBytes = (url: string) => Math.round((url.length * 3) / 4);

  const layers = assignIdentityColors([
    createDefaultLayer({
      id: 'nc-l1',
      name: 'Campfire & Tent',
      role: 'foreground',
      depth: 0.92,
      sourceDataUrl: campUrl,
      scale: 1.0,
      byteSize: approxBytes(campUrl),
    }),
    createDefaultLayer({
      id: 'nc-l2',
      name: 'Canyon Walls',
      role: 'midground',
      depth: 0.56,
      sourceDataUrl: wallUrl,
      scale: 1.0,
      byteSize: approxBytes(wallUrl),
    }),
    createDefaultLayer({
      id: 'nc-l3',
      name: 'Distant Ridges',
      role: 'far',
      depth: 0.28,
      sourceDataUrl: ridgeUrl,
      scale: 1.0,
      byteSize: approxBytes(ridgeUrl),
    }),
    createDefaultLayer({
      id: 'nc-l4',
      name: 'Starry Sky',
      role: 'background',
      depth: 0.0,
      sourceDataUrl: skyUrl,
      scale: 1.0,
      byteSize: approxBytes(skyUrl),
    }),
  ]);

  const now = Date.now();
  return {
    id: 'sample-night-canyon-360',
    name: 'Night Canyon 360°',
    createdAt: now - 7200_000,
    updatedAt: now - 1800_000,
    width: W,
    height: H,
    projection: 'equirectangular',
    isSample: true,
    originalDataUrl,
    thumbnailDataUrl,
    palette: ['#121B3A', '#FFB86B', '#4E3147', '#82A0FF', '#CC5833'],
    altText: '360-degree starry night desert canyon panorama with glowing orange tent and campfire.',
    layers,
    scene: {
      spread: 0.48,
      parallax: 1.0,
      fov: 68,
      orbitDamping: 0.08,
      autoRotateOrbit: true,
      autoRotateSpeed: 0.5,
      interactionMode: 'mouse',
      autoOverscan: false,
      stageBg: 'ambient',
      floorShadow: false,
      outlineMode: 'auto',
      showLabels: true,
      projection: 'equirectangular',
    },
    optics: {
      dofEnabled: false,
      focalDepth: 0.72,
      focalLayerId: 'nc-l1',
      aperture: 0.25,
      hazeColor: '#1E2448',
      hazeDensity: 0.16,
      hazeFalloff: 1.5,
      shadowStrength: 0.15,
      shadowSoftness: 0.5,
      shadowDirX: 0,
      shadowDirY: 0.4,
      reliefStrength: 0,
    },
    motion: {
      preset: 'slow-orbit',
      format: '16:9-hd',
      customWidth: 1920,
      customHeight: 1080,
      durationSec: 8,
      fps: 30,
      seamlessLoop: true,
      keyframes: [
        { id: 'k1', t: 0, spread: 0.35, parallax: 1.0, focalDepth: 0.72, yawDeg: -15, pitchDeg: 0, zoom: 1, easing: 'linear' },
        { id: 'k2', t: 1, spread: 0.35, parallax: 1.0, focalDepth: 0.72, yawDeg: 15, pitchDeg: 0, zoom: 1, easing: 'linear' },
      ],
    },
    stats: {
      quality: 'sample',
      modelUsed: 'Nano Banana 3',
      apiCalls: 0,
      durationSec: 1,
      fidelityPct: 100,
    },
  };
}
