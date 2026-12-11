import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Code, Copy, Download, Monitor, Smartphone, Tablet, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { ScrubField } from './ScrubField';
import {
  defaultEmbedOptions,
  estimateEmbedBudgetKb,
  exportOpenGraphImage,
  exportWebComponentZip,
  generateReactComponentCode,
  generateSingleHtmlEmbed,
  getPlatformSnippets,
  type EmbedOptions,
} from '../export/embedHtml';
import { slugifyName, sortLayersFrontToBack } from '../utils/frostMath';
import { triggerBlobDownload } from '../export/zip';

export function EmbedBuilder() {
  const open = useStudioStore((s) => s.embedBuilderOpen);
  const setOpen = useStudioStore((s) => s.setEmbedBuilderOpen);
  const project = useStudioStore((s) => s.project);
  const addToast = useStudioStore((s) => s.addToast);

  const [opts, setOpts] = useState<EmbedOptions | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'phone'>('desktop');
  const [previewTilt, setPreviewTilt] = useState({ x: 0, y: 0 });
  const [outputTab, setOutputTab] = useState<'html' | 'react' | 'snippets'>('html');
  const [platform, setPlatform] = useState('Webflow');
  const [copied, setCopied] = useState(false);

  const activeOpts = useMemo(() => {
    if (!project) return null;
    return opts ?? defaultEmbedOptions(project);
  }, [opts, project]);

  if (!project || !activeOpts) return null;

  const budgetKb = estimateEmbedBudgetKb(project, activeOpts);
  const budgetColor =
    budgetKb < 300 ? 'var(--ok)' : budgetKb < 800 ? 'var(--warn)' : 'var(--err)';
  const orderedLayers = [...sortLayersFrontToBack(project.layers)].filter((l) => l.visible).reverse();
  const snippets = getPlatformSnippets(project, activeOpts);
  const reactCode = generateReactComponentCode(project, activeOpts);

  const previewWidth =
    previewDevice === 'phone' ? 280 : previewDevice === 'tablet' ? 460 : 620;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="glass relative z-10 flex h-[86vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-[26px] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--stroke)] px-6 py-4">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Web Embed Builder
                </h2>
                <p className="text-[12px] text-[var(--text-3)]">
                  Self-contained parallax hero for Webflow, Framer, React, WordPress & Shopify
                </p>
              </div>
              <div className="flex items-center gap-3">
                {/* Performance Budget Meter */}
                <div className="glass-inner flex items-center gap-2 rounded-full px-3 py-1 text-[12px]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: budgetColor }}
                  />
                  <span className="font-mono-num font-semibold" style={{ color: budgetColor }}>
                    ~{budgetKb} KB
                  </span>
                  <span className="text-[11px] text-[var(--text-3)]">
                    {budgetKb < 300 ? 'Fast LCP' : budgetKb < 800 ? 'Moderate' : 'Lower quality or width'}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Close Embed Builder"
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid flex-1 overflow-hidden md:grid-cols-[1.15fr_0.85fr]">
              {/* Left: Live Interactive Device Preview */}
              <div className="flex flex-col items-center justify-between border-r border-[var(--stroke)] bg-black/25 p-5">
                <div className="flex items-center gap-1 rounded-full bg-[var(--glass-in)] p-1">
                  {(
                    [
                      { id: 'desktop', icon: Monitor, label: 'Desktop' },
                      { id: 'tablet', icon: Tablet, label: 'Tablet' },
                      { id: 'phone', icon: Smartphone, label: 'Phone' },
                    ] as const
                  ).map((d) => {
                    const Icon = d.icon;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setPreviewDevice(d.id)}
                        className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] ${
                          previewDevice === d.id
                            ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                            : 'text-[var(--text-3)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{d.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Live DOM Parallax Preview */}
                <div
                  onPointerMove={(e) => {
                    if (!activeOpts.hover) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setPreviewTilt({
                      x: ((e.clientX - r.left) / r.width - 0.5) * 2,
                      y: ((e.clientY - r.top) / r.height - 0.5) * 2,
                    });
                  }}
                  onPointerLeave={() => setPreviewTilt({ x: 0, y: 0 })}
                  style={{
                    width: Math.min(previewWidth, 560),
                    aspectRatio: `${project.width} / ${project.height}`,
                    borderRadius: activeOpts.radius,
                    background: activeOpts.background,
                  }}
                  className="relative max-h-[46vh] overflow-hidden border border-white/15 shadow-2xl"
                >
                  {orderedLayers.map((l) => {
                    const shift = (l.depth - 0.35) * 20 * activeOpts.intensity;
                    return (
                      <img
                        key={l.id}
                        src={l.sourceDataUrl}
                        alt={l.name}
                        style={{
                          opacity: l.opacity,
                          transform: `translate3d(${(-previewTilt.x * shift).toFixed(1)}px, ${(-previewTilt.y * shift).toFixed(1)}px, 0) scale(${Math.max(1.04, l.scale)})`,
                          transition: 'transform 90ms ease-out',
                        }}
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                      />
                    );
                  })}
                  {activeOpts.includeHotspots &&
                    project.layers.flatMap((l) =>
                      (l.hotspots ?? []).map((h) => (
                        <div
                          key={h.id}
                          title={h.title}
                          style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
                          className="absolute z-10 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0C0D12] bg-white shadow"
                        />
                      ))
                    )}
                </div>

                <p className="text-[11.5px] text-[var(--text-3)]">
                  Move cursor across preview to test embed parallax · radius {activeOpts.radius}px
                </p>
              </div>

              {/* Right: Options & Export Outputs */}
              <div className="slab-scroll flex flex-col gap-4 overflow-y-auto p-5">
                {/* Interactions */}
                <div className="space-y-2">
                  <span className="text-[12px] font-semibold text-[var(--text-2)]">
                    Interactions
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['hover', 'Hover pointer'],
                        ['scroll', 'Scroll parallax'],
                        ['gyro', 'Gyroscope (iOS)'],
                        ['autoplay', 'Autoplay idle'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setOpts({ ...activeOpts, [key]: !activeOpts[key] })}
                        className={`rounded-[10px] border border-[var(--stroke)] py-1.5 text-[12px] font-medium ${
                          activeOpts[key]
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <ScrubField
                    label="Intensity"
                    min={0.2}
                    max={2.2}
                    step={0.1}
                    value={activeOpts.intensity}
                    defaultValue={1.1}
                    unit="×"
                    onChange={(intensity) => setOpts({ ...activeOpts, intensity })}
                  />
                  <ScrubField
                    label="Radius"
                    min={0}
                    max={36}
                    step={2}
                    value={activeOpts.radius}
                    defaultValue={20}
                    unit="px"
                    onChange={(radius) => setOpts({ ...activeOpts, radius })}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={activeOpts.format}
                    onChange={(e) =>
                      setOpts({ ...activeOpts, format: e.target.value as EmbedOptions['format'] })
                    }
                    className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-2 text-[12px] uppercase outline-none"
                  >
                    <option value="webp" className="bg-[#16171c]">WebP</option>
                    <option value="avif" className="bg-[#16171c]">AVIF</option>
                    <option value="png" className="bg-[#16171c]">PNG</option>
                  </select>
                  <select
                    value={activeOpts.maxWidth}
                    onChange={(e) =>
                      setOpts({
                        ...activeOpts,
                        maxWidth: Number(e.target.value) as EmbedOptions['maxWidth'],
                      })
                    }
                    className="font-mono-num rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-2 text-[12px] outline-none"
                  >
                    <option value={1280} className="bg-[#16171c]">1280px</option>
                    <option value={1920} className="bg-[#16171c]">1920px</option>
                    <option value={2560} className="bg-[#16171c]">2560px</option>
                    <option value={3840} className="bg-[#16171c]">3840px (4K)</option>
                  </select>
                  <ScrubField
                    label="Qual"
                    min={50}
                    max={100}
                    step={5}
                    value={Math.round(activeOpts.quality * 100)}
                    defaultValue={86}
                    unit="%"
                    onChange={(v) => setOpts({ ...activeOpts, quality: v / 100 })}
                  />
                </div>

                <input
                  value={activeOpts.altText}
                  onChange={(e) => setOpts({ ...activeOpts, altText: e.target.value })}
                  placeholder="Accessible alt text (aria-label)"
                  className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2 text-[12px] text-[var(--text)] outline-none"
                />

                {/* Export Actions */}
                <div className="space-y-2 border-t border-[var(--stroke)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const html = await generateSingleHtmlEmbed(project, activeOpts);
                        triggerBlobDownload(
                          new Blob([html], { type: 'text/html' }),
                          `${slugifyName(project.name)}_embed.html`
                        );
                        addToast({ kind: 'ok', message: 'Downloaded self-contained HTML embed' });
                      }}
                      style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                      className="flex items-center justify-center gap-1.5 rounded-full py-2 text-[12px] font-semibold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Single .HTML</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await exportWebComponentZip(project, activeOpts);
                        addToast({ kind: 'ok', message: 'Downloaded Web Component ZIP' });
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
                    >
                      <Code className="h-3.5 w-3.5" />
                      <span>&lt;layer-explode&gt; ZIP</span>
                    </button>
                  </div>

                  {/* Code Snippets Tabs */}
                  <div className="flex gap-1 rounded-[10px] bg-[var(--glass-in)] p-1">
                    {(
                      [
                        ['html', 'Platform snippets'],
                        ['react', 'React TSX'],
                        ['snippets', 'OG + Poster'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setOutputTab(id)}
                        className={`flex-1 rounded-[7px] py-1 text-[11.5px] ${
                          outputTab === id
                            ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                            : 'text-[var(--text-3)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {outputTab === 'html' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1">
                        {Object.keys(snippets).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setPlatform(p)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                              platform === p
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'bg-[var(--glass-in)] text-[var(--text-3)]'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <pre className="font-mono-num max-h-28 overflow-auto rounded-[12px] bg-black/30 p-2.5 text-[11px] text-[var(--text-2)]">
                        {snippets[platform]}
                      </pre>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(snippets[platform]);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        }}
                        className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--accent)]"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied ? `Copied ${platform} snippet` : `Copy ${platform} snippet`}</span>
                      </button>
                    </div>
                  )}

                  {outputTab === 'react' && (
                    <div className="space-y-2">
                      <pre className="font-mono-num max-h-32 overflow-auto rounded-[12px] bg-black/30 p-2.5 text-[10.5px] text-[var(--text-2)]">
                        {reactCode}
                      </pre>
                      <button
                        type="button"
                        onClick={() => {
                          triggerBlobDownload(
                            new Blob([reactCode], { type: 'text/typescript' }),
                            'LayerExplode.tsx'
                          );
                        }}
                        className="text-[11.5px] font-medium text-[var(--accent)]"
                      >
                        Download LayerExplode.tsx
                      </button>
                    </div>
                  )}

                  {outputTab === 'snippets' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await exportOpenGraphImage(project);
                        addToast({ kind: 'ok', message: 'Downloaded 1200×630 Open Graph PNG' });
                      }}
                      className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium hover:bg-[var(--glass-2)]"
                    >
                      Download 1200×630 Open Graph PNG
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
