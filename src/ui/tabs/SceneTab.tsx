import { useStudioStore } from '../../state/store';
import { ScrubField } from '../ScrubField';
import { computeAutoOverscan } from '../../utils/frostMath';
import { LIGHTING_DEFAULTS, resolveLighting } from '../../three/lighting';
import type {
  InteractionPreviewMode,
  OutlineMode,
  PreviewQuality,
  StageBgMode,
} from '../../types/frost';

export function SceneTab() {
  const project = useStudioStore((s) => s.project);
  const updateScene = useStudioStore((s) => s.updateScene);
  const settings = useStudioStore((s) => s.settings);
  const updateSettings = useStudioStore((s) => s.updateSettings);
  const updateOptics = useStudioStore((s) => s.updateOptics);

  if (!project) return null;

  const { scene, optics } = project;
  const light = resolveLighting(optics);
  const isPanoProjection = project.projection === 'equirectangular';

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text)]">Scene</h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-3)]">
          Camera, interaction mode, and stage framing
        </p>
      </div>

      <div className="slab-scroll slab-scroll-mask flex-1 space-y-5 overflow-y-auto px-4 pt-3 pb-6">
        {/* Lighting */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Lighting &amp; shadows</h3>
            <button
              type="button"
              onClick={() => updateOptics({ lightEnabled: !light.enabled })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                light.enabled
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {light.enabled ? 'On' : 'Off'}
            </button>
          </div>
          <p className="text-[11.5px] leading-snug text-[var(--text-3)]">
            {isPanoProjection
              ? 'Lighting applies to the flat layer stack. Leave 360° to use it.'
              : 'Drag the glowing light on the stage, or the subject itself. Shading, rim light and cast shadows update with every move.'}
          </p>
          {light.enabled && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <ScrubField
                  variant="stacked"
                  label="Light X"
                  min={-1.5}
                  max={1.5}
                  step={0.01}
                  value={light.x}
                  defaultValue={-0.4}
                  hint="Key light position, left to right"
                  onChange={(shadowDirX) => updateOptics({ shadowDirX }, false)}
                />
                <ScrubField
                  variant="stacked"
                  label="Light Y"
                  min={-1.5}
                  max={1.5}
                  step={0.01}
                  value={light.y}
                  defaultValue={0.6}
                  hint="Key light position, bottom to top"
                  onChange={(shadowDirY) => updateOptics({ shadowDirY }, false)}
                />
              </div>
              <ScrubField
                label="Light distance"
                min={0}
                max={1}
                step={0.01}
                value={light.height}
                defaultValue={LIGHTING_DEFAULTS.lightHeight}
                hint="Closer light = longer, sharper-angled shadows and stronger falloff"
                onChange={(lightHeight) => updateOptics({ lightHeight }, false)}
              />
              <ScrubField
                label="Intensity"
                min={0}
                max={2}
                step={0.05}
                value={light.intensity}
                defaultValue={LIGHTING_DEFAULTS.lightIntensity}
                unit="×"
                hint="How strongly the key light reshades the layers"
                onChange={(lightIntensity) => updateOptics({ lightIntensity }, false)}
              />
              <ScrubField
                label="Rim light"
                min={0}
                max={1.5}
                step={0.05}
                value={light.rim}
                defaultValue={LIGHTING_DEFAULTS.rimStrength}
                hint="Edge highlight on the side of the subject facing the light"
                onChange={(rimStrength) => updateOptics({ rimStrength }, false)}
              />
              <ScrubField
                label="Shadow strength"
                min={0}
                max={1}
                step={0.01}
                value={light.shadowStrength}
                defaultValue={0.25}
                hint="Darkness of shadows cast onto the layers behind"
                onChange={(shadowStrength) => updateOptics({ shadowStrength }, false)}
              />
              <ScrubField
                label="Shadow softness"
                min={0}
                max={1}
                step={0.01}
                value={light.shadowSoftness}
                defaultValue={0.5}
                hint="Blur of the cast shadows; it also grows with distance"
                onChange={(shadowSoftness) => updateOptics({ shadowSoftness }, false)}
              />
              <label className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
                <span className="text-[12.5px] text-[var(--text-2)]">Light color</span>
                <input
                  type="color"
                  value={light.color}
                  onChange={(e) => updateOptics({ lightColor: e.target.value }, false)}
                  className="h-6 w-10 cursor-pointer rounded border-0 bg-transparent"
                  aria-label="Light color"
                />
              </label>
            </>
          )}
        </section>

        {/* Camera */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Camera</h3>
          <ScrubField
            label="Field of view"
            min={20}
            max={75}
            step={1}
            value={scene.fov}
            defaultValue={36}
            unit="°"
            hint="Camera focal angle (20° telephoto to 75° wide)"
            onChange={(fov) => updateScene({ fov }, false)}
          />
          <ScrubField
            label="Orbit damping"
            min={0.02}
            max={0.25}
            step={0.01}
            value={scene.orbitDamping}
            defaultValue={0.08}
            hint="Orbit momentum smoothness"
            onChange={(orbitDamping) => updateScene({ orbitDamping }, false)}
          />
          <div className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
            <span className="text-[12.5px] text-[var(--text-2)]">Auto-rotate in Orbit</span>
            <button
              type="button"
              onClick={() => updateScene({ autoRotateOrbit: !scene.autoRotateOrbit })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                scene.autoRotateOrbit
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {scene.autoRotateOrbit ? 'On' : 'Off'}
            </button>
          </div>
          {scene.autoRotateOrbit && (
            <ScrubField
              label="Rotate speed"
              min={0.2}
              max={3.0}
              step={0.1}
              value={scene.autoRotateSpeed}
              defaultValue={0.7}
              unit="×"
              onChange={(autoRotateSpeed) => updateScene({ autoRotateSpeed }, false)}
            />
          )}
        </section>

        {/* Interaction preview */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Interaction preview</h3>
          <div className="grid grid-cols-4 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
            {(['mouse', 'gyro', 'scroll', 'autoplay'] as InteractionPreviewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => updateScene({ interactionMode: mode })}
                className={`rounded-[8px] py-1.5 text-[11.5px] capitalize ${
                  scene.interactionMode === mode
                    ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                    : 'text-[var(--text-3)] hover:text-[var(--text)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        {/* Overscan */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Auto-overscan</h3>
            <button
              type="button"
              onClick={() => updateScene({ autoOverscan: !scene.autoOverscan })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                scene.autoOverscan
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {scene.autoOverscan ? 'On' : 'Off'}
            </button>
          </div>
          {scene.autoOverscan && (
            <div className="grid grid-cols-2 gap-1.5">
              {project.layers.slice(0, 6).map((l) => {
                const minPct = Math.round(
                  (computeAutoOverscan(l.depth, optics.focalDepth, scene.parallax) - 1) * 100
                );
                return (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-[10px] bg-[var(--glass-in)] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate text-[var(--text-2)]">{l.name}</span>
                    <span className="font-mono-num text-[var(--text)]">+{minPct}%</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Stage */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Stage</h3>
          <div className="grid grid-cols-4 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
            {(['ambient', 'checker', 'black', 'white'] as StageBgMode[]).map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => updateScene({ stageBg: bg })}
                className={`rounded-[8px] py-1.5 text-[11.5px] capitalize ${
                  scene.stageBg === bg
                    ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                    : 'text-[var(--text-3)] hover:text-[var(--text)]'
                }`}
              >
                {bg}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
            <span className="text-[12.5px] text-[var(--text-2)]">Floor shadow</span>
            <button
              type="button"
              onClick={() => updateScene({ floorShadow: !scene.floorShadow })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                scene.floorShadow
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {scene.floorShadow ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] px-3 py-2">
            <span className="text-[12.5px] text-[var(--text-2)]">Card labels</span>
            <button
              type="button"
              onClick={() => updateScene({ showLabels: !scene.showLabels })}
              className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                scene.showLabels
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--glass-in)] text-[var(--text-3)]'
              }`}
            >
              {scene.showLabels ? 'On' : 'Off'}
            </button>
          </div>

          <div>
            <span className="mb-1 block text-[11.5px] text-[var(--text-3)]">Card outlines</span>
            <div className="grid grid-cols-3 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
              {(['auto', 'always', 'never'] as OutlineMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateScene({ outlineMode: m })}
                  className={`rounded-[8px] py-1 text-[11.5px] capitalize ${
                    scene.outlineMode === m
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
            <span className="mb-1 block text-[11.5px] text-[var(--text-3)]">Projection</span>
            <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
              {(
                [
                  { id: 'flat', label: 'Flat stack' },
                  { id: 'equirectangular', label: '360° Panorama' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateScene({ projection: p.id })}
                  className={`rounded-[8px] py-1.5 text-[11.5px] ${
                    scene.projection === p.id
                      ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                      : 'text-[var(--text-3)] hover:text-[var(--text)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section className="space-y-2 border-t border-[var(--stroke)] pt-4">
          <h3 className="text-[12.5px] font-medium text-[var(--text-2)]">Appearance</h3>
          <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-[var(--stroke)] bg-[var(--glass-in)] p-1">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateSettings({ theme: t })}
                className={`rounded-[8px] py-1.5 text-[11.5px] capitalize ${
                  settings.theme === t
                    ? 'bg-[var(--glass-2)] font-semibold text-[var(--text)]'
                    : 'text-[var(--text-3)] hover:text-[var(--text)]'
                }`}
              >
                Frost {t}
              </button>
            ))}
          </div>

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
                      : 'text-[var(--text-3)] hover:text-[var(--text)]'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
