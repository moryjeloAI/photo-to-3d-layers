import JSZip from 'jszip';
import type { Project } from '../types/frost';
import { slugifyName, sortLayersFrontToBack } from '../utils/frostMath';
import { dataUrlToUint8Array, triggerBlobDownload } from './zip';

export interface EmbedOptions {
  hover: boolean;
  scroll: boolean;
  gyro: boolean;
  autoplay: boolean;
  intensity: number; // 0..2.5
  smoothing: number; // 0.05..0.3
  maxTilt: number; // 1..12
  format: 'webp' | 'avif' | 'png';
  quality: number; // 0.5..1.0
  maxWidth: 1280 | 1920 | 2560 | 3840;
  lazyLoad: boolean;
  reducedMotionPoster: boolean;
  altText: string;
  radius: number;
  background: string;
  includeHotspots: boolean;
}

export function defaultEmbedOptions(project: Project): EmbedOptions {
  return {
    hover: true,
    scroll: false,
    gyro: true,
    autoplay: false,
    intensity: project.scene.parallax,
    smoothing: 0.14,
    maxTilt: 5,
    format: 'webp',
    quality: 0.86,
    maxWidth: 1920,
    lazyLoad: true,
    reducedMotionPoster: true,
    altText: project.altText || `${project.name} interactive 3D parallax scene`,
    radius: 20,
    background: '#0C0D12',
    includeHotspots: true,
  };
}

