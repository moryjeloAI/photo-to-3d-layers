import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Command, Search } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { getStudioActions } from '../state/actions';
import { Keycap } from './Keycap';

export function CommandPalette({
  handlers,
}: {
  handlers: {
    onUpload: () => void;
    onExportZip: () => void;
    onAddText: () => void;
    onRecordToggle: () => void;
    onSaveSnapshot: () => void;
  };
}) {
  const open = useStudioStore((s) => s.commandPaletteOpen);
  const setOpen = useStudioStore((s) => s.setCommandPaletteOpen);
  const recentIds = useStudioStore((s) => s.recentCommandIds);
  const recordRecent = useStudioStore((s) => s.recordRecentCommand);

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
    }
  }, [open]);

  const actions = useMemo(() => getStudioActions(handlers), [handlers, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const recents = recentIds
        .map((id) => actions.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a));
      const rest = actions.filter((a) => !recentIds.includes(a.id));
      return { recents, list: rest };
    }
    const matched = actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.shortcut ?? '').toLowerCase().includes(q)
    );
    return { recents: [], list: matched };
  }, [actions, query, recentIds]);

  const flat = [...filtered.recents, ...filtered.list];

  const runSelected = (idx: number) => {
    const target = flat[idx];
    if (!target) return;
    recordRecent(target.id);
    setOpen(false);
    target.run();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="glass relative z-10 w-full max-w-[560px] overflow-hidden rounded-[24px] shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--stroke)] px-4 py-3.5">
              <Search className="h-4 w-4 text-[var(--text-3)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCursor(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCursor((c) => Math.min(flat.length - 1, c + 1));
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCursor((c) => Math.max(0, c - 1));
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runSelected(cursor);
                  }
                }}
                placeholder="Type a command or search actions…"
                className="flex-1 bg-transparent text-[13.5px] text-[var(--text)] outline-none"
              />
              <Keycap subtle>Esc</Keycap>
            </div>

            <div className="slab-scroll max-h-[380px] overflow-y-auto p-2">
              {filtered.recents.length > 0 && (
                <div className="mb-2">
                  <div className="px-3 py-1 text-[11px] font-medium text-[var(--text-3)]">
                    Recent
                  </div>
                  {filtered.recents.map((item, idx) => (
                    <button
                      key={`rec-${item.id}`}
                      type="button"
                      onClick={() => runSelected(idx)}
                      className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-[12.5px] ${
                        cursor === idx ? 'bg-[var(--glass-2)]' : 'hover:bg-[var(--glass-in)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Command className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span className="font-medium">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--text-3)]">{item.category}</span>
                        {item.shortcut && <Keycap>{item.shortcut}</Keycap>}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {filtered.list.map((item, i) => {
                const idx = filtered.recents.length + i;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => runSelected(idx)}
                    className={`flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-[12.5px] ${
                      cursor === idx ? 'bg-[var(--glass-2)]' : 'hover:bg-[var(--glass-in)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Command className="h-3.5 w-3.5 text-[var(--text-3)]" />
                      <span className="font-medium">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-[11px] text-[var(--text-3)]">{item.category}</span>
                      {item.shortcut && <Keycap>{item.shortcut}</Keycap>}
                    </span>
                  </button>
                );
              })}

              {flat.length === 0 && (
                <div className="py-8 text-center text-[12.5px] text-[var(--text-3)]">
                  No matching commands.
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
