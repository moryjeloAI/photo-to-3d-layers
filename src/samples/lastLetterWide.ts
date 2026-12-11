import type { Project } from '../types/frost';
import { assignIdentityColors, createDefaultLayer } from '../utils/frostMath';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function drawRoundedStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fill();
}

export function buildLastLetterWideSample(): Project {
  const W = 1344;
  const H = 756;

  // 1. Background: Snowy Train Station (16:9 widescreen evening hall)
  const [bgC, bg] = makeCanvas(W, H);
  const skyGrad = bg.createLinearGradient(0, 0, 0, H * 0.72);
  skyGrad.addColorStop(0, '#0F1529');
  skyGrad.addColorStop(0.55, '#1D2948');
  skyGrad.addColorStop(1, '#313F63');
  bg.fillStyle = skyGrad;
  bg.fillRect(0, 0, W, H);

  // Warm arched station windows
  const archCenters = [W * 0.16, W * 0.5, W * 0.84];
  for (const ax of archCenters) {
    const winW = 240;
    const winH = 380;
    const topY = 92;
    const winGrad = bg.createLinearGradient(0, topY, 0, topY + winH);
    winGrad.addColorStop(0, 'rgba(62, 86, 134, 0.75)');
    winGrad.addColorStop(0.65, 'rgba(146, 168, 212, 0.45)');
    winGrad.addColorStop(1, 'rgba(252, 206, 138, 0.55)');
    bg.fillStyle = winGrad;
    bg.beginPath();
    bg.arc(ax, topY + winW / 2, winW / 2, Math.PI, 0);
    bg.lineTo(ax + winW / 2, topY + winH);
    bg.lineTo(ax - winW / 2, topY + winH);
    bg.closePath();
    bg.fill();

    // Window mullions
    bg.strokeStyle = '#182038';
    bg.lineWidth = 7;
    bg.stroke();
    bg.beginPath();
    bg.moveTo(ax, topY);
    bg.lineTo(ax, topY + winH);
    bg.moveTo(ax - winW / 2, topY + winW / 2);
    bg.lineTo(ax + winW / 2, topY + winW / 2);
    bg.moveTo(ax - winW / 2, topY + winH * 0.68);
    bg.lineTo(ax + winW / 2, topY + winH * 0.68);
    bg.stroke();
  }

  // Station brick/stone columns & vaulted ceiling beams
  bg.fillStyle = '#161C30';
  for (const colX of [0, 326, 774, 1226]) {
    bg.fillRect(colX, 0, 118, H * 0.7);
  }
  bg.fillStyle = '#111626';
  bg.fillRect(0, 0, W, 62);

  // Warm hanging station lanterns
  for (const lx of [385, 833]) {
    bg.strokeStyle = '#2A314A';
    bg.lineWidth = 4;
    bg.beginPath();
    bg.moveTo(lx, 58);
    bg.lineTo(lx, 175);
    bg.stroke();

    const glow = bg.createRadialGradient(lx, 195, 8, lx, 195, 135);
    glow.addColorStop(0, 'rgba(255, 232, 165, 0.95)');
    glow.addColorStop(0.28, 'rgba(249, 186, 102, 0.42)');
    glow.addColorStop(1, 'rgba(249, 186, 102, 0)');
    bg.fillStyle = glow;
    bg.beginPath();
    bg.arc(lx, 195, 135, 0, Math.PI * 2);
    bg.fill();

    bg.fillStyle = '#FFE8A6';
    bg.beginPath();
    bg.roundRect(lx - 14, 176, 28, 36, 8);
    bg.fill();
  }

  // Snowy stone station platform
  const floorGrad = bg.createLinearGradient(0, H * 0.66, 0, H);
  floorGrad.addColorStop(0, '#515D7A');
  floorGrad.addColorStop(0.35, '#8A98B8');
  floorGrad.addColorStop(1, '#CED8EA');
  bg.fillStyle = floorGrad;
  bg.fillRect(0, H * 0.66, W, H * 0.34);

  // Platform cobblestones / warm lantern reflections
  const refGlow = bg.createRadialGradient(W * 0.5, H * 0.74, 20, W * 0.5, H * 0.74, 420);
  refGlow.addColorStop(0, 'rgba(255, 208, 138, 0.25)');
  refGlow.addColorStop(1, 'rgba(255, 208, 138, 0)');
  bg.fillStyle = refGlow;
  bg.fillRect(0, H * 0.66, W, H * 0.34);

  // Gentle falling snow flecks
  bg.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (let i = 0; i < 95; i++) {
    const sx = ((i * 197 + 43) % W);
    const sy = ((i * 131 + 29) % Math.round(H * 0.85));
    const r = (i % 3) + 1.2;
    bg.beginPath();
    bg.arc(sx, sy, r, 0, Math.PI * 2);
    bg.fill();
  }
  const bgUrl = bgC.toDataURL('image/jpeg', 0.92);

  // 2. Far: Christmas Tree & Gifts (far-right midground)
  const [treeC, tree] = makeCanvas(W, H);
  tree.clearRect(0, 0, W, H);
  const tx = W * 0.85;
  const ty = H * 0.73;

  // Floor contact shadow
  tree.fillStyle = 'rgba(16, 20, 36, 0.35)';
  tree.beginPath();
  tree.ellipse(tx, ty + 14, 120, 22, 0, 0, Math.PI * 2);
  tree.fill();

  // Trunk
  tree.fillStyle = '#4A2F22';
  tree.fillRect(tx - 16, ty - 42, 32, 54);

  // Layered evergreen tiers
  const tiers = [
    { y: ty - 35, w: 122, h: 125, c1: '#2A5942', c2: '#1B3B2B' },
    { y: ty - 115, w: 98, h: 115, c1: '#31684D', c2: '#1F4533' },
    { y: ty - 190, w: 74, h: 105, c1: '#3B7859', c2: '#25503B' },
    { y: ty - 255, w: 48, h: 90, c1: '#448A67', c2: '#2C5C44' },
  ];
  for (const t of tiers) {
    const g = tree.createLinearGradient(tx - t.w, t.y - t.h, tx + t.w, t.y);
    g.addColorStop(0, t.c1);
    g.addColorStop(1, t.c2);
    tree.fillStyle = g;
    tree.beginPath();
    tree.moveTo(tx, t.y - t.h);
    tree.quadraticCurveTo(tx + t.w * 0.65, t.y - t.h * 0.25, tx + t.w, t.y);
    tree.quadraticCurveTo(tx, t.y + 18, tx - t.w, t.y);
    tree.quadraticCurveTo(tx - t.w * 0.65, t.y - t.h * 0.25, tx, t.y - t.h);
    tree.closePath();
    tree.fill();
  }

  // Ornaments & warm fairy lights
  const bulbs = [
    [-24, -270, '#FFD86B'], [18, -245, '#FF6B7D'], [-38, -205, '#7CB6FF'],
    [28, -195, '#FFD86B'], [-10, -165, '#FF9E6D'], [-56, -135, '#FF6B7D'],
    [45, -128, '#7CB6FF'], [8, -110, '#FFD86B'], [-76, -65, '#FFD86B'],
    [-25, -62, '#7CB6FF'], [34, -58, '#FF6B7D'], [74, -64, '#FFD86B'],
  ] as const;
  for (const [bx, by, col] of bulbs) {
    const lg = tree.createRadialGradient(tx + bx, ty + by, 1, tx + bx, ty + by, 18);
    lg.addColorStop(0, col);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    tree.fillStyle = lg;
    tree.beginPath();
    tree.arc(tx + bx, ty + by, 18, 0, Math.PI * 2);
    tree.fill();
    tree.fillStyle = col;
    tree.beginPath();
    tree.arc(tx + bx, ty + by, 7, 0, Math.PI * 2);
    tree.fill();
  }

  // Gold tree topper star
  tree.fillStyle = '#FFE074';
  drawRoundedStar(tree, tx, ty - 348, 5, 22, 9);

  // Wrapped gifts beneath tree
  const gifts = [
    { x: tx - 86, y: ty - 18, w: 54, h: 42, body: '#D9536F', ribbon: '#FFE074' },
    { x: tx - 26, y: ty - 8, w: 48, h: 36, body: '#4C7ED9', ribbon: '#FFFFFF' },
    { x: tx + 32, y: ty - 22, w: 58, h: 46, body: '#E5A93C', ribbon: '#C93B52' },
  ];
  for (const gf of gifts) {
    tree.fillStyle = gf.body;
    tree.beginPath();
    tree.roundRect(gf.x, gf.y, gf.w, gf.h, 6);
    tree.fill();
    tree.fillStyle = gf.ribbon;
    tree.fillRect(gf.x + gf.w / 2 - 4, gf.y, 8, gf.h);
    tree.fillRect(gf.x, gf.y + gf.h / 2 - 4, gf.w, 8);
  }
  const treeUrl = treeC.toDataURL('image/png');

  // 3. Midground: Vintage Luggage Trolley (left)
  const [trlC, trl] = makeCanvas(W, H);
  trl.clearRect(0, 0, W, H);
  const trX = W * 0.19;
  const trY = H * 0.76;

  trl.fillStyle = 'rgba(15, 18, 34, 0.36)';
  trl.beginPath();
  trl.ellipse(trX, trY + 18, 128, 22, 0, 0, Math.PI * 2);
  trl.fill();

  // Suitcases stacked on deck
  // Bottom trunk
  trl.fillStyle = '#7A4B31';
  trl.beginPath();
  trl.roundRect(trX - 78, trY - 82, 146, 62, 10);
  trl.fill();
  trl.fillStyle = '#C9964C';
  trl.fillRect(trX - 48, trY - 82, 10, 62);
  trl.fillRect(trX + 30, trY - 82, 10, 62);

  // Middle mustard suitcase
  trl.fillStyle = '#D99E46';
  trl.beginPath();
  trl.roundRect(trX - 64, trY - 134, 114, 50, 9);
  trl.fill();
  trl.fillStyle = '#623A24';
  trl.fillRect(trX - 38, trY - 134, 8, 50);
  trl.fillRect(trX + 18, trY - 134, 8, 50);

  // Top teal hatbox/parcel
  trl.fillStyle = '#4B7D8C';
  trl.beginPath();
  trl.roundRect(trX - 42, trY - 172, 74, 36, 8);
  trl.fill();
  trl.fillStyle = '#F5DFC2';
  trl.fillRect(trX - 10, trY - 172, 10, 36);

  // Brass arch handle frame & cart base
  trl.strokeStyle = '#DFB468';
  trl.lineWidth = 7;
  trl.beginPath();
  trl.moveTo(trX - 88, trY - 14);
  trl.lineTo(trX - 88, trY - 175);
  trl.arc(trX - 4, trY - 175, 84, Math.PI, 0);
  trl.lineTo(trX + 80, trY - 14);
  trl.stroke();

  trl.fillStyle = '#3B2822';
  trl.beginPath();
  trl.roundRect(trX - 102, trY - 22, 200, 18, 6);
  trl.fill();

  // Brass trolley wheels
  for (const wx of [trX - 72, trX + 66]) {
    trl.fillStyle = '#202432';
    trl.beginPath();
    trl.arc(wx, trY + 4, 20, 0, Math.PI * 2);
    trl.fill();
    trl.fillStyle = '#DFB468';
    trl.beginPath();
    trl.arc(wx, trY + 4, 8, 0, Math.PI * 2);
    trl.fill();
  }
  const trolleyUrl = trlC.toDataURL('image/png');

  // 4. Subject: Purple & Pink Characters (Richly articulated parts: head, ears, scarf/outfit, arms, legs)
  const [chrC, chr] = makeCanvas(W, H);
  chr.clearRect(0, 0, W, H);
  const baseFloorY = H * 0.8;

  // Ground shadow under both creatures
  chr.fillStyle = 'rgba(14, 16, 30, 0.42)';
  chr.beginPath();
  chr.ellipse(W * 0.5, baseFloorY + 12, 195, 26, 0, 0, Math.PI * 2);
  chr.fill();

  // --- Tall Purple Creature (Left: x = W * 0.43) ---
  const px = W * 0.425;
  const py = baseFloorY;

  // Legs & boots
  chr.fillStyle = '#5B4084';
  chr.beginPath();
  chr.roundRect(px - 36, py - 95, 26, 78, 13);
  chr.roundRect(px + 10, py - 95, 26, 78, 13);
  chr.fill();
  chr.fillStyle = '#2A233A';
  chr.beginPath();
  chr.roundRect(px - 42, py - 24, 36, 26, 10);
  chr.roundRect(px + 6, py - 24, 36, 26, 10);
  chr.fill();

  // Arms
  chr.fillStyle = '#7353A3';
  chr.beginPath();
  chr.roundRect(px - 86, py - 235, 34, 112, 17);
  chr.roundRect(px + 52, py - 235, 34, 112, 17);
  chr.fill();

  // Coat / Outfit torso (deep indigo-plum coat with gold buttons)
  const coatGrad = chr.createLinearGradient(px - 60, py - 260, px + 60, py - 80);
  coatGrad.addColorStop(0, '#44528A');
  coatGrad.addColorStop(1, '#2B335C');
  chr.fillStyle = coatGrad;
  chr.beginPath();
  chr.roundRect(px - 62, py - 255, 124, 175, 34);
  chr.fill();
  chr.fillStyle = '#F0C76B';
  for (const by of [py - 205, py - 168, py - 131]) {
    chr.beginPath();
    chr.arc(px, by, 5.5, 0, Math.PI * 2);
    chr.fill();
  }

  // Head & ears
  const pHeadGrad = chr.createRadialGradient(px - 10, py - 320, 12, px, py - 310, 74);
  pHeadGrad.addColorStop(0, '#9B7BD1');
  pHeadGrad.addColorStop(1, '#6C4B9E');
  chr.fillStyle = pHeadGrad;
  chr.beginPath();
  chr.ellipse(px - 40, py - 355, 16, 30, -0.35, 0, Math.PI * 2);
  chr.ellipse(px + 40, py - 355, 16, 30, 0.35, 0, Math.PI * 2);
  chr.fill();
  chr.beginPath();
  chr.arc(px, py - 310, 60, 0, Math.PI * 2);
  chr.fill();

  // Knit mustard scarf
  chr.fillStyle = '#E5A949';
  chr.beginPath();
  chr.roundRect(px - 52, py - 266, 104, 28, 14);
  chr.roundRect(px + 12, py - 252, 26, 72, 12);
  chr.fill();

  // Purple creature eyes & smile
  chr.fillStyle = '#FFFFFF';
  chr.beginPath();
  chr.arc(px - 19, py - 314, 11, 0, Math.PI * 2);
  chr.arc(px + 19, py - 314, 11, 0, Math.PI * 2);
  chr.fill();
  chr.fillStyle = '#191B29';
  chr.beginPath();
  chr.arc(px - 17, py - 314, 6, 0, Math.PI * 2);
  chr.arc(px + 21, py - 314, 6, 0, Math.PI * 2);
  chr.fill();
  chr.strokeStyle = '#331E54';
  chr.lineWidth = 4;
  chr.lineCap = 'round';
  chr.beginPath();
  chr.arc(px, py - 294, 13, 0.15 * Math.PI, 0.85 * Math.PI);
  chr.stroke();

  // --- Pink Creature (Right: x = W * 0.565, shorter, distinct head, arms, teal outfit, legs) ---
  const kx = W * 0.568;
  const ky = baseFloorY;

  // Legs & crimson boots
  chr.fillStyle = '#D96D88';
  chr.beginPath();
  chr.roundRect(kx - 30, ky - 72, 22, 56, 11);
  chr.roundRect(kx + 8, ky - 72, 22, 56, 11);
  chr.fill();
  chr.fillStyle = '#9E2E4D';
  chr.beginPath();
  chr.roundRect(kx - 35, ky - 22, 30, 22, 9);
  chr.roundRect(kx + 5, ky - 22, 30, 22, 9);
  chr.fill();

  // Left & right pink arms (left arm holding cream sealed envelope!)
  chr.fillStyle = '#F28AA3';
  chr.beginPath();
  chr.roundRect(kx - 76, ky - 182, 28, 86, 14);
  chr.roundRect(kx + 48, ky - 182, 28, 86, 14);
  chr.fill();

  // Cozy mint-teal knitted sweater / Outfit
  const sweaterGrad = chr.createLinearGradient(kx - 52, ky - 196, kx + 52, ky - 62);
  sweaterGrad.addColorStop(0, '#4AB3A8');
  sweaterGrad.addColorStop(1, '#2D7D7A');
  chr.fillStyle = sweaterGrad;
  chr.beginPath();
  chr.roundRect(kx - 52, ky - 196, 104, 132, 32);
  chr.fill();

  // Cream collar & pocket stripe on outfit
  chr.fillStyle = '#FFF3DF';
  chr.beginPath();
  chr.roundRect(kx - 38, ky - 142, 76, 14, 7);
  chr.fill();

  // Sealed letter held in hand (with red wax seal)
  chr.save();
  chr.translate(kx - 72, ky - 108);
  chr.rotate(-0.2);
  chr.fillStyle = '#FFF7E8';
  chr.beginPath();
  chr.roundRect(-22, -16, 44, 30, 4);
  chr.fill();
  chr.strokeStyle = '#D8BFA0';
  chr.lineWidth = 2;
  chr.stroke();
  chr.fillStyle = '#D94356';
  chr.beginPath();
  chr.arc(0, 0, 5.5, 0, Math.PI * 2);
  chr.fill();
  chr.restore();

  // Pink Creature Head & tall bunny-like fuzzy ears
  const kHeadGrad = chr.createRadialGradient(kx - 8, ky - 252, 10, kx, ky - 242, 66);
  kHeadGrad.addColorStop(0, '#FFAEBE');
  kHeadGrad.addColorStop(1, '#E8738E');
  chr.fillStyle = kHeadGrad;
  chr.beginPath();
  chr.ellipse(kx - 28, ky - 306, 14, 34, -0.18, 0, Math.PI * 2);
  chr.ellipse(kx + 28, ky - 306, 14, 34, 0.18, 0, Math.PI * 2);
  chr.fill();

  chr.beginPath();
  chr.ellipse(kx, ky - 244, 56, 52, 0, 0, Math.PI * 2);
  chr.fill();

  // Inner ear blush
  chr.fillStyle = '#FFD3DC';
  chr.beginPath();
  chr.ellipse(kx - 28, ky - 306, 7, 22, -0.18, 0, Math.PI * 2);
  chr.ellipse(kx + 28, ky - 306, 7, 22, 0.18, 0, Math.PI * 2);
  chr.fill();

  // Cheek blush & bright expressive eyes
  chr.fillStyle = 'rgba(255, 92, 130, 0.38)';
  chr.beginPath();
  chr.ellipse(kx - 30, ky - 233, 10, 6, 0, 0, Math.PI * 2);
  chr.ellipse(kx + 30, ky - 233, 10, 6, 0, 0, Math.PI * 2);
  chr.fill();

  chr.fillStyle = '#FFFFFF';
  chr.beginPath();
  chr.arc(kx - 18, ky - 250, 11, 0, Math.PI * 2);
  chr.arc(kx + 18, ky - 250, 11, 0, Math.PI * 2);
  chr.fill();
  chr.fillStyle = '#1E1A2B';
  chr.beginPath();
  chr.arc(kx - 16, ky - 250, 6, 0, Math.PI * 2);
  chr.arc(kx + 16, ky - 250, 6, 0, Math.PI * 2);
  chr.fill();
  chr.fillStyle = '#FFFFFF';
  chr.beginPath();
  chr.arc(kx - 18, ky - 252, 2.2, 0, Math.PI * 2);
  chr.arc(kx + 14, ky - 252, 2.2, 0, Math.PI * 2);
  chr.fill();

  chr.strokeStyle = '#732941';
  chr.lineWidth = 3.5;
  chr.lineCap = 'round';
  chr.beginPath();
  chr.arc(kx, ky - 232, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  chr.stroke();

  const charactersUrl = chrC.toDataURL('image/png');

  // 5. Foreground: Title Typography ("THE LAST LETTER")
  const [ttlC, ttl] = makeCanvas(W, H);
  ttl.clearRect(0, 0, W, H);
  ttl.textAlign = 'center';
  ttl.textBaseline = 'middle';

  ttl.shadowColor = 'rgba(10, 14, 28, 0.65)';
  ttl.shadowBlur = 18;
  ttl.shadowOffsetY = 6;
  ttl.fillStyle = '#FFF5E1';
  ttl.font = '700 62px Georgia, "Times New Roman", serif';
  ttl.fillText('THE LAST LETTER', W * 0.5, 86);

  ttl.shadowBlur = 8;
  ttl.fillStyle = 'rgba(255, 224, 178, 0.88)';
  ttl.font = 'italic 20px Georgia, "Times New Roman", serif';
  ttl.fillText('A Winter Station Story', W * 0.5, 128);
  const titleUrl = ttlC.toDataURL('image/png');

  // Composite original & thumbnail from the real rendered layers
  const [origC, orig] = makeCanvas(W, H);
  [bgC, treeC, trlC, chrC, ttlC].forEach((c) => {
    orig.drawImage(c, 0, 0);
  });
  const originalDataUrl = origC.toDataURL('image/jpeg', 0.92);

  const [thumbC, thumb] = makeCanvas(384, 216);
  thumb.drawImage(origC, 0, 0, 384, 216);
  const thumbnailDataUrl = thumbC.toDataURL('image/jpeg', 0.86);

  // Pre-baked procedural depth preview map matching layer layout
  const [depthC, depthCtx] = makeCanvas(640, 360);
  const dGrad = depthCtx.createLinearGradient(0, 0, 0, 360);
  dGrad.addColorStop(0, '#101218');
  dGrad.addColorStop(0.6, '#282D38');
  dGrad.addColorStop(1, '#4A505E');
  depthCtx.fillStyle = dGrad;
  depthCtx.fillRect(0, 0, 640, 360);
  depthCtx.fillStyle = '#626876';
  depthCtx.beginPath();
  depthCtx.moveTo(540, 120);
  depthCtx.lineTo(615, 290);
  depthCtx.lineTo(465, 290);
  depthCtx.closePath();
  depthCtx.fill();
  depthCtx.fillStyle = '#9298A6';
  depthCtx.fillRect(92, 165, 115, 118);
  depthCtx.fillStyle = '#D0D4DC';
  depthCtx.beginPath();
  depthCtx.roundRect(245, 78, 72, 215, 24);
  depthCtx.roundRect(338, 126, 68, 165, 22);
  depthCtx.fill();
  depthCtx.fillStyle = '#FFFFFF';
  depthCtx.fillRect(210, 26, 220, 42);
  const depthMapDataUrl = depthC.toDataURL('image/png');

  // Pre-baked procedural normal map preview
  const [normC, normCtx] = makeCanvas(640, 360);
  const nGrad = normCtx.createLinearGradient(0, 0, 640, 360);
  nGrad.addColorStop(0, '#7884FF');
  nGrad.addColorStop(0.5, '#8896FF');
  nGrad.addColorStop(1, '#9E7CFF');
  normCtx.fillStyle = nGrad;
  normCtx.fillRect(0, 0, 640, 360);
  const normalMapDataUrl = normC.toDataURL('image/png');

  const approxBytes = (url: string) => Math.round((url.length * 3) / 4);

  const rawLayers = [
    createDefaultLayer({
      id: 'll-l1',
      name: 'Title Typography',
      role: 'foreground',
      depth: 1.0,
      sourceDataUrl: titleUrl,
      scale: 1.0,
      byteSize: approxBytes(titleUrl),
    }),
    createDefaultLayer({
      id: 'll-l2',
      name: 'Purple & Pink Characters',
      role: 'subject',
      depth: 0.76,
      sourceDataUrl: charactersUrl,
      scale: 1.0,
      byteSize: approxBytes(charactersUrl),
    }),
    createDefaultLayer({
      id: 'll-l3',
      name: 'Luggage Trolley',
      role: 'midground',
      depth: 0.52,
      sourceDataUrl: trolleyUrl,
      scale: 1.0,
      byteSize: approxBytes(trolleyUrl),
    }),
    createDefaultLayer({
      id: 'll-l4',
      name: 'Christmas Tree & Gifts',
      role: 'far',
      depth: 0.3,
      sourceDataUrl: treeUrl,
      scale: 1.0,
      byteSize: approxBytes(treeUrl),
    }),
    createDefaultLayer({
      id: 'll-l5',
      name: 'Snowy Train Station',
      role: 'background',
      depth: 0.0,
      sourceDataUrl: bgUrl,
      scale: 1.0,
      byteSize: approxBytes(bgUrl),
    }),
  ];

  const layers = assignIdentityColors(rawLayers);
  const now = Date.now();

  return {
    id: 'sample-last-letter-16x9',
    name: 'The Last Letter — 16:9',
    createdAt: now - 1800_000,
    updatedAt: now,
    width: W,
    height: H,
    projection: 'flat',
    isSample: true,
    originalDataUrl,
    thumbnailDataUrl,
    depthMapDataUrl,
    normalMapDataUrl,
    palette: ['#7B5BA6', '#E490A4', '#4AB3A8', '#D9A76A', '#1D2948'],
    altText:
      'Widescreen 16:9 animated film poster for "The Last Letter" featuring a purple and pink creature beside a luggage trolley and Christmas tree in a snowy train station.',
    seoDescription:
      'Interactive 16:9 3D parallax poster decomposition with title typography, purple and pink creatures, luggage trolley, Christmas tree, and snowy station background.',
    seoKeywords: ['the last letter', '16:9 poster', 'parallax', 'christmas station', 'layered scene'],
    layers,
    scene: {
      spread: 0.56,
      parallax: 1.1,
      fov: 36,
      orbitDamping: 0.08,
      autoRotateOrbit: true,
      autoRotateSpeed: 0.65,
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
      focalDepth: 0.76,
      focalLayerId: 'll-l2',
      aperture: 0.35,
      hazeColor: '#AFC0FF',
      hazeDensity: 0.1,
      hazeFalloff: 1.4,
      shadowStrength: 0.25,
      shadowSoftness: 0.5,
      shadowDirX: -0.35,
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
        { id: 'k1', t: 0, spread: 0.18, parallax: 1.1, focalDepth: 0.76, yawDeg: -4, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
        { id: 'k2', t: 0.5, spread: 0.56, parallax: 1.25, focalDepth: 0.52, yawDeg: 4, pitchDeg: -2, zoom: 1.05, easing: 'easeInOut' },
        { id: 'k3', t: 1, spread: 0.18, parallax: 1.1, focalDepth: 0.76, yawDeg: -4, pitchDeg: 2, zoom: 1, easing: 'easeInOut' },
      ],
    },
    stats: {
      quality: 'studio',
      modelUsed: 'Nano Banana 3',
      apiCalls: 2,
      durationSec: 18,
      fidelityPct: 99.6,
    },
  };
}
