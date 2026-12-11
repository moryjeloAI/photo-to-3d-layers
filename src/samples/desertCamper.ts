import type { Project } from '../types/frost';
import { assignIdentityColors, createDefaultLayer } from '../utils/frostMath';
import { createDefaultTextSpec, renderTextLayerToDataUrl } from '../utils/textLayer';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function buildDesertCamperSample(): Project {
  const W = 1200;
  const H = 800;

  // 1. Golden Sky (background)
  const [skyC, sky] = makeCanvas(W, H);
  const skyGrad = sky.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0, '#2A2246');
  skyGrad.addColorStop(0.32, '#5E4368');
  skyGrad.addColorStop(0.62, '#C86D51');
  skyGrad.addColorStop(0.84, '#F5B567');
  skyGrad.addColorStop(1, '#FCE39C');
  sky.fillStyle = skyGrad;
  sky.fillRect(0, 0, W, H);

  // Soft setting sun halo
  const sunGrad = sky.createRadialGradient(W * 0.25, H * 0.72, 10, W * 0.25, H * 0.72, 340);
  sunGrad.addColorStop(0, 'rgba(255, 244, 195, 0.95)');
  sunGrad.addColorStop(0.35, 'rgba(255, 192, 110, 0.45)');
  sunGrad.addColorStop(1, 'rgba(255, 192, 110, 0)');
  sky.fillStyle = sunGrad;
  sky.fillRect(0, 0, W, H);

  // Stylized warm dusk clouds
  sky.fillStyle = 'rgba(255, 206, 170, 0.28)';
  const clouds = [
    [120, 190, 260, 22],
    [760, 145, 310, 20],
    [430, 240, 220, 16],
    [880, 270, 180, 14],
  ];
  for (const [cx, cy, cw, ch] of clouds) {
    sky.beginPath();
    sky.ellipse(cx, cy, cw / 2, ch / 2, 0, 0, Math.PI * 2);
    sky.fill();
  }
  const skyUrl = skyC.toDataURL('image/png');

  // 2. Far Mesas (far)
  const [mesaC, mesa] = makeCanvas(W, H);
  mesa.clearRect(0, 0, W, H);
  // Distant purple-amber mesas
  const mesaGrad = mesa.createLinearGradient(0, H * 0.42, 0, H * 0.76);
  mesaGrad.addColorStop(0, '#7B4C5D');
  mesaGrad.addColorStop(1, '#4C3044');
  mesa.fillStyle = mesaGrad;
  mesa.beginPath();
  mesa.moveTo(0, H * 0.68);
  mesa.lineTo(0, H * 0.50);
  mesa.lineTo(130, H * 0.48);
  mesa.lineTo(220, H * 0.56);
  mesa.lineTo(420, H * 0.58);
  mesa.lineTo(520, H * 0.45);
  mesa.lineTo(740, H * 0.45);
  mesa.lineTo(820, H * 0.56);
  mesa.lineTo(960, H * 0.54);
  mesa.lineTo(1060, H * 0.47);
  mesa.lineTo(W, H * 0.51);
  mesa.lineTo(W, H * 0.74);
  mesa.closePath();
  mesa.fill();

  // Mid desert horizon ridge
  const ridgeGrad = mesa.createLinearGradient(0, H * 0.58, 0, H * 0.80);
  ridgeGrad.addColorStop(0, '#9B5E4A');
  ridgeGrad.addColorStop(1, '#714038');
  mesa.fillStyle = ridgeGrad;
  mesa.beginPath();
  mesa.moveTo(0, H * 0.75);
  mesa.lineTo(0, H * 0.62);
  mesa.quadraticCurveTo(320, H * 0.58, 600, H * 0.64);
  mesa.quadraticCurveTo(920, H * 0.57, W, H * 0.62);
  mesa.lineTo(W, H * 0.78);
  mesa.closePath();
  mesa.fill();
  const mesaUrl = mesaC.toDataURL('image/png');

  // 3. "Wander" Headline (editable text layer)
  const wanderSpec = {
    ...createDefaultTextSpec('WANDER'),
    fontSizePct: 30,
    tracking: 3,
    color: '#FFFDF8',
  };
  const wanderUrl = renderTextLayerToDataUrl(wanderSpec, W, H);

  // 4. Road & Scrub (midground)
  const [roadC, road] = makeCanvas(W, H);
  road.clearRect(0, 0, W, H);
  const sandGrad = road.createLinearGradient(0, H * 0.63, 0, H);
  sandGrad.addColorStop(0, '#C78A58');
  sandGrad.addColorStop(1, '#8B5438');
  road.fillStyle = sandGrad;
  road.beginPath();
  road.moveTo(0, H * 0.65);
  road.quadraticCurveTo(W * 0.45, H * 0.63, W, H * 0.65);
  road.lineTo(W, H);
  road.lineTo(0, H);
  road.closePath();
  road.fill();

  // Asphalt desert highway
  const hwGrad = road.createLinearGradient(0, H * 0.64, 0, H);
  hwGrad.addColorStop(0, '#5E5866');
  hwGrad.addColorStop(1, '#262530');
  road.fillStyle = hwGrad;
  road.beginPath();
  road.moveTo(W * 0.48, H * 0.64);
  road.lineTo(W * 0.52, H * 0.64);
  road.lineTo(W * 0.74, H);
  road.lineTo(W * 0.24, H);
  road.closePath();
  road.fill();

  // Dashed highway center line
  road.fillStyle = '#F5CF76';
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6;
    const t1 = (i + 0.45) / 6;
    const y0 = H * (0.66 + t0 * 0.34);
    const y1 = H * (0.66 + t1 * 0.34);
    const w0 = 2 + t0 * 5;
    const w1 = 2 + t1 * 5;
    const cx0 = W * (0.5 - 0.005 * t0);
    const cx1 = W * (0.5 - 0.005 * t1);
    road.beginPath();
    road.moveTo(cx0 - w0, y0);
    road.lineTo(cx0 + w0, y0);
    road.lineTo(cx1 + w1, y1);
    road.lineTo(cx1 - w1, y1);
    road.closePath();
    road.fill();
  }

  // Desert scrub bushes
  road.fillStyle = '#4C6444';
  const bushes = [
    [130, 610, 46, 20],
    [215, 650, 56, 24],
    [80, 710, 68, 28],
    [980, 620, 52, 22],
    [1080, 690, 66, 26],
  ];
  for (const [bx, by, bw, bh] of bushes) {
    road.beginPath();
    road.ellipse(bx, by, bw, bh, 0, 0, Math.PI * 2);
    road.fill();
  }
  const roadUrl = roadC.toDataURL('image/png');

  // 5. Camper Van (subject)
  const [vanC, van] = makeCanvas(W, H);
  van.clearRect(0, 0, W, H);
  van.save();
  van.translate(W * 0.74, H * 0.68);
  // Shadow underneath van
  van.fillStyle = 'rgba(18, 12, 14, 0.55)';
  van.beginPath();
  van.ellipse(0, 56, 122, 16, 0, 0, Math.PI * 2);
  van.fill();

  // Cream upper roof
  van.fillStyle = '#FFF2DF';
  van.beginPath();
  van.roundRect(-114, -76, 226, 70, [26, 28, 8, 8]);
  van.fill();

  // Burnt-orange lower body
  const vanBodyGrad = van.createLinearGradient(-115, -14, 115, 48);
  vanBodyGrad.addColorStop(0, '#E97236');
  vanBodyGrad.addColorStop(1, '#BF4920');
  van.fillStyle = vanBodyGrad;
  van.beginPath();
  van.roundRect(-118, -14, 236, 58, [10, 12, 16, 16]);
  van.fill();

  // Chrome trim line
  van.fillStyle = '#F6D9B2';
  van.fillRect(-116, -15, 232, 4);

  // Side windows
  van.fillStyle = '#2B3A4D';
  van.beginPath();
  van.roundRect(-98, -62, 48, 38, 8);
  van.roundRect(-42, -62, 54, 38, 8);
  van.roundRect(22, -62, 54, 38, 8);
  van.roundRect(84, -60, 22, 36, [6, 14, 6, 6]);
  van.fill();

  // Window sky reflection highlight
  van.fillStyle = 'rgba(255, 210, 165, 0.25)';
  van.fillRect(-94, -58, 40, 14);
  van.fillRect(-38, -58, 46, 14);
  van.fillRect(26, -58, 46, 14);

  // Front headlight & bumper
  van.fillStyle = '#FFE9A3';
  van.beginPath();
  van.arc(112, 14, 8, 0, Math.PI * 2);
  van.fill();
  van.fillStyle = '#E5E7EB';
  van.beginPath();
  van.roundRect(-122, 34, 244, 10, 5);
  van.fill();

  // Wheels
  for (const wx of [-68, 66]) {
    van.fillStyle = '#1E1F26';
    van.beginPath();
    van.arc(wx, 44, 24, 0, Math.PI * 2);
    van.fill();
    van.fillStyle = '#F3E8D6';
    van.beginPath();
    van.arc(wx, 44, 13, 0, Math.PI * 2);
    van.fill();
    van.fillStyle = '#D96432';
    van.beginPath();
    van.arc(wx, 44, 5, 0, Math.PI * 2);
    van.fill();
  }
  van.restore();
  const vanUrl = vanC.toDataURL('image/png');

  // 6. Saguaro Cactus (foreground)
  const [cacC, cac] = makeCanvas(W, H);
  cac.clearRect(0, 0, W, H);
  cac.save();
  cac.translate(W * 0.51, H * 0.56);

  // Foreground desert mound soft shadow
  const cacShadow = cac.createRadialGradient(0, 152, 12, 0, 152, 132);
  cacShadow.addColorStop(0, 'rgba(38, 24, 18, 0.72)');
  cacShadow.addColorStop(0.6, 'rgba(49, 33, 27, 0.42)');
  cacShadow.addColorStop(1, 'rgba(49, 33, 27, 0)');
  cac.fillStyle = cacShadow;
  cac.save();
  cac.scale(1, 0.28);
  cac.beginPath();
  cac.arc(0, 152 / 0.28, 132, 0, Math.PI * 2);
  cac.fill();
  cac.restore();

  const cacGrad = cac.createLinearGradient(-40, -180, 40, 140);
  cacGrad.addColorStop(0, '#4E8F52');
  cacGrad.addColorStop(1, '#2D5935');
  cac.fillStyle = cacGrad;

  // Main trunk
  cac.beginPath();
  cac.roundRect(-24, -180, 48, 330, 24);
  cac.fill();

  // Left arm
  cac.beginPath();
  cac.roundRect(-84, -95, 68, 32, 16);
  cac.roundRect(-84, -155, 32, 85, 16);
  cac.fill();

  // Right arm
  cac.beginPath();
  cac.roundRect(16, -65, 68, 32, 16);
  cac.roundRect(52, -135, 32, 95, 16);
  cac.fill();

  // Vertical cactus ribs highlight
  cac.strokeStyle = 'rgba(174, 224, 158, 0.25)';
  cac.lineWidth = 3;
  cac.beginPath();
  cac.moveTo(-8, -162);
  cac.lineTo(-8, 135);
  cac.moveTo(8, -162);
  cac.lineTo(8, 135);
  cac.stroke();
  cac.restore();
  const cacUrl = cacC.toDataURL('image/png');

  // Composite original & thumbnail
  const [origC, orig] = makeCanvas(W, H);
  [skyC, mesaC, roadC, vanC, cacC].forEach((layerCanvas) => {
    orig.drawImage(layerCanvas, 0, 0);
  });
  const originalDataUrl = origC.toDataURL('image/jpeg', 0.9);

  const [thumbC, thumb] = makeCanvas(360, 240);
  thumb.drawImage(origC, 0, 0, 360, 240);
  const thumbnailDataUrl = thumbC.toDataURL('image/jpeg', 0.85);

  // Pre-baked depth & normal maps
  const [depthC, depthCtx] = makeCanvas(600, 400);
  const dGrad = depthCtx.createLinearGradient(0, 0, 0, 400);
  dGrad.addColorStop(0, '#121212');
  dGrad.addColorStop(0.55, '#4A4A4A');
  dGrad.addColorStop(1, '#B8B8B8');
  depthCtx.fillStyle = dGrad;
  depthCtx.fillRect(0, 0, 600, 400);
  depthCtx.fillStyle = '#D8D8D8';
  depthCtx.drawImage(vanC, 0, 0, 600, 400);
  depthCtx.globalCompositeOperation = 'source-over';
  depthCtx.fillStyle = '#FFFFFF';
  depthCtx.beginPath();
  depthCtx.roundRect(294, 128, 24, 165, 12);
  depthCtx.fill();
  const depthMapDataUrl = depthC.toDataURL('image/png');

  const [normC, normCtx] = makeCanvas(600, 400);
  const nGrad = normCtx.createLinearGradient(0, 0, 600, 400);
  nGrad.addColorStop(0, '#7884FF');
  nGrad.addColorStop(0.5, '#8A98FF');
  nGrad.addColorStop(1, '#9E7CFF');
  normCtx.fillStyle = nGrad;
  normCtx.fillRect(0, 0, 600, 400);
  const normalMapDataUrl = normC.toDataURL('image/png');

  const approxBytes = (url: string) => Math.round((url.length * 3) / 4);

  const rawLayers = [
    createDefaultLayer({
      id: 'dc-l1',
      name: 'Saguaro Cactus',
      role: 'foreground',
      depth: 1.0,
      sourceDataUrl: cacUrl,
      scale: 1.0,
      byteSize: approxBytes(cacUrl),
    }),
    createDefaultLayer({
      id: 'dc-l2',
      name: 'Camper Van',
      role: 'subject',
      depth: 0.78,
      sourceDataUrl: vanUrl,
      scale: 1.0,
      byteSize: approxBytes(vanUrl),
    }),
    createDefaultLayer({
      id: 'dc-l3',
      name: 'Road & Scrub',
      role: 'midground',
      depth: 0.55,
      sourceDataUrl: roadUrl,
      scale: 1.0,
      byteSize: approxBytes(roadUrl),
    }),
    {
      ...createDefaultLayer({
        id: 'dc-l4',
        name: '“Wander” Headline',
        role: 'text',
        depth: 0.38,
        sourceDataUrl: wanderUrl,
        scale: 1.0,
        byteSize: approxBytes(wanderUrl),
      }),
      text: wanderSpec,
    },
    createDefaultLayer({
      id: 'dc-l5',
      name: 'Far Mesas',
      role: 'far',
      depth: 0.22,
      sourceDataUrl: mesaUrl,
      scale: 1.0,
      byteSize: approxBytes(mesaUrl),
    }),
    createDefaultLayer({
      id: 'dc-l6',
      name: 'Golden Sky',
      role: 'background',
      depth: 0.0,
      sourceDataUrl: skyUrl,
      scale: 1.0,
      byteSize: approxBytes(skyUrl),
    }),
  ];

  const layers = assignIdentityColors(rawLayers);
  const now = Date.now();

  return {
    id: 'sample-desert-camper',
    name: 'Desert Camper — Golden Hour',
    createdAt: now - 3600_000,
    updatedAt: now,
    width: W,
    height: H,
    projection: 'flat',
    isSample: true,
    originalDataUrl,
    thumbnailDataUrl,
    depthMapDataUrl,
    normalMapDataUrl,
    palette: ['#E97236', '#2A2246', '#F5B567', '#4E8F52', '#7B4C5D'],
    altText: 'Retro orange camper van parked beside a tall saguaro cactus on a desert highway at golden hour.',
    seoDescription: 'Interactive 3D parallax desert sunset scene with layered saguaro cactus, camper van, typography, and mesas.',
    seoKeywords: ['desert', 'camper van', 'golden hour', 'parallax', 'road trip'],
    layers,
    scene: {
      spread: 0.62,
      parallax: 1.1,
      fov: 36,
      orbitDamping: 0.08,
      autoRotateOrbit: true,
      autoRotateSpeed: 0.7,
      interactionMode: 'mouse',
      autoOverscan: true,
      stageBg: 'ambient',
      floorShadow: true,
      outlineMode: 'auto',
      showLabels: true,
      projection: 'flat',
    },
    optics: {
      dofEnabled: false,
      focalDepth: 0.78,
      focalLayerId: 'dc-l2',
      aperture: 0.35,
      hazeColor: '#F2AE72',
      hazeDensity: 0.14,
      hazeFalloff: 1.4,
      shadowStrength: 0.25,
      shadowSoftness: 0.5,
      shadowDirX: -0.4,
      shadowDirY: 0.6,
      reliefStrength: 0,
    },
    motion: {
      preset: 'pendulum',
      format: '16:9-hd',
      customWidth: 1920,
      customHeight: 1080,
      durationSec: 6,
      fps: 30,
      seamlessLoop: true,
      keyframes: [
        { id: 'k1', t: 0, spread: 0.18, parallax: 1.1, focalDepth: 0.78, yawDeg: -5, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
        { id: 'k2', t: 0.5, spread: 0.52, parallax: 1.25, focalDepth: 0.55, yawDeg: 5, pitchDeg: -2, zoom: 1.06, easing: 'easeInOut' },
        { id: 'k3', t: 1, spread: 0.18, parallax: 1.1, focalDepth: 0.78, yawDeg: -5, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
      ],
    },
    stats: {
      quality: 'studio',
      modelUsed: 'Nano Banana 3',
      apiCalls: 9,
      durationSec: 38,
      fidelityPct: 99.2,
    },
  };
}
