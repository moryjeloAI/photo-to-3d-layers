import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, KeyRound, Loader2, X } from 'lucide-react';
import { checkApiKey, getUserApiKey, refreshAiStatus, setUserApiKey } from '../ai/apiKey';
import { useStudioStore } from '../state/store';

export function ApiKeyModal() {
  const open = useStudioStore((s) => s.apiKeyModalOpen);
  const close = useStudioStore((s) => s.closeApiKeyModal);
  const hasServerKey = useStudioStore((s) => s.hasServerKey);
  const addToast = useStudioStore((s) => s.addToast);

  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const savedKey = open ? getUserApiKey() : '';

  useEffect(() => {
    if (open) {
      setValue(getUserApiKey());
      setError('');
    }
  }, [open]);

  const save = async () => {
    const key = value.trim();
    if (!key || busy) return;
    setBusy(true);
    setError('');
    try {
      const health = await checkApiKey(key);
      if (!health.keyValid) {
        setError(health.keyError || 'Google did not accept this key.');
        return;
      }
      setUserApiKey(key);
      await refreshAiStatus();
      const resume = useStudioStore.getState().apiKeyResume;
      close();
      addToast({ kind: 'ok', message: 'API key saved in this browser' });
      resume?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setUserApiKey('');
    close();
    addToast({ kind: 'info', message: 'API key removed from this browser' });
    await refreshAiStatus().catch(() => undefined);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.target === e.currentTarget && close()}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xl"
        >
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-labelledby="api-key-title"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="glass relative w-full max-w-[420px] rounded-[26px] p-6"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-3)] hover:bg-[var(--glass-2)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" />
            </button>
            <KeyRound className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.6} />
            <h2 id="api-key-title" className="mt-3 text-[17px] font-semibold text-[var(--text)]">
              Add your Gemini API key
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-2)]">
              Splitting your own photos uses Google's image models, which need a key with billing
              enabled. The samples work without one.
            </p>

            <input
              autoFocus
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-label="Gemini API key"
              aria-invalid={Boolean(error)}
              placeholder="Paste your key"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="font-mono-num mt-4 w-full rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2.5 text-[12.5px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
            {error && (
              <p role="alert" className="mt-2 text-[12px] text-[var(--err)]">
                {error}
              </p>
            )}
            <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-3)]">
              Saved only in this browser and sent to this app's server with each AI request.
              {hasServerKey && ' It is used instead of the server key.'}
            </p>

            <div className="mt-5 flex items-center justify-between gap-2">
              {savedKey ? (
                <button
                  type="button"
                  onClick={() => void remove()}
                  className="text-[12px] font-medium text-[var(--err)] hover:underline"
                >
                  Remove key
                </button>
              ) : (
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                >
                  Get a key <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="submit"
                disabled={!value.trim() || busy}
                style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
                className="flex h-9 items-center gap-2 rounded-full px-5 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {busy ? 'Checking…' : 'Test and save'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
