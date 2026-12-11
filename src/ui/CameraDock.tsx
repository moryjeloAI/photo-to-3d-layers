import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Aperture, Globe, Maximize2, MoreHorizontal, Square, ZoomIn, ZoomOut } from 'lucide-react';
import { useStudioStore } from '../state/store';
import { getStageController } from '../three/Stage';
import { ScrubField } from './ScrubField';
import { Keycap } from './Keycap';
import { startMotionRecording, stopMotionRecording } from '../export/recordController';
import type { DeviceFrameMode, GuideMode, OutlineMode, StageBgMode, ViewMode } from '../types/frost';

export function CameraDock() {
  const project = useStudioStore((s) => s.project);
  const viewMode = useStudioStore((s) => s.viewMode);
  const setViewMode = useStudioStore((s) => s.setViewMode);
  const updateScene = useStudioStore((s) => s.updateScene);
  const updateOptics = useStudioStore((s) => s.updateOptics);
  const guideMode = useStudioStore((s) => s.guideMode);
  const setGuideMode = useStudioStore((s) => s.setGuideMode);
  const compareSplitOpen = useStudioStore((s) => s.compareSplitOpen);
  const setCompareSplitOpen = useStudioStore((s) => s.setCompareSplitOpen);
  const depthOverlay = useStudioStore((s) => s.depthOverlay);
  const setDepthOverlay = useStudioStore((s) => s.setDepthOverlay);
  const deviceFrame = useStudioStore((s) => s.deviceFrame);
  const setDeviceFrame = useStudioStore((s) => s.setDeviceFrame);
  const setPresentMode = useStudioStore((s) => s.setPresentMode);
  const presentMode = useStudioStore((s) => s.presentMode);
  const slabCollapsed = useStudioStore((s) => s.settings.slabCollapsed);
  const recording = useStudioStore((s) => s.recording);
  const recordingProgress = useStudioStore((s) => s.recordingProgress);
  const recordingElapsedSec = useStudioStore((s) => s.recordingElapsedSec);
  const recordingLabel = useStudioStore((s) => s.recordingLabel);
  const triggerCameraReset = useStudioStore((s) => s.triggerCameraReset);
  const toggle360 = useStudioStore((s) => s.toggle360);

  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('mousedown', onOutside);
    };
  }, []);

  if (!project || presentMode) return null;

  const isPano = project.projection === 'equirectangular';
  const is360Active = isPano && viewMode === 'panorama';
  const viewOptions: Array<{ id: ViewMode; label: string; keycap: string; disabled?: boolean }> = [
    { id: 'front', label: 'Front', keycap: 'F' },
    { id: 'exploded', label: 'Exploded', keycap: 'E' },
    { id: 'orbit', label: 'Orbit', keycap: 'O' },
  ];



  const handleRecordClick = () => {
    if (recording) {
      stopMotionRecording();
      return;
    }
    void startMotionRecording(project);
  };

  return (
    <div
      className={`fixed bottom-3 sm:bottom-4 z-30 left-1/2 -translate-x-1/2 transition-[left] duration-300 ${
        !slabCollapsed ? 'md:left-[calc(50%+178px)] lg:left-[calc(50%+162px)]' : ''
      }`}
    >
      {recording ? (
        <div className="glass flex h-[54px] sm:h-[60px] items-center gap-3 sm:gap-3.5 rounded-full pr-2.5 pl-4 sm:pr-3 sm:pl-5">
          <span
            className="h-3 w-3 shrink-0 animate-pulse rounded-full"
            style={{ backgroundColor: 'var(--rec)', boxShadow: '0 0 12px var(--rec)' }}
          />
          <span className="font-mono-num text-[13px] font-semibold text-[var(--text)]">
            {recordingElapsedSec.toFixed(1)}s
          </span>
          <span className="hidden sm:inline text-[12px] text-[var(--text-2)] whitespace-nowrap">
            {recordingLabel}
          </span>
          <div className="h-2 w-24 sm:w-28 overflow-hidden rounded-full bg-[var(--glass-in)]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.round(recordingProgress * 100)}%`,
                backgroundColor: 'var(--rec)',
              }}
            />
          </div>
          <button
            type="button"
            title="Stop recording (R or Esc)"
            aria-label="Stop recording"
            onClick={() => stopMotionRecording()}
            style={{
              backgroundColor: 'rgba(255, 77, 106, 0.22)',
              borderColor: 'rgba(255, 77, 106, 0.55)',
            }}
            className="frost-interactive flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-semibold text-[#FF7A90] hover:brightness-110"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
          </button>
        </div>
      ) : (
        <div className="glass flex h-[52px] sm:h-[60px] items-center gap-1 sm:gap-2 rounded-full px-1.5 sm:px-2.5">
          {/* Segmented view selector with sliding solid pill */}
          <div className="flex items-center rounded-full bg-[var(--glass-in)] p-0.5 sm:p-1">
            {viewOptions.map((opt) => {
              const active = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setViewMode(opt.id)}
                  title={`${opt.label} view (${opt.keycap})`}
                  className={`relative flex h-8 sm:h-9 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[12px] sm:text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                    opt.disabled
                      ? 'opacity-30 cursor-not-allowed'
                      : active
                        ? 'text-[var(--primary-fg)]'
                        : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {active && !is360Active && (
                    <motion.span
                      layoutId="camera-dock-view-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      style={{ background: 'var(--primary-bg)' }}
                      className="absolute inset-0 rounded-full shadow-md"
                    />
                  )}
                  <span className="relative z-10 font-semibold">{opt.label}</span>
                  <span className="relative z-10 hidden sm:inline">
                    <Keycap subtle={!active}>{opt.keycap}</Keycap>
                  </span>
                </button>
              );
            })}
          </div>

          {/* One-click 360° toggle, always visible */}
          <button
            type="button"
            onClick={() => toggle360()}
            aria-pressed={is360Active}
            title={
              is360Active
                ? 'Exit 360° and go back to the flat layer stack (P)'
                : 'View in 360°: wrap the image around you and look around (P)'
            }
            style={
              is360Active
                ? {
                    background: 'linear-gradient(135deg, #6F8CFF 0%, #B07BFF 100%)',
                    color: '#FFFFFF',
                    borderColor: 'transparent',
                    boxShadow: '0 0 18px rgba(140, 130, 255, 0.55)',
                  }
                : { borderColor: 'rgba(140, 150, 255, 0.75)', color: 'var(--text)' }
            }
            className="frost-interactive flex h-8 sm:h-9 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-2.5 sm:px-3 text-[12px] sm:text-[12.5px] font-semibold whitespace-nowrap"
          >
            <Globe className="h-4 w-4" strokeWidth={1.8} />
            <span>360°</span>
            <span className="hidden sm:inline">
              <Keycap subtle={!is360Active}>P</Keycap>
            </span>
          </button>

          {/* Spread & Parallax liquid capsule ScrubFields */}
          <div className="hidden items-center gap-1.5 md:flex">
            <ScrubField
              variant="capsule"
              label="Spread"
              min={0}
              max={1.5}
              step={0.01}
              decimals={2}
              value={project.scene.spread}
              defaultValue={0.15}
              unit="×"
              hint="Spread: how far apart the layers float in 3D (- / =)"
              onChange={(spread) => updateScene({ spread }, false)}
            />
            <ScrubField
              variant="capsule"
              label="Parallax"
              min={0}
              max={2.5}
              step={0.05}
              decimals={2}
              value={project.scene.parallax}
              defaultValue={1.1}
              unit="×"
              hint="Parallax: how strongly layers shift when you look around"
              onChange={(parallax) => updateScene({ parallax }, false)}
            />
          </div>

          {/* Camera Zoom & Reset controls */}
          <div className="hidden items-center rounded-full bg-[var(--glass-in)] p-0.5 sm:flex">
            <button
              type="button"
              title="Zoom out (scroll down)"
              aria-label="Zoom out"
              onClick={() => getStageController()?.zoomBy(0.82)}
              className="frost-interactive flex h-8 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              title="Reset camera framing (0 or double-click)"
              aria-label="Reset camera"
              onClick={() => triggerCameraReset()}
              className="frost-interactive flex h-8 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap text-[var(--text-2)] hover:text-[var(--text)]"
            >
              Reset
            </button>
            <button
              type="button"
              title="Zoom in (scroll up)"
              aria-label="Zoom in"
              onClick={() => getStageController()?.zoomBy(1.22)}
              className="frost-interactive flex h-8 w-7 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
          </div>

          {/* Focus (DoF) */}
          <button
            type="button"
            title="Depth of Field Focus"
            aria-label="Toggle Depth of Field"
            onClick={() => updateOptics({ dofEnabled: !project.optics.dofEnabled })}
            style={
              project.optics.dofEnabled
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }
                : undefined
            }
            className="frost-interactive hidden sm:flex h-11 w-11 items-center justify-center rounded-full border border-transparent text-[var(--text-2)] hover:text-[var(--text)]"
          >
            <Aperture className="h-4 w-4" strokeWidth={1.6} />
          </button>

          {/* Record motion loop (R) */}
          <button
            type="button"
            title="Record Motion Loop (R)"
            aria-label="Record Motion Loop"
            onClick={handleRecordClick}
            className="frost-interactive flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-[var(--glass-in)]"
          >
            <span
              className="h-3 sm:h-3.5 w-3 sm:w-3.5 rounded-full"
              style={{
                backgroundColor: 'var(--rec)',
                boxShadow: '0 0 12px var(--rec)',
              }}
            />
          </button>

          {/* Present mode (Tab) */}
          <button
            type="button"
            title="Present mode — hide UI (Tab)"
            aria-label="Present mode"
            onClick={() => setPresentMode(true)}
            className="frost-interactive hidden h-11 w-11 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)] sm:flex"
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.6} />
          </button>

          {/* View Options popover */}
          <div ref={moreRef} className="relative">
            <button
              type="button"
              title="View options"
              aria-label="View options"
              onClick={() => setMoreOpen((o) => !o)}
              className="frost-interactive flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--text-2)] hover:text-[var(--text)]"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.6} />
            </button>

            {moreOpen && (
              <div className="glass absolute right-0 bottom-[62px] z-50 w-64 rounded-[20px] p-3 shadow-2xl">
                <div className="space-y-3 text-[12px]">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[var(--text-2)]">
                      <span>Guides</span>
                      <Keycap subtle>G</Keycap>
                    </div>
                    <div className="grid grid-cols-4 gap-1 rounded-[10px] bg-[var(--glass-in)] p-1">
                      {(['off', 'thirds', 'safe', 'grid'] as GuideMode[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGuideMode(g)}
                          className={`rounded-[7px] py-1 text-[11px] capitalize ${
                            guideMode === g
                              ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                              : 'text-[var(--text-3)] hover:text-[var(--text)]'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-2)]">Compare split (Hold C)</span>
                    <button
                      type="button"
                      onClick={() => setCompareSplitOpen(!compareSplitOpen)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        compareSplitOpen
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                      }`}
                    >
                      {compareSplitOpen ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-2)]">Depth-map overlay (M)</span>
                    <button
                      type="button"
                      disabled={!project.depthMapDataUrl}
                      onClick={() => setDepthOverlay(!depthOverlay)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium disabled:opacity-35 ${
                        depthOverlay
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--glass-in)] text-[var(--text-2)]'
                      }`}
                    >
                      {depthOverlay ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[var(--text-2)]">
                      <span>Card outlines</span>
                      <Keycap subtle>⇧O</Keycap>
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[var(--glass-in)] p-1">
                      {(['auto', 'always', 'never'] as OutlineMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => updateScene({ outlineMode: m })}
                          className={`rounded-[7px] py-1 text-[11px] capitalize ${
                            project.scene.outlineMode === m
                              ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                              : 'text-[var(--text-3)] hover:text-[var(--text)]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1 block text-[var(--text-2)]">Stage background</span>
                    <div className="grid grid-cols-4 gap-1 rounded-[10px] bg-[var(--glass-in)] p-1">
                      {(['ambient', 'checker', 'black', 'white'] as StageBgMode[]).map((bg) => (
                        <button
                          key={bg}
                          type="button"
                          onClick={() => updateScene({ stageBg: bg })}
                          className={`rounded-[7px] py-1 text-[11px] capitalize ${
                            project.scene.stageBg === bg
                              ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                              : 'text-[var(--text-3)] hover:text-[var(--text)]'
                          }`}
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1 block text-[var(--text-2)]">Device frame</span>
                    <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[var(--glass-in)] p-1">
                      {(['desktop', 'tablet', 'phone'] as DeviceFrameMode[]).map((df) => (
                        <button
                          key={df}
                          type="button"
                          onClick={() => setDeviceFrame(df)}
                          className={`rounded-[7px] py-1 text-[11px] capitalize ${
                            deviceFrame === df
                              ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                              : 'text-[var(--text-3)] hover:text-[var(--text)]'
                          }`}
                        >
                          {df}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
