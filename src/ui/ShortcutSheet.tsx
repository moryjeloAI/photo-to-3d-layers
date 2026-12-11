import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { Keycap } from './Keycap';

const SHORTCUT_GROUPS = [
  {
    title: 'View',
    items: [
      ['Front / Exploded / Orbit / 360°', 'F / E / O / P'],
      ['Toggle Front ↔ Exploded', 'Space'],
      ['Parallax look / Orbit nudge', 'Arrows / WASD'],
      ['Present mode (hide UI)', 'Tab'],
      ['Reset camera / Frame all', '0 / ⇧F'],
      ['Cycle guides / Depth overlay', 'G / M'],
      ['Card outlines / Compare original', '⇧O / Hold C'],
    ],
  },
  {
    title: 'Layers',
    items: [
      ['Select layer 1–9', '1–9'],
      ['Solo layer 1–9', 'Alt+1–9'],
      ['Hide / Lock selected layer', 'H / L'],
      ['Push back / Pull forward', '[ / ]'],
      ['Duplicate / Delete layer', '⌘D / Del'],
    ],
  },
  {
    title: 'Scene & Tools',
    items: [
      ['Spread down / up', '- / ='],
      ['Parallax down / up', '⇧- / ⇧='],
      ['Add text layer (Pro)', 'T'],
      ['AI Brush touch-up (Pro)', 'B'],
      ['Record motion loop', 'R'],
    ],
  },
  {
    title: 'File & App',
    items: [
      ['Undo / Redo', '⌘Z / ⌘⇧Z'],
      ['Command palette / Shortcuts', '⌘K / ?'],
      ['Save / Upload / Paste', '⌘S / ⌘O / ⌘V'],
      ['Export layers ZIP', '⌘⇧E'],
      ['Collapse slab / Pro / Theme', '⌘B / ⌘. / ⌘⇧D'],
    ],
  },
] as const;

export function ShortcutSheet() {
  const open = useStudioStore((s) => s.shortcutSheetOpen);
  const setOpen = useStudioStore((s) => s.setShortcutSheetOpen);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="glass relative z-10 w-full max-w-[740px] rounded-[26px] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--stroke)] pb-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--text)]">
                  Keyboard shortcuts
                </h2>
                <p className="text-[12px] text-[var(--text-3)]">
                  Shortcuts pause automatically while typing or scrubbing values
                </p>
              </div>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-2)] hover:bg-[var(--glass-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h3 className="text-[12.5px] font-semibold text-[var(--accent)]">
                    {group.title}
                  </h3>
                  <div className="space-y-1.5">
                    {group.items.map(([label, keys]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between rounded-[10px] bg-[var(--glass-in)] px-3 py-1.5 text-[12px]"
                      >
                        <span className="text-[var(--text-2)]">{label}</span>
                        <Keycap>{keys}</Keycap>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
