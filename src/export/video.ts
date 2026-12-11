import JSZip from 'jszip';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { MotionSettings, Project, VideoFormatId } from '../types/frost';
import { slugifyName } from '../utils/frostMath';
import { getStageController } from '../three/Stage';
import { triggerBlobDownload } from './zip';

export function resolveVideoDimensions(
  format: VideoFormatId,
  customW = 1920,
  customH = 1080
): { width: number; height: number; label: string } {
  switch (format) {
    case '16:9-4k':
      return { width: 3840, height: 2160, label: '4K UHD' };
    case '9:16-hd':
      return { width: 1080, height: 1920, label: '9:16 HD' };
    case '9:16-4k':
      return { width: 2160, height: 3840, label: '9:16 4K' };
    case '1:1':
      return { width: 1080, height: 1080, label: '1:1 Square' };
    case '4:5':
      return { width: 1080, height: 1350, label: '4:5 Social' };
    case 'custom':
      return {
        width: Math.max(320, Math.min(3840, customW - (customW % 2))),
        height: Math.max(320, Math.min(3840, customH - (customH % 2))),
        label: `${customW}×${customH}`,
      };
    default:
      return { width: 1920, height: 1080, label: '1080p HD' };
  }
}

export function evaluateMotionCurve(
  motion: MotionSettings,
  baseSpread: number,
  baseParallax: number,
  baseFocal: number,
  t: number
): {
  spread: number;
  parallax: number;
  focalDepth: number;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
} {
  const rad = t * Math.PI * 2;
  switch (motion.preset) {
    case 'pendulum':
      return {
        spread: Math.max(0.25, baseSpread),
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: Math.sin(rad) * 14,
        pitchDeg: Math.cos(rad) * 4,
        zoom: 1.0,
      };
    case 'slow-orbit':
      return {
        spread: Math.max(0.45, baseSpread),
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: Math.sin(rad) * 28,
        pitchDeg: 10 + Math.sin(rad * 2) * 3,
        zoom: 1.06,
      };
    case 'dolly-push':
      return {
        spread: Math.max(0.3, baseSpread),
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: Math.sin(rad) * 5,
        pitchDeg: Math.cos(rad) * 2,
        zoom: 1.0 + 0.16 * (0.5 - 0.5 * Math.cos(rad)),
      };
    case 'rack-focus':
      return {
        spread: Math.max(0.35, baseSpread),
        parallax: baseParallax,
        focalDepth: 0.1 + 0.85 * (0.5 - 0.5 * Math.cos(rad)),
        yawDeg: Math.sin(rad) * 8,
        pitchDeg: 2,
        zoom: 1.02,
      };
    case 'vertigo': {
      const wave = 0.5 - 0.5 * Math.cos(rad);
      return {
        spread: 0.2 + wave * 0.55,
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: Math.sin(rad) * 4,
        pitchDeg: 0,
        zoom: 0.92 + wave * 0.25,
      };
    }
    case 'unstack': {
      const wave = 0.5 - 0.5 * Math.cos(rad);
      return {
        spread: wave * 0.85,
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: wave * -24,
        pitchDeg: wave * 10,
        zoom: 1.04,
      };
    }
    case 'scroll-story':
      return {
        spread: 0.15 + (0.5 - 0.5 * Math.cos(rad)) * 0.5,
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: 0,
        pitchDeg: Math.sin(rad) * 6,
        zoom: 1.03,
      };
    case 'ken-burns':
      return {
        spread: Math.max(0.2, baseSpread),
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: Math.sin(rad) * 6,
        pitchDeg: Math.sin(rad) * 3,
        zoom: 1.05 + 0.08 * Math.sin(rad),
      };
    default:
      return {
        spread: baseSpread,
        parallax: baseParallax,
        focalDepth: baseFocal,
        yawDeg: 0,
        pitchDeg: 0,
        zoom: 1,
      };
  }
}

export async function exportPosterFrame(project: Project): Promise<void> {
  const ctrl = getStageController();
  const canvas = document.createElement('canvas');
  canvas.width = project.width;
  canvas.height = project.height;

  if (ctrl) {
    ctrl.renderOfflineFrame(
      {
        width: project.width,
        height: project.height,
        spread: project.scene.spread,
        parallax: project.scene.parallax,
        focalDepth: project.optics.focalDepth,
        yawDeg: 0,
        pitchDeg: 0,
        zoom: 1,
      },
      canvas
    );
  }
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  triggerBlobDownload(blob, `${slugifyName(project.name)}_poster.png`);
}

export async function exportGifLoop(
  project: Project,
  onProgress?: (p: number) => void
): Promise<void> {
  const ctrl = getStageController();
  if (!ctrl) throw new Error('3D stage is not ready');

  const w = 480;
  const h = Math.max(240, Math.round((480 * project.height) / Math.max(1, project.width)));
  const fps = 15;
  const totalFrames = project.motion.durationSec * fps;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const gif = GIFEncoder();

  for (let i = 0; i < totalFrames; i++) {
    const t = i / totalFrames;
    const pose = evaluateMotionCurve(
      project.motion,
      project.scene.spread,
      project.scene.parallax,
      project.optics.focalDepth,
      t
    );
    ctx.fillStyle = '#0B0C10';
    ctx.fillRect(0, 0, w, h);
    ctrl.renderOfflineFrame({ width: w, height: h, ...pose }, canvas);
    const { data } = ctx.getImageData(0, 0, w, h);
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    gif.writeFrame(index, w, h, { palette, delay: Math.round(1000 / fps) });
    onProgress?.((i + 1) / totalFrames);
    await new Promise((r) => setTimeout(r, 0));
  }

  gif.finish();
  const blob = new Blob([new Uint8Array(gif.bytes())], { type: 'image/gif' });
  triggerBlobDownload(blob, `${slugifyName(project.name)}_loop.gif`);
}

