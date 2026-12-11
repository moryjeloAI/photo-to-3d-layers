import { useState } from 'react';
import { Brush, Compass, Layers, Sparkles, Maximize, RefreshCw, ScanSearch, Tag } from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { ScrubField } from '../ScrubField';
import { fetchAiWithRetry } from '../../ai/errors';
import { compositeVisibleLayers, downscaleDataUrlForAi, makeThumbnailDataUrl } from '../../ai/pipeline';
import { assignIdentityColors } from '../../utils/frostMath';

export function AILabTab() {
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const updateProjectMeta = useStudioStore((s) => s.updateProjectMeta);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const depthOverlay = useStudioStore((s) => s.depthOverlay);
  const setDepthOverlay = useStudioStore((s) => s.setDepthOverlay);
  const normalOverlay = useStudioStore((s) => s.normalOverlay);
  const setNormalOverlay = useStudioStore((s) => s.setNormalOverlay);
  const overlayOpacity = useStudioStore((s) => s.overlayOpacity);
  const setOverlayOpacity = useStudioStore((s) => s.setOverlayOpacity);
  const setBrushModalOpen = useStudioStore((s) => s.setBrushModalOpen);
  const setPartsModalOpen = useStudioStore((s) => s.setPartsModalOpen);
  const addToast = useStudioStore((s) => s.addToast);
  const modelOverride = useStudioStore((s) => s.settings.modelOverride);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [variationPrompt, setVariationPrompt] = useState('Golden Hour');
  const [remixAspect, setRemixAspect] = useState<'16:9' | '9:16' | '1:1' | '4:5' | '21:9'>('9:16');

  if (!project) return null;

  const selected = project.layers.find((l) => l.id === selectedLayerId) ?? project.layers[0];
  const bgLayer = project.layers.find((l) => l.role === 'background') ?? project.layers[project.layers.length - 1];

  const handleGeneratePerception = async () => {
    setBusyKey('perception');
    try {
      const comp = await compositeVisibleLayers(project.layers, project.width, project.height);
      const down = await downscaleDataUrlForAi(comp, 1280);
      const res = await fetchAiWithRetry<{ depthMapDataUrl: string; normalMapDataUrl: string }>(
        '/api/ai/perception',
        {
          imageBase64: down,
          width: project.width,
          height: project.height,
          modelOverride,
        }
      );
      updateProjectMeta({
        depthMapDataUrl: res.depthMapDataUrl,
        normalMapDataUrl: res.normalMapDataUrl,
      });
      setDepthOverlay(true);
      addToast({ kind: 'ok', message: 'Generated depth & normal maps' });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpscale = async (targetSize: '2K' | '4K', wholeStack: boolean) => {
    setBusyKey(`upscale-${targetSize}`);
    try {
      const targets = wholeStack ? project.layers.filter((l) => l.visible) : selected ? [selected] : [];
      const res = await fetchAiWithRetry<{ upscaled: Array<{ id: string; dataUrl: string }> }>(
        '/api/ai/upscale',
        {
          targetSize,
          modelOverride,
          images: targets.map((l) => ({ id: l.id, base64: l.sourceDataUrl })),
        }
      );
      res.upscaled.forEach((item) => {
        updateLayer(item.id, { sourceDataUrl: item.dataUrl, rawSourceDataUrl: item.dataUrl });
      });
      addToast({
        kind: 'ok',
        message: `Upscaled ${res.upscaled.length} layer(s) to ${targetSize}`,
        actionLabel: 'Undo',
        onAction: () => useStudioStore.getState().undo(),
      });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  const handleOutpaintOverscan = async () => {
    if (!bgLayer) return;
    setBusyKey('overscan');
    try {
      const down = await downscaleDataUrlForAi(bgLayer.sourceDataUrl, 1280);
      const res = await fetchAiWithRetry<{ dataUrl: string }>('/api/ai/outpaint', {
        imageBase64: down,
        instruction:
          'Seamlessly outpaint and extend all four outer edges by 8% with natural scenery continuation for parallax overscan.',
        modelOverride,
      });
      updateLayer(bgLayer.id, {
        sourceDataUrl: res.dataUrl,
        rawSourceDataUrl: res.dataUrl,
        overscan: 1.08,
      });
      addToast({ kind: 'ok', message: 'Extended background with AI overscan' });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  const handleAspectRemix = async () => {
    setBusyKey('remix');
    try {
      const down = await downscaleDataUrlForAi(project.originalDataUrl, 1280);
      const res = await fetchAiWithRetry<{ dataUrl: string }>('/api/ai/outpaint', {
        imageBase64: down,
        aspectRatio: remixAspect,
        instruction: `Reframe and seamlessly outpaint this scene to a ${remixAspect} aspect ratio keeping the main subject centered.`,
        modelOverride,
      });
      const thumb = await makeThumbnailDataUrl(res.dataUrl, 320);
      const [rw, rh] = remixAspect.split(':').map(Number);
      const baseH = 1080;
      const baseW = Math.round((baseH * rw) / rh);
      const newVariant = {
        id: `var-${Date.now()}`,
        name: `${remixAspect} Remix`,
        aspectLabel: remixAspect,
        createdAt: Date.now(),
        thumbnailUrl: thumb,
        width: baseW,
        height: baseH,
        layers: assignIdentityColors(
          project.layers.map((l) =>
            l.role === 'background' ? { ...l, sourceDataUrl: res.dataUrl } : { ...l }
          )
        ),
      };
      updateProjectMeta({ variants: [...(project.variants ?? []), newVariant] });
      addToast({ kind: 'ok', message: `Created ${remixAspect} variant` });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  const handleVariation = async () => {
    if (!bgLayer || !variationPrompt.trim()) return;
    setBusyKey('variation');
    try {
      const down = await downscaleDataUrlForAi(bgLayer.sourceDataUrl, 1280);
      const res = await fetchAiWithRetry<{ dataUrl: string }>('/api/ai/variation', {
        imageBase64: down,
        prompt: variationPrompt,
        width: project.width,
        height: project.height,
        modelOverride,
      });
      const thumb = await makeThumbnailDataUrl(res.dataUrl, 320);
      const variant = {
        id: `var-${Date.now()}`,
        name: variationPrompt,
        aspectLabel: `${project.width}:${project.height}`,
        createdAt: Date.now(),
        thumbnailUrl: thumb,
        width: project.width,
        height: project.height,
        layers: project.layers.map((l) =>
          l.id === bgLayer.id ? { ...l, sourceDataUrl: res.dataUrl } : l
        ),
      };
      updateLayer(bgLayer.id, { sourceDataUrl: res.dataUrl, rawSourceDataUrl: res.dataUrl });
      updateProjectMeta({ variants: [...(project.variants ?? []), variant] });
      addToast({ kind: 'ok', message: `Generated "${variationPrompt}" variation` });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  const handleAltText = async () => {
    setBusyKey('alt');
    try {
      const down = await downscaleDataUrlForAi(project.originalDataUrl, 1024);
      const res = await fetchAiWithRetry<{
        altText?: string;
        seoDescription?: string;
        seoKeywords?: string[];
      }>('/api/ai/alt-text', { imageBase64: down });
      updateProjectMeta({
        altText: res.altText,
        seoDescription: res.seoDescription,
        seoKeywords: res.seoKeywords,
      });
      addToast({ kind: 'ok', message: 'Updated AI alt text & SEO tags' });
    } catch {
      // handled
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">AI Lab</h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          Depth maps, AI brush, 4K upscale & relight variations
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-6">
        {/* 1. Depth & Normal Maps */}
        <div className="glass-inner space-y-2.5 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Compass className="h-3.5 w-3.5 text-[#7CB6FF]" />
              <span>Depth & Normal maps</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">2 calls</span>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleGeneratePerception}
            style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
            className="w-full rounded-full py-1.5 text-[12px] font-semibold disabled:opacity-45"
          >
            {busyKey === 'perception' ? 'Generating maps…' : 'Generate Depth & Normals'}
          </button>
          {(project.depthMapDataUrl || project.normalMapDataUrl) && (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDepthOverlay(!depthOverlay);
                    if (!depthOverlay) setNormalOverlay(false);
                  }}
                  className={`rounded-[10px] border border-[var(--stroke)] py-1 text-[11.5px] ${
                    depthOverlay ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)]'
                  }`}
                >
                  Depth (M)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNormalOverlay(!normalOverlay);
                    if (!normalOverlay) setDepthOverlay(false);
                  }}
                  className={`rounded-[10px] border border-[var(--stroke)] py-1 text-[11.5px] ${
                    normalOverlay ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)]'
                  }`}
                >
                  Normal
                </button>
              </div>
              <ScrubField
                label="Overlay opacity"
                min={0.1}
                max={1}
                step={0.05}
                value={overlayOpacity}
                defaultValue={0.65}
                onChange={setOverlayOpacity}
              />
            </div>
          )}
        </div>

        {/* 2. Layer Sections & Part Editor */}
        <div className="glass-inner space-y-2 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <ScanSearch className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Sections &amp; Part Editor</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">Auto-detect</span>
          </div>
          <p className="text-[11.5px] text-[var(--text-2)]">
            Detect parts on {selected?.name ?? 'selected layer'} (head, arms, legs, outfit) to recolor or restyle with AI.
          </p>
          <button
            type="button"
            disabled={!selected}
            onClick={() => setPartsModalOpen(true)}
            className="w-full rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
          >
            Edit Layer Sections &amp; Colors
          </button>
        </div>

        {/* 3. AI Brush */}
        <div className="glass-inner space-y-2 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Brush className="h-3.5 w-3.5 text-[#FF8A7A]" />
              <span>AI Brush (guarded edit)</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">1 call</span>
          </div>
          <p className="text-[11.5px] text-[var(--text-2)]">
            Paint a mask on {selected?.name ?? 'selected layer'} — only masked pixels change.
          </p>
          <button
            type="button"
            disabled={!selected}
            onClick={() => setBrushModalOpen(true)}
            className="w-full rounded-full border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)]"
          >
            Open AI Brush (B)
          </button>
        </div>

        {/* 3. Upscale 2K / 4K */}
        <div className="glass-inner space-y-2 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Maximize className="h-3.5 w-3.5 text-[#5EE0B0]" />
              <span>Upscale 2K / 4K</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">
              1–{project.layers.length} calls
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleUpscale('2K', false)}
              className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
            >
              {busyKey === 'upscale-2K' ? 'Upscaling…' : 'Layer → 2K'}
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleUpscale('4K', false)}
              className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
            >
              {busyKey === 'upscale-4K' ? 'Upscaling…' : 'Layer → 4K'}
            </button>
          </div>
        </div>

        {/* 4. Auto-overscan + Aspect Remix */}
        <div className="glass-inner space-y-2.5 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Layers className="h-3.5 w-3.5 text-[#F7CF6B]" />
              <span>Outpaint & Aspect remix</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">1 call</span>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleOutpaintOverscan}
            className="w-full rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
          >
            {busyKey === 'overscan' ? 'Extending…' : 'Auto-overscan background (+8%)'}
          </button>

          <div className="flex gap-1.5">
            <select
              value={remixAspect}
              onChange={(e) => setRemixAspect(e.target.value as typeof remixAspect)}
              className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2 text-[12px] outline-none"
            >
              {(['9:16', '16:9', '1:1', '4:5', '21:9'] as const).map((a) => (
                <option key={a} value={a} className="bg-[#16171c]">
                  {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleAspectRemix}
              className="flex-1 rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
            >
              {busyKey === 'remix' ? 'Remixing…' : 'Remix to Variant'}
            </button>
          </div>
        </div>

        {/* 5. Background Variations */}
        <div className="glass-inner space-y-2 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <RefreshCw className="h-3.5 w-3.5 text-[#C3A3FF]" />
              <span>Variations</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">1 call</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {['Dawn', 'Noon', 'Golden Hour', 'Night', 'Winter Snow', 'Rain'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setVariationPrompt(preset)}
                className={`rounded-full px-2 py-0.5 text-[10.5px] ${
                  variationPrompt === preset
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--glass-in)] text-[var(--text-3)]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              value={variationPrompt}
              onChange={(e) => setVariationPrompt(e.target.value)}
              className="flex-1 rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] outline-none"
            />
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleVariation}
              className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
            >
              {busyKey === 'variation' ? '…' : 'Run'}
            </button>
          </div>

          {/* Variants filmstrip */}
          {project.variants && project.variants.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pt-1">
              {project.variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() =>
                    updateProjectMeta({
                      layers: v.layers,
                      width: v.width,
                      height: v.height,
                    })
                  }
                  className="shrink-0 overflow-hidden rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1 text-left"
                >
                  <img src={v.thumbnailUrl} alt={v.name} className="h-10 w-16 rounded object-cover" />
                  <div className="mt-1 truncate text-[10px] text-[var(--text-2)]">{v.name}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6. Alt text & SEO */}
        <div className="glass-inner space-y-2 rounded-[16px] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Tag className="h-3.5 w-3.5 text-[#5ED8EC]" />
              <span>Alt text & SEO</span>
            </span>
            <span className="font-mono-num text-[10.5px] text-[var(--text-3)]">1 call</span>
          </div>
          {project.altText && (
            <p className="rounded-[10px] bg-black/20 p-2 text-[11px] leading-relaxed text-[var(--text-2)]">
              {project.altText}
            </p>
          )}
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleAltText}
            className="flex w-full items-center justify-center gap-1.5 rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[11.5px] font-medium hover:bg-[var(--glass-2)]"
          >
            <Sparkles className="h-3 w-3" />
            <span>{busyKey === 'alt' ? 'Generating…' : 'Generate Alt & SEO'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
