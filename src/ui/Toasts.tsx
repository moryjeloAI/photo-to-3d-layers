import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Check, Info, X } from 'lucide-react';
import { useStudioStore } from '../state/store';

export function Toasts() {
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-[74px] right-4 z-50 flex flex-col items-end gap-2"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ReturnType<typeof useStudioStore.getState>['toasts'][number];
  onDismiss: () => void;
}) {
  const duration = toast.durationMs ?? 4200;

  useEffect(() => {
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  const iconColor =
    toast.kind === 'ok'
      ? 'var(--ok)'
      : toast.kind === 'warn'
        ? 'var(--warn)'
        : toast.kind === 'err'
          ? 'var(--err)'
          : 'var(--accent)';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 24, filter: 'blur(8px)' }}
      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, x: 24, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="glass pointer-events-auto relative flex items-center gap-2.5 overflow-hidden rounded-full px-3.5 py-2 text-[12.5px] shadow-xl"
    >
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `${iconColor}24`, color: iconColor }}
      >
        {toast.kind === 'ok' ? (
          <Check className="h-3 w-3" strokeWidth={2.2} />
        ) : toast.kind === 'err' || toast.kind === 'warn' ? (
          <AlertCircle className="h-3 w-3" strokeWidth={2} />
        ) : (
          <Info className="h-3 w-3" strokeWidth={2} />
        )}
      </span>

      <span className="font-medium text-[var(--text)] whitespace-nowrap">{toast.message}</span>

      {toast.detail && (
        <span className="font-mono-num text-[11px] text-[var(--text-3)] whitespace-nowrap">
          {toast.detail}
        </span>
      )}

      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
          className="ml-1 font-semibold text-[var(--text)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
        >
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="ml-0.5 text-[var(--text-3)] hover:text-[var(--text)] transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      {/* Auto-dismiss progress hairline */}
      <motion.div
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: duration / 1000, ease: 'linear' }}
        style={{ transformOrigin: 'left', backgroundColor: iconColor }}
        className="absolute right-4 bottom-0 left-4 h-[1.5px] opacity-60"
      />
    </motion.div>
  );
}
