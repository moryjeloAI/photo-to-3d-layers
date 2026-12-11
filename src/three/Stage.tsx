import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStudioStore } from '../state/store';
import {
  FRONT_CAMERA_D,
  computeAutoOverscan,
  computePanoramaSphereRadius,
  computeProjectiveScaleCompensation,
  computeStageViewportLayout,
  computeWorldZ,
} from '../utils/frostMath';
import { blendModeToUniformInt, createLayerShaderMaterial } from './layerMaterial';
import { createContactShadowTexture, createRoundedCardOutline } from './outlines';
import { useParallaxInput } from '../hooks/useParallaxInput';
import type { Layer } from '../types/frost';

interface LayerVisual {
  layer: Layer;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  texture: THREE.Texture;
  outline: ReturnType<typeof createRoundedCardOutline>;
  baseW: number;
  baseH: number;
}

export interface StageCaptureParams {
  width: number;
  height: number;
  spread: number;
  parallax: number;
  focalDepth: number;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
}

export interface StageController {
  renderOfflineFrame: (params: StageCaptureParams, targetCanvas: HTMLCanvasElement) => void;
  getSceneSnapshot: () => THREE.Scene | null;
  zoomBy: (factor: number) => void;
}

let activeController: StageController | null = null;
export function getStageController(): StageController | null {
  return activeController;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function Stage({
  onSelectHotspot,
}: {
  onSelectHotspot?: (hotspotTitle: string, description: string, url?: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const project = useStudioStore((s) => s.project);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const viewMode = useStudioStore((s) => s.viewMode);
  const guideMode = useStudioStore((s) => s.guideMode);
  const compareHold = useStudioStore((s) => s.compareHold);
  const compareSplitOpen = useStudioStore((s) => s.compareSplitOpen);
  const compareSplitRatio = useStudioStore((s) => s.compareSplitRatio);
  const setCompareSplitRatio = useStudioStore((s) => s.setCompareSplitRatio);
  const depthOverlay = useStudioStore((s) => s.depthOverlay);
  const normalOverlay = useStudioStore((s) => s.normalOverlay);
  const overlayOpacity = useStudioStore((s) => s.overlayOpacity);
  const deviceFrame = useStudioStore((s) => s.deviceFrame);
  const presentMode = useStudioStore((s) => s.presentMode);
  const recording = useStudioStore((s) => s.recording);
  const slabCollapsed = useStudioStore((s) => s.settings.slabCollapsed);
  const previewQuality = useStudioStore((s) => s.settings.previewQuality);
  const cameraResetNonce = useStudioStore((s) => s.cameraResetNonce);
  const frameAllNonce = useStudioStore((s) => s.frameAllNonce);
  const processing = useStudioStore((s) => s.processing);

  const parallaxInputRef = useParallaxInput(
    containerRef,
    project?.scene.interactionMode ?? 'mouse',
    Boolean(project)
  );

  const [projectedLabels, setProjectedLabels] = useState<
    Array<{
      id: string;
      name: string;
      color: string;
      x: number;
      y: number;
      selected: boolean;
      visible: boolean;
    }>
  >([]);

  const [projectedHotspots, setProjectedHotspots] = useState<
    Array<{
      id: string;
      title: string;
      description: string;
      url?: string;
      x: number;
      y: number;
      color: string;
    }>
  >([]);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const layerGroupRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const visualsRef = useRef<LayerVisual[]>([]);
  const floorShadowRef = useRef<THREE.Mesh | null>(null);
  const depthTexRef = useRef<THREE.Texture | null>(null);
  const backdropTexRef = useRef<THREE.FramebufferTexture | null>(null);
  const isSoftwareGlRef = useRef(false);
  const needsRenderRef = useRef(true);
  const previewQualityRef = useRef(previewQuality);
  previewQualityRef.current = previewQuality;
  const resizeFnRef = useRef<(() => void) | null>(null);

  // Camera transition state (700ms interruptible ease-in-out-cubic)
  const transitionRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromOutline: number;
    toOutline: number;
    currOutline: number;
  }>({
    active: false,
    startTime: 0,
    duration: 700,
    fromPos: new THREE.Vector3(0, 0, FRONT_CAMERA_D),
    toPos: new THREE.Vector3(0, 0, FRONT_CAMERA_D),
    fromTarget: new THREE.Vector3(0, 0, 0),
    toTarget: new THREE.Vector3(0, 0, 0),
    fromOutline: 0,
    toOutline: 0,
    currOutline: 0,
  });

  // Critically damped spring state for parallax
  const springRef = useRef({ x: 0, y: 0, vx: 0, vy: 0 });
  const panoLookRef = useRef({ yaw: 0, pitch: 0, fov: 68 });

  // Latest store refs for RAF loop without recreating WebGL context
  const latestRef = useRef({
    project,
    selectedLayerId,
    viewMode,
    presentMode,
    recording,
    slabCollapsed,
    processing,
  });
  latestRef.current = {
    project,
    selectedLayerId,
    viewMode,
    presentMode,
    recording,
    slabCollapsed,
    processing,
  };

  // Initialize Three.js WebGLRenderer once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    isSoftwareGlRef.current = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

    const scene = new THREE.Scene();
    const layerGroup = new THREE.Group();
    scene.add(layerGroup);

    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 220);
    camera.position.set(0, 0, FRONT_CAMERA_D);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.5;
    controls.maxDistance = 75;

    // Soft radial floor contact shadow
    const shadowTex = createContactShadowTexture();
    const shadowGeom = new THREE.PlaneGeometry(10, 10);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const floorShadow = new THREE.Mesh(shadowGeom, shadowMat);
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, -3.2, 0);
    scene.add(floorShadow);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    layerGroupRef.current = layerGroup;
    cameraRef.current = camera;
    controlsRef.current = controls;
    floorShadowRef.current = floorShadow;

    const resize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const q = previewQualityRef.current;
      const cap = q === 'balanced' ? 1.5 : q === 'native4k' ? window.devicePixelRatio || 2 : 2.0;
      const dpr = Math.min(window.devicePixelRatio || 1, cap);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRenderRef.current = true;
    };
    resizeFnRef.current = resize;
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const onControlChange = () => {
      needsRenderRef.current = true;
    };
    const onControlStart = () => {
      transitionRef.current.active = false;
      needsRenderRef.current = true;
    };
    controls.addEventListener('change', onControlChange);
    controls.addEventListener('start', onControlStart);

    const drawSizeScratch = new THREE.Vector2();
    const renderPassWithBlend = (
      targetRenderer: THREE.WebGLRenderer,
      targetScene: THREE.Scene,
      targetCam: THREE.Camera,
      visualsList: LayerVisual[],
      shadowMesh: THREE.Mesh | null
    ) => {
      const hasBlend = visualsList.some(
        (v) => v.mesh.visible && v.layer.blend !== 'normal'
      );
      if (!hasBlend) {
        targetRenderer.render(targetScene, targetCam);
        return;
      }

      targetRenderer.getDrawingBufferSize(drawSizeScratch);
      const drawW = Math.max(1, Math.round(drawSizeScratch.x));
      const drawH = Math.max(1, Math.round(drawSizeScratch.y));

      let fb = backdropTexRef.current;
      if (!fb || fb.image.width !== drawW || fb.image.height !== drawH) {
        fb?.dispose();
        fb = new THREE.FramebufferTexture(drawW, drawH);
        backdropTexRef.current = fb;
      }

      const visStates = visualsList.map((v) => v.mesh.visible);
      const shadowVis = shadowMesh ? shadowMesh.visible : false;

      const prevAutoClear = targetRenderer.autoClear;
      targetRenderer.autoClear = false;
      targetRenderer.setRenderTarget(null);
      targetRenderer.clear();

      visualsList.forEach((v) => {
        v.mesh.visible = false;
      });

      if (shadowMesh && shadowVis) {
        targetRenderer.render(targetScene, targetCam);
        shadowMesh.visible = false;
      }

      const ordered = visualsList
        .map((v, idx) => ({ v, wasVisible: visStates[idx] }))
        .filter((item) => item.wasVisible)
        .sort((a, b) => a.v.mesh.renderOrder - b.v.mesh.renderOrder);

      for (const { v } of ordered) {
        const modeInt = blendModeToUniformInt(v.layer.blend);
        v.material.uniforms.uBlendMode.value = modeInt;
        if (modeInt > 0) {
          targetRenderer.copyFramebufferToTexture(fb);
          v.material.uniforms.uBackdropMap.value = fb;
          v.material.uniforms.uViewportSize.value.set(drawW, drawH);
        }
        v.mesh.visible = true;
        targetRenderer.render(targetScene, targetCam);
        v.mesh.visible = false;
      }

      visualsList.forEach((v, idx) => {
        v.mesh.visible = visStates[idx];
      });
      if (shadowMesh) shadowMesh.visible = shadowVis;
      targetRenderer.autoClear = prevAutoClear;
    };

    // Offline high-res & zoom controller
    activeController = {
      getSceneSnapshot: () => sceneRef.current,
      zoomBy: (factor: number) => {
        const cam = cameraRef.current;
        const ctrls = controlsRef.current;
        if (!cam || !ctrls || factor <= 0) return;

        if (latestRef.current.viewMode === 'panorama') {
          panoLookRef.current.fov = THREE.MathUtils.clamp(
            panoLookRef.current.fov / factor,
            28,
            105
          );
          needsRenderRef.current = true;
          return;
        }

        transitionRef.current.active = false;
        const offset = cam.position.clone().sub(ctrls.target);
        const currDist = Math.max(0.5, offset.length());
        const nextDist = THREE.MathUtils.clamp(currDist / factor, ctrls.minDistance, ctrls.maxDistance);
        offset.normalize().multiplyScalar(nextDist);
        cam.position.copy(ctrls.target).add(offset);
        ctrls.update();
        needsRenderRef.current = true;
      },
      renderOfflineFrame: (params, targetCanvas) => {
        const offRenderer = rendererRef.current;
        const offScene = sceneRef.current;
        const group = layerGroupRef.current;
        const proj = latestRef.current.project;
        if (!offRenderer || !offScene || !proj) return;

        const prevW = host.clientWidth;
        const prevH = host.clientHeight;
        const prevDpr = offRenderer.getPixelRatio();
        const prevRot = group ? group.rotation.clone() : null;
        if (group) group.rotation.set(0, 0, 0);

        const capCam = camera.clone();
        capCam.clearViewOffset();
        capCam.aspect = params.width / params.height;
        capCam.updateProjectionMatrix();

        visualsRef.current.forEach((v) => {
          v.mesh.visible = v.layer.visible;
          v.mesh.renderOrder = Math.round(v.layer.depth * 100);
          v.outline.group.visible = false;
          const worldZ = computeWorldZ(v.layer.depth, params.spread);
          v.mesh.position.z = worldZ;
          const comp = computeProjectiveScaleCompensation(worldZ, FRONT_CAMERA_D);
          v.mesh.scale.setScalar(comp * v.layer.scale * v.layer.overscan);
          v.material.uniforms.uCornerRadius.value = 0;
          v.material.uniforms.uFrameBorderAlpha.value = 0;
          v.material.uniforms.uBlendMode.value = blendModeToUniformInt(v.layer.blend);
          const dist = Math.abs(v.layer.depth - params.focalDepth);
          v.material.uniforms.uBlurRadius.value = proj.optics.dofEnabled
            ? dist * proj.optics.aperture * 14.0
            : 0;
        });

        const dist = FRONT_CAMERA_D / Math.max(0.4, params.zoom);
        const yawRad = (params.yawDeg * Math.PI) / 180;
        const pitchRad = (params.pitchDeg * Math.PI) / 180;
        capCam.position.set(
          Math.sin(yawRad) * Math.cos(pitchRad) * dist,
          Math.sin(pitchRad) * dist,
          Math.cos(yawRad) * Math.cos(pitchRad) * dist
        );
        capCam.lookAt(0, 0, 0);

        offRenderer.setPixelRatio(1);
        offRenderer.setSize(params.width, params.height, false);
        renderPassWithBlend(
          offRenderer,
          offScene,
          capCam,
          visualsRef.current,
          floorShadowRef.current
        );

        const ctx = targetCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, params.width, params.height);
          ctx.drawImage(offRenderer.domElement, 0, 0, params.width, params.height);
        }

        // Restore live viewport size & group rotation
        if (group && prevRot) group.rotation.copy(prevRot);
        offRenderer.setPixelRatio(prevDpr);
        offRenderer.setSize(Math.max(1, prevW), Math.max(1, prevH), false);
        offRenderer.domElement.style.width = '100%';
        offRenderer.domElement.style.height = '100%';
        visualsRef.current.forEach((v) => {
          v.outline.group.visible = true;
        });
        needsRenderRef.current = true;
      },
    };

    // Animation loop
    let rafId = 0;
    let lastTime = performance.now();
    let lastLabelSync = 0;
    let frameCount = 0;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) return;

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      frameCount++;

      const {
        project: proj,
        selectedLayerId: selId,
        viewMode: mode,
        presentMode: isPresent,
        recording: isRec,
        slabCollapsed: collapsed,
        processing: proc,
      } = latestRef.current;

      if (!proj) {
        renderer.clear();
        return;
      }

      const hostW = Math.max(1, host.clientWidth);
      const hostH = Math.max(1, host.clientHeight);
      const cardAspect = proj.width / Math.max(1, proj.height);
      const cardH = 5.4;
      const cardW = cardH * cardAspect;
      const isPano = proj.projection === 'equirectangular';

      // Center optical frustum in the free viewport area between Slab and DepthRail
      const layout = computeStageViewportLayout(
        hostW,
        hostH,
        cardW,
        cardH,
        mode === 'panorama' ? panoLookRef.current.fov : proj.scene.fov,
        {
          presentMode: isPresent,
          slabCollapsed: collapsed,
        }
      );

      if (mode === 'panorama' || isPano) {
        camera.clearViewOffset();
      } else {
        camera.setViewOffset(
          hostW,
          hostH,
          layout.viewOffsetX,
          layout.viewOffsetY,
          hostW,
          hostH
        );
      }

      // Interruptible 700ms transition
      const tr = transitionRef.current;
      if (tr.active) {
        const rawT = reducedMotion ? 1 : Math.min(1, (now - tr.startTime) / tr.duration);
        const k = easeInOutCubic(rawT);
        camera.position.lerpVectors(tr.fromPos, tr.toPos, k);
        controls.target.lerpVectors(tr.fromTarget, tr.toTarget, k);
        tr.currOutline = THREE.MathUtils.lerp(tr.fromOutline, tr.toOutline, k);
        if (rawT >= 1) {
          tr.active = false;
        }
        needsRenderRef.current = true;
      }

      // Orbit controls enabled in Front, Exploded, and Orbit views
      controls.enabled = mode === 'front' || mode === 'exploded' || mode === 'orbit';
      controls.enableDamping = true;
      controls.dampingFactor = proj.scene.orbitDamping;
      controls.autoRotate = mode === 'orbit' && proj.scene.autoRotateOrbit;
      controls.autoRotateSpeed = proj.scene.autoRotateSpeed * 2.0;

      // Update FOV
      const desiredFov = mode === 'panorama' ? panoLookRef.current.fov : proj.scene.fov;
      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }

      // Parallax springs
      const pInput = parallaxInputRef.current;
      let targetPx = pInput.targetX;
      let targetPy = pInput.targetY;

      // Keyboard WASD / Arrows
      let kx = 0;
      let ky = 0;
      if (pInput.heldKeys.has('arrowleft') || pInput.heldKeys.has('a')) kx -= 1;
      if (pInput.heldKeys.has('arrowright') || pInput.heldKeys.has('d')) kx += 1;
      if (pInput.heldKeys.has('arrowup') || pInput.heldKeys.has('w')) ky -= 1;
      if (pInput.heldKeys.has('arrowdown') || pInput.heldKeys.has('s')) ky += 1;
      if (kx !== 0 || ky !== 0) {
        if (mode === 'panorama') {
          panoLookRef.current.yaw += kx * dt * 1.4;
          panoLookRef.current.pitch = Math.max(-1.2, Math.min(1.2, panoLookRef.current.pitch - ky * dt * 1.1));
        } else {
          targetPx = kx;
          targetPy = ky;
        }
      } else if (proj.scene.interactionMode === 'autoplay' || (proj.isSample && mode === 'front' && Math.abs(targetPx) < 0.01)) {
        // Gentle idle drift on first run / autoplay
        if (!reducedMotion && !isSoftwareGlRef.current) {
          targetPx = Math.sin(now * 0.00075) * 0.42;
          targetPy = Math.cos(now * 0.00055) * 0.25;
        }
      }

      // Critically damped spring (omega = 12)
      const omega = 12;
      const sp = springRef.current;
      const fx = -omega * omega * (sp.x - targetPx) - 2 * omega * sp.vx;
      const fy = -omega * omega * (sp.y - targetPy) - 2 * omega * sp.vy;
      sp.vx += fx * dt;
      sp.vy += fy * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;

      const spreadVal =
        proj.scene.interactionMode === 'scroll'
          ? Math.max(proj.scene.spread, pInput.scrollSep)
          : proj.scene.spread;

      const showOutlines =
        !isRec &&
        (proj.scene.outlineMode === 'always' ||
          (proj.scene.outlineMode === 'auto' && tr.currOutline > 0.02));

      // Apply subtle 2.5D parallax tilt via layerGroup without fighting OrbitControls
      if (mode === 'front' && !isPano) {
        const tilt = ((3.5 * Math.PI) / 180) * proj.scene.parallax;
        layerGroup.rotation.y = sp.x * tilt;
        layerGroup.rotation.x = sp.y * tilt * 0.65;
      } else {
        layerGroup.rotation.set(0, 0, 0);
      }

      if (tr.active) {
        camera.lookAt(controls.target);
      } else if (mode === 'panorama') {
        camera.position.set(sp.x * 0.8 * proj.scene.parallax, -sp.y * 0.5 * proj.scene.parallax, 0);
        const lookDist = 10;
        const lx = Math.sin(panoLookRef.current.yaw) * Math.cos(panoLookRef.current.pitch) * lookDist;
        const ly = Math.sin(panoLookRef.current.pitch) * lookDist;
        const lz = -Math.cos(panoLookRef.current.yaw) * Math.cos(panoLookRef.current.pitch) * lookDist;
        controls.target.set(lx, ly, lz);
        camera.lookAt(lx, ly, lz);
      } else {
        controls.update();
      }

      // Update each layer visual
      const focalDepth = proj.optics.focalDepth;
      const visuals = visualsRef.current;
      const springMag = Math.min(1, Math.hypot(sp.x, sp.y));
      visuals.forEach((v, idx) => {
        const l = v.layer;
        v.mesh.visible = l.visible;
        v.mesh.renderOrder = Math.round(l.depth * 100);
        v.material.uniforms.uBlendMode.value = blendModeToUniformInt(l.blend);

        if (isPano) {
          const rad = computePanoramaSphereRadius(l.depth, spreadVal);
          const scaleFactor = rad / 50;
          v.mesh.scale.set(-scaleFactor, scaleFactor, scaleFactor); // inside-out panorama
          v.mesh.position.set(0, 0, 0);
          v.outline.group.visible = showOutlines && l.visible && mode !== 'panorama';
        } else {
          let worldZ = computeWorldZ(l.depth, spreadVal);
          // Progressive peel during processing
          if (proc.active) {
            worldZ += (visuals.length - idx) * 0.08;
          }
          const comp =
            mode === 'front'
              ? computeProjectiveScaleCompensation(worldZ, layout.frontDistance)
              : 1.0;

          const minOverscan =
            mode === 'front' && proj.scene.autoOverscan && springMag > 0.02
              ? 1 + (computeAutoOverscan(l.depth, focalDepth, proj.scene.parallax) - 1) * springMag
              : 1.0;
          const totalScale = comp * l.scale * (l.role === 'text' || l.role === 'image' ? 1.0 : minOverscan);

          const pOffset =
            mode === 'front'
              ? (l.depth - focalDepth) * 0.14 * proj.scene.parallax
              : 0;

          v.mesh.position.set(
            l.offset.x * 2.5 - sp.x * pOffset,
            l.offset.y * 2.5 + sp.y * pOffset,
            worldZ
          );
          v.mesh.scale.setScalar(totalScale);

          // Shader uniforms
          const u = v.material.uniforms;
          u.uOpacity.value = l.opacity;
          u.uCornerRadius.value = mode === 'front' ? 0.032 : 0.024;
          u.uFrameBorderAlpha.value = mode === 'front' && !tr.active && idx === 0 ? 1.0 : 0.0;
          u.uExposure.value = l.grade.exposure;
          u.uWarmth.value = l.grade.warmth;
          u.uTint.value = l.grade.tint;
          u.uSaturation.value = l.grade.saturation;
          u.uContrast.value = l.grade.contrast;
          u.uRelief.value = proj.optics.reliefStrength;

          // DoF & Haze
          const distFromFocal = Math.abs(l.depth - focalDepth);
          u.uBlurRadius.value = proj.optics.dofEnabled
            ? distFromFocal * proj.optics.aperture * 14.0
            : 0;

          const hazeAmt =
            Math.pow(Math.max(0, 1 - l.depth), proj.optics.hazeFalloff) * proj.optics.hazeDensity;
          u.uHazeAmount.value = hazeAmt;
          (u.uHazeColor.value as THREE.Color).set(proj.optics.hazeColor);

          // Outlines
          const isSel = l.id === selId;
          v.outline.group.visible = showOutlines && l.visible;
          const baseOp = proj.scene.outlineMode === 'always' ? 0.85 : tr.currOutline * 0.85;
          v.outline.innerMat.opacity = isSel ? Math.min(1, baseOp * 1.25) : baseOp * 0.72;
          v.outline.glowMat.opacity = isSel ? baseOp * 0.55 : baseOp * 0.22;
        }
      });

      if (floorShadowRef.current) {
        const showShadow = proj.scene.floorShadow && !isPano && (mode === 'exploded' || mode === 'orbit');
        floorShadowRef.current.visible = showShadow;
        floorShadowRef.current.position.set(0, -cardH * 0.58, 0);
        floorShadowRef.current.scale.set(cardW * 0.16, 1, 0.9);
        (floorShadowRef.current.material as THREE.MeshBasicMaterial).opacity =
          0.65 * (mode === 'front' ? tr.currOutline : 1);
      }

      // On SwiftShader software WebGL, pace frame draws so Playwright / Chromium compositor stays responsive
      if (!isSoftwareGlRef.current || needsRenderRef.current || frameCount % 3 === 0) {
        renderPassWithBlend(renderer, scene, camera, visuals, floorShadowRef.current);
        needsRenderRef.current = false;
      }

      // Sync projected 2D labels & hotspots at ~30fps when visible
      if (now - lastLabelSync > 32) {
        lastLabelSync = now;
        const w = host.clientWidth;
        const h = host.clientHeight;
        layerGroup.updateMatrixWorld();

        if ((mode === 'exploded' || mode === 'orbit') && proj.scene.showLabels && !isRec && !isPresent && !isPano) {
          const visVisuals = visuals.filter((v) => v.layer.visible);
          const denom = Math.max(1, visVisuals.length - 1);
          const nextLabels = visVisuals.map((v, vIdx) => {
            const fracX = -0.44 + (vIdx / denom) * 0.24;
            const anchor = new THREE.Vector3(
              v.baseW * fracX * v.mesh.scale.x + v.mesh.position.x,
              v.baseH * 0.5 * v.mesh.scale.y + v.mesh.position.y + 0.16,
              v.mesh.position.z
            );
            layerGroup.localToWorld(anchor);
            anchor.project(camera);
            return {
              id: v.layer.id,
              name: v.layer.name,
              color: v.layer.tagColor,
              x: (anchor.x * 0.5 + 0.5) * w,
              y: (-anchor.y * 0.5 + 0.5) * h,
              selected: v.layer.id === selId,
              visible: anchor.z < 1 && anchor.x > -0.95 && anchor.x < 0.95 && anchor.y > -0.9 && anchor.y < 0.95,
            };
          });
          setProjectedLabels(nextLabels);
        } else {
          setProjectedLabels((prev) => (prev.length === 0 ? prev : []));
        }

        // Hotspots
        const allHotspots: Array<{
          id: string;
          title: string;
          description: string;
          url?: string;
          x: number;
          y: number;
          color: string;
        }> = [];
        visuals.forEach((v) => {
          if (!v.layer.visible || !v.layer.hotspots?.length) return;
          v.layer.hotspots.forEach((hs) => {
            const worldPt = new THREE.Vector3(
              (hs.x - 0.5) * v.baseW * v.mesh.scale.x + v.mesh.position.x,
              (0.5 - hs.y) * v.baseH * v.mesh.scale.y + v.mesh.position.y,
              v.mesh.position.z + 0.02
            );
            layerGroup.localToWorld(worldPt);
            worldPt.project(camera);
            if (worldPt.z < 1) {
              allHotspots.push({
                id: hs.id,
                title: hs.title,
                description: hs.description,
                url: hs.url,
                x: (worldPt.x * 0.5 + 0.5) * w,
                y: (-worldPt.y * 0.5 + 0.5) * h,
                color: v.layer.tagColor,
              });
            }
          });
        });
        setProjectedHotspots((prev) =>
          prev.length === 0 && allHotspots.length === 0 ? prev : allHotspots
        );
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      shadowGeom.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      backdropTexRef.current?.dispose();
      backdropTexRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      resizeFnRef.current = null;
      activeController = null;
    };
  }, [parallaxInputRef]);

  // Update DPR cleanly when previewQuality changes without destroying WebGL context
  useEffect(() => {
    resizeFnRef.current?.();
  }, [previewQuality]);

  // Rebuild meshes & textures when project layers or projection change
  const layerSignature = useMemo(() => {
    if (!project) return '';
    return `${project.id}:${project.projection}:${project.layers
      .map(
        (l) =>
          `${l.id}:${l.sourceRevision ?? 0}:${l.sourceDataUrl.slice(0, 42)}:${l.sourceDataUrl.slice(-24)}:${l.sourceDataUrl.length}`
      )
      .join('|')}`;
  }, [project]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!group || !scene || !renderer) return;

    // Dispose previous meshes/textures strictly (§8.5 resource hygiene)
    visualsRef.current.forEach((v) => {
      (v.mesh.parent ?? group).remove(v.mesh);
      v.mesh.geometry.dispose();
      v.material.dispose();
      v.texture.dispose();
      v.outline.group.traverse((obj) => {
        if (obj instanceof THREE.LineLoop) {
          obj.geometry.dispose();
        }
      });
      v.outline.innerMat.dispose();
      v.outline.glowMat.dispose();
    });
    visualsRef.current = [];

    if (!project) return;

    const aspect = project.width / Math.max(1, project.height);
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const isPano = project.projection === 'equirectangular';
    const baseH = 5.4;
    const baseW = baseH * aspect;

    // Load depth map if available
    if (depthTexRef.current) {
      depthTexRef.current.dispose();
      depthTexRef.current = null;
    }
    if (project.depthMapDataUrl) {
      const dImg = new Image();
      dImg.onload = () => {
        const dt = new THREE.Texture(dImg);
        dt.needsUpdate = true;
        depthTexRef.current = dt;
        visualsRef.current.forEach((v) => {
          v.material.uniforms.uDepthMap.value = dt;
          v.material.uniforms.uHasDepthMap.value = 1;
        });
        needsRenderRef.current = true;
      };
      dImg.src = project.depthMapDataUrl;
    }

    const backToFront = [...project.layers].sort((a, b) => a.depth - b.depth);
    const created: LayerVisual[] = backToFront.map((layer) => {
      const tex = new THREE.Texture();
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.premultiplyAlpha = false;
      tex.anisotropy = maxAniso;
      if (isPano) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        tex.image = img;
        tex.needsUpdate = true;
        mat.uniforms.uTexelSize.value.set(
          1 / Math.max(1, img.naturalWidth),
          1 / Math.max(1, img.naturalHeight)
        );
        needsRenderRef.current = true;
      };
      img.src = layer.sourceDataUrl;

      const geom = isPano
        ? new THREE.SphereGeometry(50, 48, 32)
        : new THREE.PlaneGeometry(baseW, baseH, project.depthMapDataUrl ? 48 : 1, project.depthMapDataUrl ? 48 : 1);

      const mat = createLayerShaderMaterial(
        tex,
        aspect,
        isPano ? THREE.BackSide : THREE.DoubleSide
      );

      if (depthTexRef.current) {
        mat.uniforms.uDepthMap.value = depthTexRef.current;
        mat.uniforms.uHasDepthMap.value = 1;
      }

      const mesh = new THREE.Mesh(geom, mat);
      mesh.userData.layerId = layer.id;

      const outline = createRoundedCardOutline(baseW, baseH, layer.tagColor);
      if (!isPano) {
        mesh.add(outline.group);
      }

      group.add(mesh);
      return { layer, mesh, material: mat, texture: tex, outline, baseW, baseH };
    });

    visualsRef.current = created;
    needsRenderRef.current = true;
  }, [layerSignature]);

  // Keep latest layer properties synced without rebuilding textures
  useEffect(() => {
    if (!project) return;
    const byId = new Map(project.layers.map((l) => [l.id, l]));
    visualsRef.current.forEach((v) => {
      const updated = byId.get(v.layer.id);
      if (updated) {
        if (updated.tagColor !== v.layer.tagColor) {
          v.outline.innerMat.color.set(updated.tagColor);
          v.outline.glowMat.color.set(updated.tagColor);
        }
        v.layer = updated;
      }
    });
    needsRenderRef.current = true;
  }, [project]);

  // Trigger 700ms interruptible camera transitions on viewMode / reset / frameAll
  useEffect(() => {
    const cam = cameraRef.current;
    const ctrls = controlsRef.current;
    const host = canvasHostRef.current;
    if (!cam || !ctrls || !host || !project) return;

    const cardH = 5.4;
    const cardW = cardH * (project.width / Math.max(1, project.height));
    const layout = computeStageViewportLayout(
      host.clientWidth || window.innerWidth,
      host.clientHeight || window.innerHeight,
      cardW,
      cardH,
      project.scene.fov,
      { presentMode, slabCollapsed }
    );

    const tr = transitionRef.current;
    tr.fromPos.copy(cam.position);
    tr.fromTarget.copy(ctrls.target);
    tr.fromOutline = tr.currOutline;
    tr.startTime = performance.now();
    tr.active = true;

    if (viewMode === 'front') {
      tr.toPos.set(0, 0, layout.frontDistance);
      tr.toTarget.set(0, 0, 0);
      tr.toOutline = 0;
    } else if (viewMode === 'exploded' || viewMode === 'orbit') {
      const isPano = project.projection === 'equirectangular';
      if (isPano) {
        tr.toPos.set(3.2, 1.5, 4.4);
        tr.toTarget.set(0, 0, 0);
      } else {
        const dist = layout.explodedDistance;
        const yaw = (-40 * Math.PI) / 180;
        const pitch = (13 * Math.PI) / 180;
        tr.toPos.set(
          Math.sin(yaw) * Math.cos(pitch) * dist,
          Math.sin(pitch) * dist,
          Math.cos(yaw) * Math.cos(pitch) * dist
        );
        tr.toTarget.set(0, 0, 0);
      }
      tr.toOutline = 1;
    } else if (viewMode === 'panorama') {
      tr.toPos.set(0, 0, 0.01);
      tr.toTarget.set(0, 0, -10);
      tr.toOutline = 0;
    }
    needsRenderRef.current = true;
  }, [viewMode, cameraResetNonce, frameAllNonce, project?.id, project?.projection, presentMode, slabCollapsed]);

  // Raycast click to select card
  const handlePointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    const cam = cameraRef.current;
    const host = canvasHostRef.current;
    if (!cam || !host || visualsRef.current.length === 0) return;

    const downX = e.clientX;
    const downY = e.clientY;
    const onUp = (upEvt: PointerEvent) => {
      window.removeEventListener('pointerup', onUp);
      if (Math.hypot(upEvt.clientX - downX, upEvt.clientY - downY) > 6) return;
      const rect = host.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((upEvt.clientX - rect.left) / rect.width) * 2 - 1,
        -((upEvt.clientY - rect.top) / rect.height) * 2 + 1
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, cam);
      const meshes = visualsRef.current.filter((v) => v.layer.visible).map((v) => v.mesh);
      const hits = ray.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.layerId as string | undefined;
        if (hitId) selectLayer(hitId);
      }
    };
    window.addEventListener('pointerup', onUp, { once: true });
  };

  // Drag panorama camera directly when in 360° view
  const handlePanoDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'panorama') return;
    let lastX = e.clientX;
    let lastY = e.clientY;
    const onMove = (m: PointerEvent) => {
      const dx = m.clientX - lastX;
      const dy = m.clientY - lastY;
      lastX = m.clientX;
      lastY = m.clientY;
      panoLookRef.current.yaw -= dx * 0.0045;
      panoLookRef.current.pitch = Math.max(-1.25, Math.min(1.25, panoLookRef.current.pitch + dy * 0.0045));
      needsRenderRef.current = true;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handlePanoWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (viewMode !== 'panorama') return;
    panoLookRef.current.fov = Math.max(30, Math.min(100, panoLookRef.current.fov + e.deltaY * 0.04));
    needsRenderRef.current = true;
  };

  const stageBgStyle = useMemo(() => {
    if (!project) return undefined;
    const bg = project.scene.stageBg;
    if (bg === 'black') return { background: '#070709' };
    if (bg === 'white') return { background: '#FAFAFC' };
    return undefined;
  }, [project]);

  const deviceMaxW =
    deviceFrame === 'phone' ? '400px' : deviceFrame === 'tablet' ? '760px' : '100%';

  return (
    <div
      ref={containerRef}
      style={stageBgStyle}
      className={`relative h-full w-full overflow-hidden ${
        project?.scene.stageBg === 'checker' ? 'checkerboard-bg' : ''
      }`}
      onPointerDown={(e) => {
        handlePointerDownStage(e);
        handlePanoDrag(e);
      }}
      onDoubleClick={() => useStudioStore.getState().triggerCameraReset()}
      onWheel={handlePanoWheel}
    >
      {/* Device frame wrapper */}
      <div
        className="relative mx-auto h-full w-full transition-all duration-300"
        style={{ maxWidth: deviceMaxW }}
      >
        <div
          ref={canvasHostRef}
          className="h-full w-full overflow-hidden cursor-grab active:cursor-grabbing"
        />

        {/* Projected 3D->2D Glass Card Labels */}
        {projectedLabels.map(
          (lbl) =>
            lbl.visible && (
              <button
                key={lbl.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  selectLayer(lbl.id);
                }}
                style={{
                  transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-12%, -100%)`,
                  background: lbl.selected ? lbl.color : 'rgba(22, 24, 32, 0.72)',
                  color: lbl.selected ? '#0C0D12' : 'rgba(255,255,255,0.92)',
                  borderColor: lbl.selected ? lbl.color : 'rgba(255,255,255,0.18)',
                  boxShadow: lbl.selected
                    ? `0 6px 22px -4px ${lbl.color}99`
                    : '0 8px 24px -8px rgba(0,0,0,0.6)',
                }}
                className="pointer-events-auto absolute top-0 left-0 z-10 flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap backdrop-blur-md transition-colors"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: lbl.selected ? '#0C0D12' : lbl.color,
                  }}
                />
                <span>{lbl.name}</span>
              </button>
            )
        )}

        {/* Projected Interactive Hotspots */}
        {projectedHotspots.map((hs) => (
          <button
            key={hs.id}
            type="button"
            title={hs.title}
            onClick={(e) => {
              e.stopPropagation();
              onSelectHotspot?.(hs.title, hs.description, hs.url);
            }}
            style={{
              transform: `translate3d(${hs.x}px, ${hs.y}px, 0) translate(-50%, -50%)`,
              borderColor: hs.color,
            }}
            className="glass pointer-events-auto absolute top-0 left-0 z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-lg transition-transform hover:scale-110"
          >
            <span className="h-2 w-2 rounded-full" style={{ background: hs.color }} />
          </button>
        ))}

        {/* Depth / Normal Map Overlay (M) */}
        {(depthOverlay || normalOverlay) && project && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            {depthOverlay && project.depthMapDataUrl && (
              <img
                src={project.depthMapDataUrl}
                alt="Depth map overlay"
                style={{ opacity: overlayOpacity }}
                className="max-h-[68vh] max-w-[66vw] rounded-[22px] object-contain shadow-2xl"
              />
            )}
            {normalOverlay && project.normalMapDataUrl && (
              <img
                src={project.normalMapDataUrl}
                alt="Normal map overlay"
                style={{ opacity: overlayOpacity }}
                className="max-h-[68vh] max-w-[66vw] rounded-[22px] object-contain shadow-2xl"
              />
            )}
          </div>
        )}

        {/* Compare Hold C or Compare Split Wiper */}
        {(compareHold || compareSplitOpen) && project && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="relative flex max-h-[70vh] max-w-[64vw] items-center justify-center overflow-hidden rounded-[22px] border border-white/25 shadow-2xl">
              <img
                src={project.originalDataUrl}
                alt="Original comparison"
                style={
                  compareSplitOpen
                    ? {
                        clipPath: `inset(0 ${(1 - compareSplitRatio) * 100}% 0 0)`,
                      }
                    : undefined
                }
                className="max-h-[70vh] max-w-[64vw] object-contain"
              />
              {compareHold && (
                <span className="glass-inner font-mono-num absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px]">
                  Original
                </span>
              )}
              {compareSplitOpen && (
                <>
                  <div
                    role="slider"
                    aria-label="Compare split wiper"
                    aria-valuemin={5}
                    aria-valuemax={95}
                    aria-valuenow={Math.round(compareSplitRatio * 100)}
                    tabIndex={0}
                    style={{ left: `${compareSplitRatio * 100}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const parent = e.currentTarget.parentElement;
                      if (!parent) return;
                      const onMove = (m: PointerEvent) => {
                        const rect = parent.getBoundingClientRect();
                        setCompareSplitRatio((m.clientX - rect.left) / rect.width);
                      };
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                    className="pointer-events-auto absolute top-0 bottom-0 w-1 -translate-x-1/2 cursor-ew-resize bg-white/80 shadow-[0_0_16px_rgba(255,255,255,0.8)]"
                  >
                    <div className="glass absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[11px]">
                      ↔
                    </div>
                  </div>
                  <span className="glass-inner absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px]">
                    Original
                  </span>
                  <span className="glass-inner absolute top-3 right-3 rounded-full px-2.5 py-1 text-[11px]">
                    Layers
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Viewport Guides Overlay (G) */}
        {guideMode !== 'off' && (
          <svg
            className="pointer-events-none absolute inset-0 z-10 h-full w-full opacity-45"
            aria-hidden="true"
          >
            {guideMode === 'thirds' && (
              <>
                <line x1="33.33%" y1="0" x2="33.33%" y2="100%" stroke="white" strokeWidth="1" strokeDasharray="4 4" />
                <line x1="66.66%" y1="0" x2="66.66%" y2="100%" stroke="white" strokeWidth="1" strokeDasharray="4 4" />
                <line x1="0" y1="33.33%" x2="100%" y2="33.33%" stroke="white" strokeWidth="1" strokeDasharray="4 4" />
                <line x1="0" y1="66.66%" x2="100%" y2="66.66%" stroke="white" strokeWidth="1" strokeDasharray="4 4" />
              </>
            )}
            {guideMode === 'safe' && (
              <>
                <rect x="10%" y="10%" width="80%" height="80%" fill="none" stroke="var(--accent)" strokeWidth="1.2" strokeDasharray="6 4" rx="12" />
                <rect x="34%" y="14%" width="32%" height="72%" fill="none" stroke="#FFD27A" strokeWidth="1.2" strokeDasharray="4 4" rx="10" />
              </>
            )}
            {guideMode === 'grid' && (
              <defs>
                <pattern id="frost-stage-grid" width="48" height="48" patternUnits="userSpaceOnUse">
                  <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                </pattern>
              </defs>
            )}
            {guideMode === 'grid' && <rect width="100%" height="100%" fill="url(#frost-stage-grid)" />}
          </svg>
        )}

        {/* Processing Soft Light Sweep */}
        {processing.active && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div
              className="h-[64vh] w-[52vw] rounded-[22px] border border-[var(--accent)]/40 shadow-[0_0_60px_var(--accent-soft)]"
              style={{
                background:
                  'linear-gradient(110deg, transparent 35%, rgba(175,192,255,0.22) 50%, transparent 65%)',
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