export async function exportPngSequenceZip(
  project: Project,
  onProgress?: (p: number) => void
): Promise<void> {
  const ctrl = getStageController();
  if (!ctrl) throw new Error('3D stage is not ready');

  const { width, height } = resolveVideoDimensions(
    project.motion.format,
    project.motion.customWidth,
    project.motion.customHeight
  );
  const fps = Math.min(30, project.motion.fps);
  const totalFrames = Math.min(180, project.motion.durationSec * fps);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const zip = new JSZip();

  for (let i = 0; i < totalFrames; i++) {
    const t = i / totalFrames;
    const pose = evaluateMotionCurve(
      project.motion,
      project.scene.spread,
      project.scene.parallax,
      project.optics.focalDepth,
      t
    );
    ctx.fillStyle = '#0B0C10';
    ctx.fillRect(0, 0, width, height);
    ctrl.renderOfflineFrame({ width, height, ...pose }, canvas);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    zip.file(`frame_${String(i + 1).padStart(4, '0')}.png`, await blob.arrayBuffer());
    onProgress?.((i + 1) / totalFrames);
    await new Promise((r) => setTimeout(r, 0));
  }

  const out = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(out, `${slugifyName(project.name)}_sequence.zip`);
}

export async function exportMotionVideo(
  project: Project,
  onProgress?: (p: number, label: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const ctrl = getStageController();
  if (!ctrl) throw new Error('3D stage is not ready');
  if (signal?.aborted) throw new DOMException('Recording stopped', 'AbortError');

  const { width, height, label } = resolveVideoDimensions(
    project.motion.format,
    project.motion.customWidth,
    project.motion.customHeight
  );
  const fps = project.motion.fps;
  const totalFrames = project.motion.durationSec * fps;
  const is4k = Math.max(width, height) >= 3840;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Try WebCodecs VideoEncoder + mp4-muxer first
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    const codecCandidates: Array<{ codec: string; muxerCodec: 'avc' | 'hevc' | 'av1' }> = is4k
      ? [
          { codec: 'hvc1.1.6.L150.B0', muxerCodec: 'hevc' },
          { codec: 'av01.0.12M.08', muxerCodec: 'av1' },
          { codec: 'avc1.640033', muxerCodec: 'avc' },
        ]
      : [{ codec: 'avc1.640028', muxerCodec: 'avc' }];

    let chosen: { codec: string; muxerCodec: 'avc' | 'hevc' | 'av1' } | null = null;
    for (const c of codecCandidates) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: c.codec,
          width,
          height,
          bitrate: is4k ? 24_000_000 : 10_000_000,
          framerate: fps,
        });
        if (support.supported) {
          chosen = c;
          break;
        }
      } catch {
        // try next codec
      }
    }

    if (chosen) {
      if (signal?.aborted) throw new DOMException('Recording stopped', 'AbortError');
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: chosen.muxerCodec,
          width,
          height,
        },
        fastStart: 'in-memory',
      });

      const encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (err) => console.error('VideoEncoder error:', err),
      });

      encoder.configure({
        codec: chosen.codec,
        width,
        height,
        bitrate: is4k ? 24_000_000 : 10_000_000,
        framerate: fps,
      });

      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          try {
            encoder.close();
          } catch {
            // ignore close errors
          }
          throw new DOMException('Recording stopped', 'AbortError');
        }
        const t = i / totalFrames;
        const pose = evaluateMotionCurve(
          project.motion,
          project.scene.spread,
          project.scene.parallax,
          project.optics.focalDepth,
          t
        );
        ctx.fillStyle = '#0B0C10';
        ctx.fillRect(0, 0, width, height);
        ctrl.renderOfflineFrame({ width, height, ...pose }, canvas);

        const timestampUs = Math.round((i * 1_000_000) / fps);
        const frame = new VideoFrame(canvas, { timestamp: timestampUs });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        frame.close();

        onProgress?.((i + 1) / totalFrames, `${label} · MP4`);
        await new Promise((r) => setTimeout(r, 0));
      }

      if (signal?.aborted) {
        try {
          encoder.close();
        } catch {
          // ignore
        }
        throw new DOMException('Recording stopped', 'AbortError');
      }

      await encoder.flush();
      muxer.finalize();
      encoder.close();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      triggerBlobDownload(blob, `${slugifyName(project.name)}_${label.replace(/\s+/g, '-').toLowerCase()}.mp4`);
      return;
    }
  }

  // Fallback: canvas.captureStream + MediaRecorder
  const mimeCandidates = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'];
  const mimeType =
    mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ??
    'video/webm';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: is4k ? 18_000_000 : 8_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start();
  const intervalMs = 1000 / fps;
  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
      stream.getTracks().forEach((tr) => tr.stop());
      await donePromise;
      throw new DOMException('Recording stopped', 'AbortError');
    }
    const t = i / totalFrames;
    const pose = evaluateMotionCurve(
      project.motion,
      project.scene.spread,
      project.scene.parallax,
      project.optics.focalDepth,
      t
    );
    ctx.fillStyle = '#0B0C10';
    ctx.fillRect(0, 0, width, height);
    ctrl.renderOfflineFrame({ width, height, ...pose }, canvas);
    onProgress?.((i + 1) / totalFrames, `${label} · ${mimeType.includes('mp4') ? 'MP4' : 'WebM'}`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  recorder.stop();
  const blob = await donePromise;
  stream.getTracks().forEach((tr) => tr.stop());
  if (signal?.aborted) throw new DOMException('Recording stopped', 'AbortError');
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  triggerBlobDownload(blob, `${slugifyName(project.name)}_motion.${ext}`);
}
