import { useState } from 'react';
import { Box, Check, Copy, Film, FolderArchive, Globe, Palette } from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { exportAppSourceZip, exportLayersZip } from '../../export/zip';
import { exportProjectPsd } from '../../export/psd';
import { exportAfterEffectsScene } from '../../export/aeJsx';
import { exportProjectGlb } from '../../export/glb';
import { exportContactSheet } from '../../export/contactSheet';
import { buildDesignTokens } from '../../export/tokens';
import { exportGifLoop, exportPosterFrame } from '../../export/video';
import { startMotionRecording } from '../../export/recordController';
import { exportOpenGraphImage } from '../../export/embedHtml';

export function ExportTab() {
  const project = useStudioStore((s) => s.project);
  const setEmbedBuilderOpen = useStudioStore((s) => s.setEmbedBuilderOpen);
  const addToast = useStudioStore((s) => s.addToast);

  const [tokensMode, setTokensMode] = useState<'css' | 'tailwind' | 'json'>('css');
  const [copied, setCopied] = useState(false);

  if (!project) return null;

  const tokens = buildDesignTokens(project);
  const totalLayerKb = Math.round(
    project.layers.reduce((sum, l) => sum + (l.byteSize ?? 120_000), 0) / 1024
  );

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">Export</h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          Full {project.width}×{project.height} resolution across web, design, motion & 3D
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-3 overflow-y-auto px-4 pt-3 pb-6">
        {/* Card 1: For Web */}
        <div className="glass-inner rounded-[18px] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#7CB6FF]" strokeWidth={1.6} />
              <span className="text-[13.5px] font-semibold text-[var(--text)]">For Web</span>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-3)]">~240 KB WebP</span>
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-2)]">
            Interactive parallax hero embed with hover, scroll, gyro, and hotspots.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setEmbedBuilderOpen(true)}
              style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
              className="flex-1 rounded-full py-1.5 text-[12px] font-semibold transition-opacity hover:opacity-90"
            >
              Open Web Embed Builder…
            </button>
            <button
              type="button"
              onClick={async () => {
                await exportOpenGraphImage(project);
                addToast({ kind: 'ok', message: 'Downloaded 1200×630 OG image' });
              }}
              className="rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
            >
              OG PNG
            </button>
          </div>
        </div>

        {/* Card 2: For Design */}
        <div className="glass-inner rounded-[18px] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#FF8A7A]" strokeWidth={1.6} />
              <span className="text-[13.5px] font-semibold text-[var(--text)]">For Design</span>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-3)]">
              ~{(totalLayerKb / 1024).toFixed(1)} MB
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={async () => {
                addToast({ kind: 'info', message: 'Preparing layers ZIP…' });
                await exportLayersZip(project);
                addToast({ kind: 'ok', message: 'Downloaded RGBA layers ZIP' });
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Layers ZIP
            </button>
            <button
              type="button"
              onClick={async () => {
                addToast({ kind: 'info', message: 'Building layered PSD…' });
                await exportProjectPsd(project);
                addToast({ kind: 'ok', message: 'Downloaded layered PSD' });
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Layered PSD
            </button>
            <button
              type="button"
              onClick={async () => {
                await exportContactSheet(project);
                addToast({ kind: 'ok', message: 'Downloaded contact sheet' });
              }}
              className="col-span-2 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Contact Sheet PNG
            </button>
          </div>

          {/* Design tokens */}
          <div className="mt-3 border-t border-[var(--stroke)] pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-medium text-[var(--text-2)]">Design tokens</span>
              <div className="flex gap-1">
                {(['css', 'tailwind', 'json'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTokensMode(m)}
                    className={`rounded-md px-1.5 py-0.5 text-[10.5px] uppercase ${
                      tokensMode === m
                        ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                        : 'text-[var(--text-3)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <pre className="font-mono-num mt-2 max-h-24 overflow-auto rounded-[10px] bg-black/25 p-2 text-[10.5px] leading-relaxed text-[var(--text-2)]">
              {tokens[tokensMode]}
            </pre>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(tokens[tokensMode]);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--accent)]"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied tokens' : 'Copy tokens'}</span>
            </button>
          </div>
        </div>

        {/* Card 3: For Motion */}
        <div className="glass-inner rounded-[18px] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-[#F7CF6B]" strokeWidth={1.6} />
              <span className="text-[13.5px] font-semibold text-[var(--text)]">For Motion</span>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-3)]">
              {project.motion.durationSec}s · {project.motion.fps}fps
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                void startMotionRecording(project);
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              MP4 / Video
            </button>
            <button
              type="button"
              onClick={async () => {
                addToast({ kind: 'info', message: 'Encoding GIF…' });
                await exportGifLoop(project);
                addToast({ kind: 'ok', message: 'Downloaded GIF loop' });
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              GIF Loop
            </button>
            <button
              type="button"
              onClick={async () => {
                await exportAfterEffectsScene(project);
                addToast({ kind: 'ok', message: 'Downloaded AE .jsx scene' });
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              After Effects .jsx
            </button>
            <button
              type="button"
              onClick={async () => {
                await exportPosterFrame(project);
                addToast({ kind: 'ok', message: 'Downloaded Poster PNG' });
              }}
              className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Poster PNG
            </button>
          </div>
        </div>

        {/* Card 4: For 3D */}
        <div className="glass-inner rounded-[18px] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Box className="h-4 w-4 text-[#5EE0B0]" strokeWidth={1.6} />
              <span className="text-[13.5px] font-semibold text-[var(--text)]">For 3D</span>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-3)]">KHR_unlit</span>
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-2)]">
            Binary GLB with named layer meshes, alpha materials, and camera.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={async () => {
                addToast({ kind: 'info', message: 'Building GLB scene…' });
                await exportProjectGlb(project, {
                  reliefSubdivide: project.optics.reliefStrength > 0.01,
                });
                addToast({ kind: 'ok', message: 'Downloaded binary GLB' });
              }}
              className="flex-1 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Download .GLB
            </button>
          </div>
        </div>

        {/* Card 5: Full App Source */}
        <div className="glass-inner rounded-[18px] p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderArchive className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.6} />
              <span className="text-[13.5px] font-semibold text-[var(--text)]">
                App Source Code
              </span>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-3)]">ZIP</span>
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-2)]">
            Download the entire Layer Explode Studio project (frontend, server, assets &amp; config).
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  addToast({ kind: 'info', message: 'Packaging full app ZIP…' });
                  await exportAppSourceZip();
                  addToast({ kind: 'ok', message: 'Downloaded full app ZIP' });
                } catch (err) {
                  addToast({
                    kind: 'err',
                    message: 'Source ZIP failed',
                    detail: (err as Error).message,
                  });
                }
              }}
              className="flex-1 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
            >
              Download Full App (.zip)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
