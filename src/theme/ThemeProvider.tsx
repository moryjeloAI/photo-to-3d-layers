import { useEffect, useRef, useState } from 'react';
import {
  buildAmbientComposite,
  clampAccentForTheme,
  computeSafeGlassAlpha,
  type ThemeMode,
} from './ambient';
import { useStudioStore } from '../state/store';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useStudioStore((s) => s.settings.theme);
  const tintFromImage = useStudioStore((s) => s.settings.tintFromImage);
  const reduceTransparency = useStudioStore((s) => s.settings.reduceTransparency);
  const layers = useStudioStore((s) => s.project?.layers ?? null);
  const projectWidth = useStudioStore((s) => s.project?.width ?? 1440);
  const projectHeight = useStudioStore((s) => s.project?.height ?? 960);
  const projectId = useStudioStore((s) => s.project?.id ?? '');
  const setExtractedPalette = useStudioStore((s) => s.setExtractedPalette);

  const [backdropUrl, setBackdropUrl] = useState<string | null>(null);
  const [prevBackdropUrl, setPrevBackdropUrl] = useState<string | null>(null);
  const [fadingIn, setFadingIn] = useState(false);
  const currentUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-reduce-transparency', reduceTransparency ? 'true' : 'false');
  }, [theme, reduceTransparency]);

  // Recompute ambient composite when visible layers or project changes
  const visibleSignature = layers
    ? layers
        .filter((l) => l.visible)
        .map((l) => `${l.id}:${l.opacity}:${l.sourceDataUrl.slice(0, 48)}:${l.sourceDataUrl.length}`)
        .join('|')
    : '';

  useEffect(() => {
    let cancelled = false;
    if (!layers || layers.length === 0) {
      setBackdropUrl(null);
      setPrevBackdropUrl(null);
      currentUrlRef.current = null;
      const root = document.documentElement;
      root.style.removeProperty('--glass');
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-soft');
      return;
    }

    // Order back-to-front for composite
    const backToFront = [...layers]
      .filter((l) => l.visible)
      .sort((a, b) => a.depth - b.depth)
      .map((l) => ({ url: l.sourceDataUrl, opacity: l.opacity }));

    const aspect = projectWidth / Math.max(1, projectHeight);
    void buildAmbientComposite(backToFront, aspect).then((analysis) => {
      if (cancelled || !analysis) return;

      if (currentUrlRef.current && currentUrlRef.current !== analysis.dataUrl) {
        setPrevBackdropUrl(currentUrlRef.current);
        setFadingIn(true);
        setTimeout(() => setFadingIn(false), 820);
      }
      currentUrlRef.current = analysis.dataUrl;
      setBackdropUrl(analysis.dataUrl);

      if (analysis.palette.length > 0) {
        setExtractedPalette(analysis.palette);
      }

      const root = document.documentElement;
      if (!reduceTransparency) {
        const safeAlphaLeft = computeSafeGlassAlpha(analysis.leftPanelRgb, theme as ThemeMode);
        const safeAlphaRight = computeSafeGlassAlpha(analysis.rightRailRgb, theme as ThemeMode);
        const finalAlpha = Math.max(safeAlphaLeft, safeAlphaRight);
        root.style.setProperty('--glass', `rgba(255, 255, 255, ${finalAlpha})`);
      } else {
        root.style.removeProperty('--glass');
      }

      if (tintFromImage && analysis.palette.length > 0) {
        const { accent, accentSoft } = clampAccentForTheme(analysis.palette, theme as ThemeMode);
        root.style.setProperty('--accent', accent);
        root.style.setProperty('--accent-soft', accentSoft);
      } else {
        root.style.removeProperty('--accent');
        root.style.removeProperty('--accent-soft');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [projectId, visibleSignature, projectWidth, projectHeight, theme, tintFromImage, reduceTransparency, setExtractedPalette]);

  const filterStyle =
    theme === 'dark'
      ? 'blur(80px) saturate(1.5) brightness(0.40)'
      : 'blur(80px) saturate(1.25) brightness(1.12)';

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Ambient Backdrop Stack */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {!backdropUrl ? (
          <div
            className="animate-ambient-drift absolute -inset-12"
            style={{
              background:
                theme === 'dark'
                  ? 'radial-gradient(60% 60% at 28% 35%, rgba(175,192,255,0.16), transparent 70%), radial-gradient(55% 55% at 75% 65%, rgba(255,158,128,0.14), transparent 70%), #0B0C10'
                  : 'radial-gradient(60% 60% at 28% 35%, rgba(81,100,240,0.14), transparent 70%), radial-gradient(55% 55% at 75% 65%, rgba(255,158,128,0.16), transparent 70%), #F4F3F8',
            }}
          />
        ) : (
          <>
            {prevBackdropUrl && fadingIn && (
              <img
                src={prevBackdropUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  transform: 'scale(1.24)',
                  filter: filterStyle,
                }}
              />
            )}
            <img
              src={backdropUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-out"
              style={{
                transform: 'scale(1.24)',
                filter: filterStyle,
                opacity: 1,
              }}
            />
          </>
        )}

        {/* Vignette Veil */}
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'dark'
                ? 'radial-gradient(ellipse 80% 70% at 55% 45%, transparent, rgba(8, 9, 14, 0.55))'
                : 'rgba(250, 249, 252, 0.58)',
          }}
        />

        {/* 6% SVG feTurbulence Grain to prevent 4K gradient banding */}
        <svg
          className="absolute inset-0 h-full w-full opacity-[0.06]"
          style={{ mixBlendMode: 'overlay' }}
          aria-hidden="true"
        >
          <filter id="frost-grain-filter">
            <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#frost-grain-filter)" />
        </svg>
      </div>

      {/* App Layer */}
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  );
}
