import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, X } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { Keycap } from './Keycap';

const COACH_STEPS = [
  {
    title: 'Drop any photo here to split it into layers',
    body: 'Upload or paste an image, or explore the 16:9 sample scene right away.',
    posClass: 'top-[72px] left-[388px]',
  },
  {
    title: 'Press Space to see the layers in 3D',
    body: 'Flip between pixel-perfect Front parallax and Exploded depth inspection.',
    posClass: 'bottom-[94px] left-1/2 -translate-x-1/2',
    keycap: 'Space',
  },
  {
    title: 'Export ready-made web embeds, PSDs, and videos',
    body: 'Download full-res RGBA layers, Adobe PSDs, GLB scenes, or 4K loops from the top bar.',
    posClass: 'top-[76px] right-4',
  },
];

export function CoachMarks() {
  const coachStep = useStudioStore((s) => s.coachStep);
  const project = useStudioStore((s) => s.project);
  const presentMode = useStudioStore((s) => s.presentMode);
  const uploadModalOpen = useStudioStore((s) => s.uploadModalOpen);
  const projectsOpen = useStudioStore((s) => s.projectsOpen);
  const advanceCoachStep = useStudioStore((s) => s.advanceCoachStep);
  const dismissCoach = useStudioStore((s) => s.dismissCoach);

  if (!project || presentMode || uploadModalOpen || projectsOpen || coachStep >= COACH_STEPS.length) {
    return null;
  }

  const current = COACH_STEPS[coachStep];

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={coachStep}
        initial={{ opacity: 0, y: 8, filter: 'blur(8px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={{ opacity: 0, y: -6, filter: 'blur(6px)' }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className={`glass fixed z-40 hidden w-[276px] rounded-[18px] p-3 md:block ${current.posClass}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span className="font-mono-num text-[10.5px] font-medium text-[var(--text-3)]">
              {coachStep + 1} / {COACH_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            aria-label="Skip tips"
            onClick={dismissCoach}
            className="text-[var(--text-3)] hover:text-[var(--text)] transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text)]">
          <span>{current.title}</span>
          {current.keycap && <Keycap>{current.keycap}</Keycap>}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-2)]">{current.body}</p>

        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={dismissCoach}
            className="text-[11.5px] text-[var(--text-3)] hover:text-[var(--text-2)] transition-colors"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={advanceCoachStep}
            style={{ background: 'var(--primary-bg)', color: 'var(--primary-fg)' }}
            className="flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-transform active:scale-95"
          >
            <span>{coachStep === COACH_STEPS.length - 1 ? 'Done' : 'Next'}</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
