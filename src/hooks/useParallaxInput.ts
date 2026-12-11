import { useEffect, useRef } from 'react';
import type { InteractionPreviewMode } from '../types/frost';

export interface ParallaxState {
  targetX: number;
  targetY: number;
  scrollSep: number;
  heldKeys: Set<string>;
}

/**
 * Tracks pointer, arrow/WASD keys, scroll wheel separation, and autoplay idle drift
 * for critically damped spring parallax in the 3D stage.
 */
export function useParallaxInput(
  containerRef: React.RefObject<HTMLElement | null>,
  mode: InteractionPreviewMode,
  enabled: boolean
) {
  const stateRef = useRef<ParallaxState>({
    targetX: 0,
    targetY: 0,
    scrollSep: 0,
    heldKeys: new Set(),
  });

  useEffect(() => {
    if (!enabled) return;
    const el = containerRef.current;

    const onPointerMove = (e: PointerEvent) => {
      if (mode !== 'mouse' && mode !== 'gyro') return;
      const rect = el?.getBoundingClientRect();
      const w = rect?.width || window.innerWidth;
      const h = rect?.height || window.innerHeight;
      const cx = rect ? rect.left + w / 2 : w / 2;
      const cy = rect ? rect.top + h / 2 : h / 2;
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / (w * 0.45)));
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / (h * 0.45)));
      stateRef.current.targetX = nx;
      stateRef.current.targetY = ny;
    };

    const onWheel = (e: WheelEvent) => {
      if (mode !== 'scroll') return;
      stateRef.current.scrollSep = Math.max(
        0,
        Math.min(1.5, stateRef.current.scrollSep + e.deltaY * 0.0012)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.target as HTMLElement | null)?.dataset.scrubField === 'true') return;
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
        stateRef.current.heldKeys.add(k);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      stateRef.current.heldKeys.delete(e.key.toLowerCase());
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [containerRef, mode, enabled]);

  return stateRef;
}