async function encodeLayerForEmbed(
  dataUrl: string,
  maxWidth: number,
  format: 'webp' | 'avif' | 'png',
  quality: number
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode layer for web embed'));
    el.src = dataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(16, Math.round(img.width * scale));
  const h = Math.max(16, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const mime =
    format === 'avif' ? 'image/avif' : format === 'webp' ? 'image/webp' : 'image/png';
  const out = canvas.toDataURL(mime, quality);
  // Some browsers fallback image/avif to image/png automatically
  return out;
}

export function estimateEmbedBudgetKb(project: Project, opts: EmbedOptions): number {
  const visible = project.layers.filter((l) => l.visible).length;
  const scaleFactor = (opts.maxWidth / 1920) * (opts.maxWidth / 1920);
  const fmtFactor = opts.format === 'avif' ? 0.45 : opts.format === 'webp' ? 0.62 : 1.9;
  const perLayerKb = 48 * scaleFactor * fmtFactor * opts.quality;
  return Math.max(24, Math.round(visible * perLayerKb + 6));
}

export async function generateSingleHtmlEmbed(
  project: Project,
  opts: EmbedOptions
): Promise<string> {
  const visible = [...sortLayersFrontToBack(project.layers)].filter((l) => l.visible).reverse();
  const encodedLayers = await Promise.all(
    visible.map(async (l) => ({
      name: l.name,
      depth: l.depth,
      opacity: l.opacity,
      scale: l.scale,
      src: await encodeLayerForEmbed(l.sourceDataUrl, opts.maxWidth, opts.format, opts.quality),
      hotspots: opts.includeHotspots ? l.hotspots ?? [] : [],
    }))
  );

  const poster = await encodeLayerForEmbed(
    project.originalDataUrl,
    Math.min(1920, opts.maxWidth),
    opts.format,
    opts.quality
  );

  const config = {
    aspect: `${project.width} / ${project.height}`,
    hover: opts.hover,
    scroll: opts.scroll,
    gyro: opts.gyro,
    autoplay: opts.autoplay,
    intensity: opts.intensity,
    smoothing: opts.smoothing,
    maxTilt: opts.maxTilt,
    radius: opts.radius,
    background: opts.background,
    reducedMotionPoster: opts.reducedMotionPoster,
    layers: encodedLayers,
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${project.name} — Interactive Parallax</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:grid;place-items:center;background:#0a0b0f;font-family:system-ui,-apple-system,sans-serif;padding:24px}
  .lxs-wrap{position:relative;width:min(100%,1120px);aspect-ratio:${project.width}/${project.height};border-radius:${opts.radius}px;overflow:hidden;background:${opts.background};box-shadow:0 30px 70px -24px rgba(0,0,0,.65);perspective:1100px}
  .lxs-stage{position:absolute;inset:0;transform-style:preserve-3d}
  .lxs-layer{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;will-change:transform;pointer-events:none}
  .lxs-gyro{position:absolute;right:14px;bottom:14px;z-index:20;padding:7px 12px;border-radius:999px;background:rgba(16,18,24,.7);color:#fff;border:1px solid rgba(255,255,255,.22);font-size:12px;backdrop-filter:blur(12px);cursor:pointer;display:none}
  .lxs-pin{position:absolute;z-index:15;width:18px;height:18px;border-radius:999px;background:#fff;border:2px solid #0c0d12;transform:translate(-50%,-50%);cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.45)}
  .lxs-tip{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);background:rgba(18,20,28,.86);color:#fff;padding:6px 12px;border-radius:10px;font-size:12px;white-space:nowrap;display:none}
  .lxs-pin:hover .lxs-tip{display:block}
</style>
</head>
<body>
<div class="lxs-wrap" id="lxs-root" role="img" aria-label="${opts.altText.replace(/"/g, '&quot;')}">
  <div class="lxs-stage" id="lxs-stage"></div>
  <button class="lxs-gyro" id="lxs-gyro">Tap to enable motion</button>
  <noscript><img src="${poster}" alt="${opts.altText.replace(/"/g, '&quot;')}" style="width:100%;height:100%;object-fit:cover" /></noscript>
</div>
<script>
const CONFIG = ${JSON.stringify(config)};
(() => {
  const root = document.getElementById('lxs-root');
  const stage = document.getElementById('lxs-stage');
  const gyroBtn = document.getElementById('lxs-gyro');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced && CONFIG.reducedMotionPoster) {
    const img = document.createElement('img');
    img.src = ${JSON.stringify(poster)};
    img.className = 'lxs-layer';
    stage.appendChild(img);
    return;
  }
  const nodes = CONFIG.layers.map((l, idx) => {
    const img = document.createElement('img');
    img.src = l.src;
    img.alt = l.name;
    img.loading = ${opts.lazyLoad ? "'lazy'" : "'eager'"};
    img.className = 'lxs-layer';
    img.style.opacity = String(l.opacity);
    img.style.zIndex = String(idx + 1);
    stage.appendChild(img);
    (l.hotspots || []).forEach(h => {
      const pin = document.createElement('div');
      pin.className = 'lxs-pin';
      pin.style.left = (h.x * 100) + '%';
      pin.style.top = (h.y * 100) + '%';
      pin.innerHTML = '<span class="lxs-tip">' + h.title + '</span>';
      if (h.url) pin.onclick = () => location.assign(h.url);
      stage.appendChild(pin);
    });
    return { el: img, depth: l.depth, scale: Math.max(1.04, l.scale) };
  });
  let tx = 0, ty = 0, cx = 0, cy = 0, scrollP = 0;
  if (CONFIG.hover) {
    root.addEventListener('pointermove', e => {
      const r = root.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    });
    root.addEventListener('pointerleave', () => { tx = 0; ty = 0; });
  }
  if (CONFIG.scroll) {
    window.addEventListener('scroll', () => {
      const r = root.getBoundingClientRect();
      scrollP = Math.max(-1, Math.min(1, (window.innerHeight * 0.5 - (r.top + r.height * 0.5)) / window.innerHeight));
    }, { passive: true });
  }
  if (CONFIG.gyro && typeof DeviceOrientationEvent !== 'undefined') {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      gyroBtn.style.display = 'block';
      gyroBtn.onclick = async () => {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === 'granted') {
          gyroBtn.style.display = 'none';
          window.addEventListener('deviceorientation', e => {
            tx = Math.max(-1, Math.min(1, (e.gamma || 0) / 30));
            ty = Math.max(-1, Math.min(1, ((e.beta || 0) - 35) / 30));
          });
        }
      };
    } else {
      window.addEventListener('deviceorientation', e => {
        if (e.gamma != null) tx = Math.max(-1, Math.min(1, e.gamma / 30));
        if (e.beta != null) ty = Math.max(-1, Math.min(1, (e.beta - 35) / 30));
      });
    }
  }
  new ResizeObserver(() => {}).observe(root);
  function frame(now) {
    if (CONFIG.autoplay && Math.abs(tx) < 0.01 && Math.abs(ty) < 0.01) {
      tx = Math.sin(now * 0.0008) * 0.45;
      ty = Math.cos(now * 0.0006) * 0.25;
    }
    cx += (tx - cx) * CONFIG.smoothing;
    cy += (ty - cy) * CONFIG.smoothing;
    nodes.forEach(n => {
      const shift = (n.depth - 0.35) * 24 * CONFIG.intensity;
      const sx = -cx * shift;
      const sy = -cy * shift + scrollP * n.depth * 18;
      n.el.style.transform = 'translate3d(' + sx.toFixed(2) + 'px,' + sy.toFixed(2) + 'px,0) scale(' + n.scale + ')';
    });
    stage.style.transform = 'rotateY(' + (cx * CONFIG.maxTilt * 0.5).toFixed(2) + 'deg) rotateX(' + (-cy * CONFIG.maxTilt * 0.5).toFixed(2) + 'deg)';
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`;
}

export async function exportWebComponentZip(project: Project, opts: EmbedOptions): Promise<void> {
  const zip = new JSZip();
  const visible = [...sortLayersFrontToBack(project.layers)].filter((l) => l.visible).reverse();
  const manifestLayers = [];

  for (let i = 0; i < visible.length; i++) {
    const l = visible[i];
    const encoded = await encodeLayerForEmbed(l.sourceDataUrl, opts.maxWidth, opts.format, opts.quality);
    const ext = opts.format === 'png' ? 'png' : 'webp';
    const file = `layers/${String(i + 1).padStart(2, '0')}_${slugifyName(l.name)}.${ext}`;
    zip.file(file, await dataUrlToUint8Array(encoded));
    manifestLayers.push({ name: l.name, depth: l.depth, opacity: l.opacity, scale: l.scale, src: file });
  }

  zip.file(
    'manifest.json',
    JSON.stringify({ width: project.width, height: project.height, alt: opts.altText, layers: manifestLayers }, null, 2)
  );

  zip.file(
    'layer-explode.js',
    `class LayerExplodeElement extends HTMLElement {
  async connectedCallback() {
    const src = this.getAttribute('src') || 'manifest.json';
    const mode = this.getAttribute('mode') || 'hover';
    const res = await fetch(src);
    const data = await res.json();
    const base = src.slice(0, src.lastIndexOf('/') + 1);
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = \`<style>:host{display:block;position:relative;overflow:hidden;border-radius:${opts.radius}px;aspect-ratio:\${data.width}/\${data.height}}img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;will-change:transform}</style>\`;
    const els = data.layers.map(l => {
      const img = document.createElement('img');
      img.src = base + l.src; img.alt = l.name;
      root.appendChild(img);
      return { img, depth: l.depth, scale: Math.max(1.04, l.scale) };
    });
    if (mode.includes('hover')) {
      this.addEventListener('pointermove', e => {
        const r = this.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        els.forEach(item => {
          const d = (item.depth - 0.35) * 28 * ${opts.intensity};
          item.img.style.transform = \`translate3d(\${-nx * d}px, \${-ny * d}px, 0) scale(\${item.scale})\`;
        });
      });
    }
  }
}
customElements.define('layer-explode', LayerExplodeElement);
`
  );

  zip.file(
    'index.html',
    `<!doctype html><script type="module" src="./layer-explode.js"></script>\n<layer-explode src="manifest.json" mode="${[opts.hover && 'hover', opts.scroll && 'scroll'].filter(Boolean).join(' ')}"></layer-explode>`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}_web-component.zip`);
}

export function generateReactComponentCode(project: Project, opts: EmbedOptions): string {
  const visible = [...sortLayersFrontToBack(project.layers)].filter((l) => l.visible).reverse();
  const layersCode = JSON.stringify(
    visible.map((l, i) => ({
      name: l.name,
      depth: l.depth,
      src: `/layers/${String(i + 1).padStart(2, '0')}_${slugifyName(l.name)}.${opts.format === 'png' ? 'png' : 'webp'}`,
    })),
    null,
    2
  );

  return `import { useRef, useState } from 'react';

const LAYERS = ${layersCode};

export function LayerExplodeHero() {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  return (
    <div
      ref={ref}
      role="img"
      aria-label="${opts.altText.replace(/"/g, '\\"')}"
      onPointerMove={(e) => {
        const rect = ref.current?.getBoundingClientRect();
        if (!rect) return;
        setOffset({
          x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
          y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
        });
      }}
      onPointerLeave={() => setOffset({ x: 0, y: 0 })}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: ${opts.radius},
        aspectRatio: '${project.width} / ${project.height}',
        background: '${opts.background}',
      }}
    >
      {LAYERS.map((layer) => {
        const shift = (layer.depth - 0.35) * ${(24 * opts.intensity).toFixed(1)};
        return (
          <img
            key={layer.name}
            src={layer.src}
            alt={layer.name}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transition: 'transform 120ms ease-out',
              transform: \`translate3d(\${-offset.x * shift}px, \${-offset.y * shift}px, 0) scale(1.04)\`,
            }}
          />
        );
      })}
    </div>
  );
}
`;
}

export function getPlatformSnippets(project: Project, opts: EmbedOptions): Record<string, string> {
  const slug = slugifyName(project.name);
  return {
    Webflow: `<div id="${slug}-hero" style="aspect-ratio:${project.width}/${project.height};border-radius:${opts.radius}px;overflow:hidden"></div>\n<script src="https://your-cdn.example/${slug}/layer-explode.js" type="module"></script>\n<layer-explode src="https://your-cdn.example/${slug}/manifest.json" mode="hover scroll"></layer-explode>`,
    Framer: `// Paste LayerExplodeHero component into Framer Code Component\nexport function ${slug.replace(/[^a-zA-Z0-9]/g, '')}Embed() {\n  return <layer-explode src="./manifest.json" mode="hover" />;\n}`,
    WordPress: `<!-- Gutenberg Custom HTML Block -->\n<iframe src="/wp-content/uploads/${slug}-embed.html" title="${opts.altText}" style="width:100%;aspect-ratio:${project.width}/${project.height};border:0;border-radius:${opts.radius}px"></iframe>`,
    Shopify: `{% comment %} Section: Parallax Hero {% endcomment %}\n<div class="lxs-hero" style="border-radius:${opts.radius}px;overflow:hidden">\n  <layer-explode src="{{ '${slug}_manifest.json' | asset_url }}" mode="hover scroll"></layer-explode>\n</div>`,
    Squarespace: `<!-- Code Block -->\n<iframe src="https://your-host.example/${slug}.html" loading="lazy" style="width:100%;aspect-ratio:${project.width}/${project.height};border:none;border-radius:${opts.radius}px"></iframe>`,
  };
}

export async function exportOpenGraphImage(project: Project): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0B0C10';
  ctx.fillRect(0, 0, 1200, 630);

  const img = await new Promise<HTMLImageElement | null>((res) => {
    const el = new Image();
    el.onload = () => res(el);
    el.onerror = () => res(null);
    el.src = project.originalDataUrl;
  });
  if (img) {
    const scale = Math.max(1200 / img.width, 630 / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (1200 - dw) / 2, (630 - dh) / 2, dw, dh);
  }
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  triggerBlobDownload(blob, `${slugifyName(project.name)}_og-1200x630.png`);
}
