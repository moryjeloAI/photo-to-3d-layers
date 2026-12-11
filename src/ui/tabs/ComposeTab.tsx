import { useRef, useState } from 'react';
import { ImagePlus, MapPin, Plus, Sparkles, Type } from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { ScrubField } from '../ScrubField';
import {
  COMPOSE_DISPLAY_FONTS,
  createDefaultTextSpec,
  renderTextLayerToDataUrl,
} from '../../utils/textLayer';
import { createDefaultLayer } from '../../utils/frostMath';
import { fetchAiWithRetry } from '../../ai/errors';
import { downscaleDataUrlForAi } from '../../ai/pipeline';
import { saveBrandKitToDb } from '../../persist/db';
import type { Hotspot, TextSpec } from '../../types/frost';

export function ComposeTab() {
  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const addLayer = useStudioStore((s) => s.addLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const brandKit = useStudioStore((s) => s.brandKit);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);
  const addToast = useStudioStore((s) => s.addToast);
  const modelOverride = useStudioStore((s) => s.settings.modelOverride);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiDepth, setAiDepth] = useState(0.65);
  const [generatingEl, setGeneratingEl] = useState(false);

  const [hsTitle, setHsTitle] = useState('');
  const [hsDesc, setHsDesc] = useState('');
  const [hsUrl, setHsUrl] = useState('');
  const logoInputRef = useRef<HTMLInputElement>(null);

  if (!project) return null;

  const selectedLayer = project.layers.find((l) => l.id === selectedLayerId) ?? null;
  const textLayer = selectedLayer?.text ? selectedLayer : project.layers.find((l) => l.text) ?? null;

  const updateTextAndRasterize = (patch: Partial<TextSpec>) => {
    if (!textLayer || !textLayer.text) return;
    const nextSpec: TextSpec = { ...textLayer.text, ...patch };
    const nextUrl = renderTextLayerToDataUrl(nextSpec, project.width, project.height);
    updateLayer(
      textLayer.id,
      {
        text: nextSpec,
        sourceDataUrl: nextUrl,
        name: `“${nextSpec.content.slice(0, 14)}” Headline`,
      },
      false
    );
  };

  const handleCreateTextLayer = () => {
    const spec = { ...createDefaultTextSpec('WANDER'), fontFamily: brandKit.fontFamily || 'Anton' };
    const url = renderTextLayerToDataUrl(spec, project.width, project.height);
    addLayer({
      ...createDefaultLayer({
        id: `txt-${Date.now()}`,
        name: '“WANDER” Headline',
        role: 'text',
        depth: 0.42,
        sourceDataUrl: url,
        scale: 1.0,
      }),
      text: spec,
    });
    addToast({ kind: 'ok', message: 'Added text layer behind foreground' });
  };

  const handleUploadImageLayer = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      addLayer(
        createDefaultLayer({
          id: `img-${Date.now()}`,
          name: file.name.replace(/\.[^.]+$/, ''),
          role: 'image',
          depth: 0.85,
          sourceDataUrl: dataUrl,
          scale: 0.8,
        })
      );
      addToast({ kind: 'ok', message: `Added ${file.name}` });
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateAiElement = async () => {
    if (!aiPrompt.trim()) return;
    setGeneratingEl(true);
    try {
      const refInput = await downscaleDataUrlForAi(project.originalDataUrl, 1280);
      const res = await fetchAiWithRetry<{ dataUrl: string }>('/api/ai/element', {
        referenceBase64: refInput,
        prompt: aiPrompt.trim(),
        width: project.width,
        height: project.height,
        modelOverride,
      });
      addLayer(
        createDefaultLayer({
          id: `ai-${Date.now()}`,
          name: aiPrompt.trim().slice(0, 26),
          role: 'ai',
          depth: aiDepth,
          sourceDataUrl: res.dataUrl,
          scale: 1.0,
        })
      );
      setAiPrompt('');
      addToast({ kind: 'ok', message: 'Inserted AI element layer' });
    } catch {
      // handled in fetchAiWithRetry
    } finally {
      setGeneratingEl(false);
    }
  };

  const handleAddHotspot = () => {
    if (!selectedLayer || !hsTitle.trim()) return;
    const pin: Hotspot = {
      id: `hs-${Date.now()}`,
      x: 0.5,
      y: 0.45,
      title: hsTitle.trim(),
      description: hsDesc.trim(),
      url: hsUrl.trim() || undefined,
    };
    updateLayer(selectedLayer.id, {
      hotspots: [...(selectedLayer.hotspots ?? []), pin],
    });
    setHsTitle('');
    setHsDesc('');
    setHsUrl('');
    addToast({ kind: 'ok', message: `Pinned "${pin.title}" on ${selectedLayer.name}` });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">
          Compose
        </h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          Text behind subject, logos, AI props & interactive hotspots
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-5 overflow-y-auto px-4 pt-3 pb-6">
        {/* Text Behind Subject */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-2)]">
              <Type className="h-3.5 w-3.5 text-[#F7CF6B]" />
              <span>Text behind subject</span>
            </h3>
            <button
              type="button"
              onClick={handleCreateTextLayer}
              className="flex items-center gap-1 rounded-full bg-[var(--glass-in)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--glass-2)]"
            >
              <Plus className="h-3 w-3" />
              <span>New text</span>
            </button>
          </div>

          {textLayer?.text ? (
            <div className="space-y-2">
              <input
                value={textLayer.text.content}
                onChange={(e) => updateTextAndRasterize({ content: e.target.value })}
                placeholder="Headline text"
                className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2 text-[13px] font-semibold text-[var(--text)] outline-none"
              />

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={textLayer.text.fontFamily}
                  onChange={(e) => updateTextAndRasterize({ fontFamily: e.target.value })}
                  className="rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-2 text-[12px] text-[var(--text)] outline-none"
                >
                  {COMPOSE_DISPLAY_FONTS.map((f) => (
                    <option key={f} value={f} className="bg-[#16171c]">
                      {f}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5">
                  <input
                    type="color"
                    value={textLayer.text.color}
                    onChange={(e) => updateTextAndRasterize({ color: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                  <span className="font-mono-num text-[11.5px] text-[var(--text-2)]">
                    {textLayer.text.color.toUpperCase()}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubField
                  label="Size"
                  min={8}
                  max={52}
                  step={1}
                  value={textLayer.text.fontSizePct}
                  defaultValue={26}
                  unit="%"
                  onChange={(fontSizePct) => updateTextAndRasterize({ fontSizePct })}
                />
                <ScrubField
                  label="Tracking"
                  min={-6}
                  max={24}
                  step={1}
                  value={textLayer.text.tracking}
                  defaultValue={3}
                  onChange={(tracking) => updateTextAndRasterize({ tracking })}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => updateTextAndRasterize({ uppercase: !textLayer.text!.uppercase })}
                  className={`flex-1 rounded-[10px] border border-[var(--stroke)] py-1.5 text-[11.5px] font-medium ${
                    textLayer.text.uppercase ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                  }`}
                >
                  Uppercase
                </button>
                <button
                  type="button"
                  onClick={() => updateTextAndRasterize({ knockout: !textLayer.text!.knockout })}
                  className={`flex-1 rounded-[10px] border border-[var(--stroke)] py-1.5 text-[11.5px] font-medium ${
                    textLayer.text.knockout ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                  }`}
                >
                  Knockout
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-[var(--text-3)]">
              Add a headline layer and drag its Z depth behind your subject.
            </p>
          )}
        </section>

        {/* Image / Logo Layer */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-2)]">
            <ImagePlus className="h-3.5 w-3.5 text-[#5EE0B0]" />
            <span>Image / Logo overlay</span>
          </h3>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/svg+xml,image/webp"
            className="hidden"
            onChange={handleUploadImageLayer}
          />
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="w-full rounded-[12px] border border-dashed border-[var(--stroke-2)] bg-[var(--glass-in)] py-2.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            Upload PNG or SVG with alpha…
          </button>
        </section>

        {/* AI Element */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-2)]">
            <Sparkles className="h-3.5 w-3.5 text-[#C3A3FF]" />
            <span>AI element</span>
          </h3>
          <input
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g. a flock of birds far away in the sky"
            className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2 text-[12.5px] text-[var(--text)] outline-none"
          />
          <ScrubField
            label="Target depth"
            min={0.05}
            max={1}
            step={0.05}
            value={aiDepth}
            defaultValue={0.65}
            onChange={setAiDepth}
          />
          <button
            type="button"
            disabled={generatingEl || !aiPrompt.trim()}
            onClick={handleGenerateAiElement}
            style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
            className="w-full rounded-full py-2 text-[12px] font-semibold disabled:opacity-45"
          >
            {generatingEl ? 'Generating element…' : 'Generate element (1 call)'}
          </button>
        </section>

        {/* Hotspots */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-2)]">
            <MapPin className="h-3.5 w-3.5 text-[#FF8A7A]" />
            <span>Hotspots {selectedLayer ? `on ${selectedLayer.name}` : ''}</span>
          </h3>
          {selectedLayer && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  value={hsTitle}
                  onChange={(e) => setHsTitle(e.target.value)}
                  placeholder="Pin title"
                  className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] outline-none"
                />
                <input
                  value={hsUrl}
                  onChange={(e) => setHsUrl(e.target.value)}
                  placeholder="Optional URL"
                  className="rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!hsTitle.trim()}
                onClick={handleAddHotspot}
                className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium hover:bg-[var(--glass-2)] disabled:opacity-40"
              >
                Add Hotspot Pin
              </button>
              {(selectedLayer.hotspots ?? []).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-[10px] bg-[var(--glass-in)] px-2.5 py-1.5 text-[11.5px]"
                >
                  <span className="truncate font-medium">{h.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateLayer(selectedLayer.id, {
                        hotspots: selectedLayer.hotspots?.filter((item) => item.id !== h.id),
                      })
                    }
                    className="text-[var(--err)]"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          )}
        </section>

        {/* Brand Kit */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Brand Kit</h3>
            <button
              type="button"
              onClick={async () => {
                await saveBrandKitToDb(brandKit);
                addToast({ kind: 'ok', message: 'Saved Brand Kit to IndexedDB' });
              }}
              className="text-[11.5px] font-medium text-[var(--accent)]"
            >
              Save kit
            </button>
          </div>
          <div className="flex items-center gap-2">
            {brandKit.colors.map((c, idx) => (
              <button
                key={`${c}-${idx}`}
                type="button"
                title={`Apply ${c} to text`}
                onClick={() => textLayer?.text && updateTextAndRasterize({ color: c })}
                style={{ backgroundColor: c }}
                className="h-6 w-6 rounded-full border border-white/25 transition-transform hover:scale-110"
              />
            ))}
            <button
              type="button"
              onClick={() => {
                const nextPalette = project.palette.slice(0, 5);
                if (nextPalette.length > 0) updateBrandKit({ colors: nextPalette });
              }}
              className="ml-auto text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
            >
              Sync from scene
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
