import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStudioStore } from '../../state/store';
import { getUserApiKey } from '../../ai/apiKey';
import { IMAGE_MODEL_CANDIDATES, getModelDisplayName } from '../../ai/models';
import { clearProjectCache, estimateStorageUsage } from '../../persist/db';
import { formatBytesCompact } from '../../utils/frostMath';
import type { PreviewQuality } from '../../types/frost';

export function SettingsTab() {
  const settings = useStudioStore((s) => s.settings);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const hasServerKey = useStudioStore((s) => s.hasServerKey);
  const hasAiKey = useStudioStore((s) => s.hasAiKey);
  const openApiKeyModal = useStudioStore((s) => s.openApiKeyModal);
  const hasUserKey = hasAiKey && Boolean(getUserApiKey());
  const availableModels = useStudioStore((s) => s.availableModels);
  const resetCoachAndTips = useStudioStore((s) => s.resetCoachAndTips);
  const addToast = useStudioStore((s) => s.addToast);

  const [storage, setStorage] = useState({ usedBytes: 0, count: 0 });
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    void estimateStorageUsage().then(setStorage);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">
          Settings
        </h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          AI model selection, accessibility, and local storage
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-5 overflow-y-auto px-4 pt-3 pb-6">
        {/* AI Service & Model Override */}
        <section className="space-y-2">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Nano Banana Model</h3>
          <div className="glass-inner rounded-[14px] p-3 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-2)]">Gemini API key</span>
              <span
                className="font-mono-num flex items-center gap-1.5 font-medium"
                style={{ color: hasAiKey ? 'var(--ok)' : 'var(--warn)' }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: hasAiKey ? 'var(--ok)' : 'var(--warn)' }}
                />
                {hasUserKey ? 'Saved in this browser' : hasServerKey ? 'Set on the server' : 'Not set'}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-3)]">
              Needed to split your own photos. Samples and exports work without it.
            </p>
            <button
              type="button"
              onClick={() => openApiKeyModal()}
              className="mt-2.5 w-full rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] py-1.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--glass-2)]"
            >
              {hasUserKey ? 'Change or remove key' : 'Add your own key'}
            </button>
            <div className="mt-3">
              <label className="mb-1 block text-[11px] text-[var(--text-3)]">
                Preferred image model
              </label>
              <select
                value={settings.modelOverride}
                onChange={(e) => updateSettings({ modelOverride: e.target.value })}
                className="w-full rounded-[10px] border border-[var(--stroke)] bg-[var(--glass-in)] px-2.5 py-1.5 text-[12px] text-[var(--text)] outline-none"
              >
                <option value="auto" className="bg-[#16171c]">
                  Auto ({getModelDisplayName(availableModels[0] ?? 'gemini-nano-banana-3')})
                </option>
                {IMAGE_MODEL_CANDIDATES.map((m) => (
                  <option key={m} value={m} className="bg-[#16171c]">
                    {getModelDisplayName(m)} ({m})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Accessibility & Glass */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">
            Appearance & Accessibility
          </h3>
          <div className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
            <span className="text-[12.5px] text-[var(--text-2)]">Tint UI from image</span>
            <button
              type="button"
              onClick={() => updateSettings({ tintFromImage: !settings.tintFromImage })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                settings.tintFromImage
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {settings.tintFromImage ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
            <span className="text-[12.5px] text-[var(--text-2)]">Reduce transparency</span>
            <button
              type="button"
              onClick={() => updateSettings({ reduceTransparency: !settings.reduceTransparency })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                settings.reduceTransparency
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {settings.reduceTransparency ? 'On' : 'Off'}
            </button>
          </div>

          <div>
            <span className="mb-1 block text-[11.5px] text-[var(--text-3)]">Preview quality</span>
            <div className="grid grid-cols-3 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
              {(
                [
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'sharp', label: 'Sharp' },
                  { id: 'native4k', label: 'Native 4K' },
                ] as Array<{ id: PreviewQuality; label: string }>
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => updateSettings({ previewQuality: q.id })}
                  className={`rounded-[8px] py-1 text-[11px] ${
                    settings.previewQuality === q.id
                      ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                      : 'text-[var(--text-3)]'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Storage & Tips */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">IndexedDB Storage</h3>
          <div className="glass-inner rounded-[14px] p-3 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-2)]">Saved projects</span>
              <span className="font-mono-num text-[var(--text)]">
                {storage.count} ({formatBytesCompact(storage.usedBytes)})
              </span>
            </div>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="mt-2.5 flex items-center gap-1.5 text-[12px] text-[var(--err)] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear project cache…</span>
              </button>
            ) : (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--err)]">Delete all cached projects?</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-full px-2 py-0.5 text-[11px] text-[var(--text-2)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await clearProjectCache();
                      setStorage({ usedBytes: 0, count: 0 });
                      setConfirmClear(false);
                      addToast({ kind: 'info', message: 'Cleared IndexedDB project cache' });
                    }}
                    className="rounded-full bg-[var(--err)] px-2.5 py-0.5 text-[11px] font-semibold text-[#0C0D12]"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              resetCoachAndTips();
              addToast({ kind: 'info', message: 'First-run tips reset' });
            }}
            className="w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] py-2 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--glass-2)]"
          >
            Show tips again
          </button>
        </section>
      </div>
    </div>
  );
}
