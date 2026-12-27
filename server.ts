import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import JSZip from 'jszip';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  Background,
  ImageTask,
  ImageReferenceType,
} from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

const IMAGE_MODEL_CANDIDATES = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
];

const VISION_MODEL_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-3.5-flash-lite',
];

const ASPECT_RATIOS = [
  { label: '1:1', ratio: 1 / 1 },
  { label: '4:5', ratio: 4 / 5 },
  { label: '5:4', ratio: 5 / 4 },
  { label: '3:4', ratio: 3 / 4 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '2:3', ratio: 2 / 3 },
  { label: '3:2', ratio: 3 / 2 },
  { label: '9:16', ratio: 9 / 16 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '21:9', ratio: 21 / 9 },
];

function findClosestAspectRatio(width: number, height: number): string {
  if (!width || !height || width <= 0 || height <= 0) return '1:1';
  const target = width / height;
  let best = '1:1';
  let bestDiff = Infinity;
  for (const item of ASPECT_RATIOS) {
    const diff = Math.abs(Math.log(target / item.ratio));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = item.label;
    }
  }
  return best;
}

function stripDataUrlPrefix(input: string): { base64: string; mimeType: string } {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(input);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: 'image/png', base64: input };
}

/** The key from the environment, ignoring the placeholder in .env.example. */
function getServerKey(): string {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  return key === 'MY_GEMINI_API_KEY' ? '' : key;
}

/** A key entered in the app wins over the server's own key. It is never stored or logged. */
function resolveApiKey(req: express.Request): string {
  return (req.get('x-gemini-api-key') ?? '').trim() || getServerKey();
}

function getClients(req: express.Request) {
  const apiKey = resolveApiKey(req);
  if (!apiKey) {
    throw Object.assign(
      new Error('API key not configured. Add a billing-enabled Gemini API key in Settings.'),
      { status: 400 }
    );
  }
  const textAi = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  const imageBetaAi = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  return { textAi, imageBetaAi };
}

function isAuthOrKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const status = anyErr.status ?? anyErr.statusCode;
  const msg = String(anyErr.message ?? '');
  return status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg);
}

async function withModelFallback<T>(
  candidates: string[],
  override: string | undefined,
  fn: (model: string) => Promise<T>
): Promise<{ result: T; modelUsed: string }> {
  const ordered =
    override && override !== 'auto'
      ? [override, ...candidates.filter((c) => c !== override)]
      : candidates;

  let lastErr: unknown;
  for (const model of ordered) {
    try {
      const result = await fn(model);
      return { result, modelUsed: model };
    } catch (err) {
      lastErr = err;
      if (isAuthOrKeyError(err)) {
        throw err;
      }
      // Retry on any non-auth error (model not found, empty image parts, transient failure)
      continue;
    }
  }
  throw lastErr ?? new Error('No compatible Gemini model succeeded.');
}

function buildImageRequestConfig(
  model: string,
  opts: {
    aspectRatio?: string;
    thinkingLevel?: ThinkingLevel;
    background?: Background;
    task?: ImageTask;
    imageSize?: string;
  }
) {
  // Options a model does not support make the request fail, so each one is only
  // sent to the models documented to accept it.
  const isNanoBanana3 = model === 'gemini-nano-banana-3';
  const imageConfig: Record<string, unknown> = {};
  if (opts.aspectRatio) imageConfig.aspectRatio = opts.aspectRatio;
  // Nano Banana 2 Lite only renders at 1K.
  if (opts.imageSize && model !== 'gemini-3.1-flash-lite-image') imageConfig.imageSize = opts.imageSize;
  if (isNanoBanana3 && opts.background !== undefined) imageConfig.background = opts.background;
  if (isNanoBanana3 && opts.task !== undefined) imageConfig.task = opts.task;

  const config: Record<string, unknown> = { imageConfig };
  const supportsThinkingLevel = isNanoBanana3 || model === 'gemini-nano-banana-2.1';
  if (
    supportsThinkingLevel &&
    opts.thinkingLevel !== undefined &&
    opts.task !== ImageTask.UPSCALE
  ) {
    config.thinkingConfig = { thinkingLevel: opts.thinkingLevel };
  }
  return config;
}

type GenImageResp = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ thought?: boolean; inlineData?: { data?: string; mimeType?: string } }>;
    };
  }>;
};

function extractFirstImageDataUrl(resp: GenImageResp): string | null {
  for (const part of resp.candidates?.[0]?.content?.parts ?? []) {
    if (part.thought) continue;
    if (part.inlineData?.data) {
      return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
    }
  }
  return null;
}

function extractAllImageDataUrls(resp: GenImageResp): string[] {
  const out: string[] = [];
  for (const part of resp.candidates?.[0]?.content?.parts ?? []) {
    if (part.thought) continue;
    if (part.inlineData?.data) {
      out.push(`data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`);
    }
  }
  return out;
}

interface RawAnalyzedLayer {
  id?: string;
  name?: string;
  role?: string;
  depth?: number;
  segmentLabel?: string;
  box_2d?: number[];
}

function normalizeAnalyzedLayers(rawLayers: RawAnalyzedLayer[]): RawAnalyzedLayer[] {
  const cleaned = rawLayers.map((l, idx) => ({
    id: l.id || `L${idx + 1}`,
    name: l.name || (idx === rawLayers.length - 1 ? 'Background' : `Layer ${idx + 1}`),
    role: l.role || (idx === 0 ? 'foreground' : idx === rawLayers.length - 1 ? 'background' : 'midground'),
    depth: typeof l.depth === 'number' && Number.isFinite(l.depth) ? Math.max(0, Math.min(1, l.depth)) : 0.5,
    segmentLabel: l.segmentLabel || l.name || `layer ${idx + 1}`,
    ...(Array.isArray(l.box_2d) ? { box_2d: l.box_2d } : {}),
  }));

  // Ensure background layer sits at end with depth 0.0
  const bgIdx = cleaned.findIndex(
    (l) => l.role === 'background' || /^background$/i.test(l.name)
  );
  if (bgIdx >= 0 && bgIdx !== cleaned.length - 1) {
    const [bg] = cleaned.splice(bgIdx, 1);
    cleaned.push(bg);
  }
  const last = cleaned[cleaned.length - 1];
  last.role = 'background';
  last.depth = 0.0;

  const fg = cleaned.slice(0, -1);
  if (fg.length > 1) {
    // Fix inverted depths if nearest foreground was assigned smaller depth than farthest foreground
    if (fg[0].depth < fg[fg.length - 1].depth) {
      fg.forEach((item) => {
        item.depth = Number((1 - item.depth).toFixed(2));
      });
    }
    fg.sort((a, b) => b.depth - a.depth);
    // Guarantee distinct descending depths from 1.0 down toward 0.2
    const spreadSpan = Math.max(0.15, fg[0].depth - fg[fg.length - 1].depth);
    if (spreadSpan < 0.25) {
      fg.forEach((item, i) => {
        item.depth = fg.length === 1 ? 0.85 : Number((1.0 - (i / (fg.length - 1)) * 0.72).toFixed(2));
      });
    } else {
      fg[0].depth = Math.max(fg[0].depth, 0.92);
    }
  } else if (fg.length === 1) {
    fg[0].depth = 1.0;
  }

  return [...fg, last];
}

function formatApiError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as { status?: number; statusCode?: number; message?: string };
    const message = anyErr.message || 'Unexpected Gemini API error';
    const status =
      anyErr.status ||
      anyErr.statusCode ||
      (/API_KEY_INVALID|INVALID_ARGUMENT.*key/i.test(message)
        ? 400
        : /PERMISSION_DENIED|403/i.test(message)
          ? 403
          : /RESOURCE_EXHAUSTED|429/i.test(message)
            ? 429
            : /SAFETY|DECLINED|BLOCKED/i.test(message)
              ? 422
              : /INVALID_ARGUMENT|400/i.test(message)
                ? 400
                : 500);
    return { status, message };
  }
  return { status: 500, message: 'Unexpected server error' };
}

let cachedAvailableImageModels: string[] | null = null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64mb' }));

  app.get('/api/health', async (req, res) => {
    const hasServerKey = Boolean(getServerKey());
    const apiKey = resolveApiKey(req);
    const usesServerKey = apiKey === getServerKey();
    const cached = usesServerKey ? cachedAvailableImageModels : null;
    let available = cached ?? [...IMAGE_MODEL_CANDIDATES];
    let keyValid: boolean | null = cached ? true : null;
    let keyError: string | undefined;
    if (apiKey && !cached) {
      try {
        const { imageBetaAi } = getClients(req);
        const pager = await imageBetaAi.models.list();
        const foundNames = new Set<string>();
        for await (const m of pager) {
          if (m.name) {
            foundNames.add(m.name.replace(/^models\//, ''));
          }
        }
        const matched = IMAGE_MODEL_CANDIDATES.filter((c) => foundNames.has(c));
        if (matched.length > 0) {
          available = matched;
        }
        if (usesServerKey) cachedAvailableImageModels = available;
        keyValid = true;
      } catch (err) {
        // Keep candidate defaults if list fails
        keyValid = false;
        const { status } = formatApiError(err);
        keyError =
          status >= 400 && status < 500 && status !== 429
            ? 'Google did not accept this key. Check that it is complete and allowed to use the Gemini API.'
            : 'Could not reach Google to check this key. Try again in a moment.';
      }
    }
    res.json({
      ok: true,
      hasServerKey,
      keyValid,
      keyError,
      availableModels: available,
      activeModel: available[0] ?? 'gemini-nano-banana-3',
    });
  });

  // Step A: Scene analysis JSON
  app.post('/api/ai/analyze', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        layerCount = 'auto',
        isEquirectangular = false,
        focusHint = '',
      } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const { textAi } = getClients(req);

      const countInstruction =
        layerCount === 'auto' ? '4 to 6' : String(Math.max(3, Math.min(6, Number(layerCount) || 5)));

      const prompt = `You are a VFX compositing supervisor preparing a 2.5D parallax shot. Split this image into ${countInstruction} depth layers. Order them front-to-back. The last layer is always 'Background' (sky and the farthest scenery) with role 'background' and depth 0.0. Group objects that sit at the same distance or touch each other. Every pixel must belong to exactly one layer. Give box_2d as [ymin, xmin, ymax, xmax] normalized to 0-1000 around each layer's visible pixels. Give depth 1.0 to the nearest foreground layer and 0.0 to the background, spaced by true perceived distance.${focusHint ? ` Isolate "${String(focusHint).trim()}" as its own layer with very precise boundaries.` : ''}${isEquirectangular ? ' This is a 360° equirectangular panorama; the left and right edges are continuous.' : ''} Return only JSON matching the schema.`;

      const { result: parsedPlan, modelUsed } = await withModelFallback(
        VISION_MODEL_CANDIDATES,
        undefined,
        async (model) => {
          const planResponse = await textAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                { text: prompt },
              ],
            },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['sceneTitle', 'projection', 'altText', 'palette', 'focalLayerId', 'layers'],
                properties: {
                  sceneTitle: { type: Type.STRING },
                  projection: { type: Type.STRING },
                  altText: { type: Type.STRING },
                  palette: { type: Type.ARRAY, items: { type: Type.STRING } },
                  focalLayerId: { type: Type.STRING },
                  layers: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['id', 'name', 'role', 'depth', 'segmentLabel'],
                      properties: {
                        id: { type: Type.STRING },
                        name: { type: Type.STRING },
                        role: { type: Type.STRING },
                        depth: { type: Type.NUMBER },
                        segmentLabel: { type: Type.STRING },
                        box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      },
                    },
                  },
                },
              },
            },
          });

          const parsed = JSON.parse((planResponse.text ?? '{}').trim()) as Record<string, unknown>;
          if (!Array.isArray(parsed.layers) || parsed.layers.length < 2) {
            throw new Error(`Vision model ${model} returned fewer than 2 layers`);
          }
          parsed.layers = normalizeAnalyzedLayers(parsed.layers as RawAnalyzedLayer[]);
          return parsed;
        }
      );

      res.json({ ...parsedPlan, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Fast Native Single-Call Multi-Layer Decomposition (gemini-nano-banana-3)
  app.post('/api/ai/decompose', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        width = 1280,
        height = 800,
        layerCount = 'auto',
        isEquirectangular = false,
        focusHint = '',
        foregroundLabels = [],
        imageSize = '1K',
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }

      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const countInstruction =
        layerCount === 'auto' ? '4 to 6' : String(Math.max(3, Math.min(6, Number(layerCount) || 5)));

      // Name the layers found by the analysis so both steps describe the same split.
      const labels = Array.isArray(foregroundLabels) ? foregroundLabels.map(String) : [];
      const labelInstruction =
        labels.length > 0
          ? ` The foreground layers, from farthest to nearest, are: ${labels.map((l, i) => `${i + 1}) ${l}`).join('; ')}.`
          : '';

      const prompt = `Perform pixel-aligned layer decomposition on this image into ${labels.length > 0 ? labels.length + 1 : countInstruction} full-canvas layers at exact original framing. Return the layers as separate image outputs in exact back-to-front order: first output the clean inpainted background plate with all foreground subjects removed, followed by each isolated foreground layer on a transparent alpha background ordered from farthest midground to nearest foreground.${labelInstruction}${focusHint ? ` Prioritize keeping "${String(focusHint).trim()}" cleanly separated.` : ''}${isEquirectangular ? ' Keep 360° equirectangular left/right edges seamless.' : ''}`;

      const { result: layerDataUrls, modelUsed } = await withModelFallback(
        ['gemini-nano-banana-3'],
        undefined,
        async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                { text: prompt },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
              imageConfig: {
                aspectRatio,
                imageSize: imageSize === '2K' ? '2K' : '1K',
              },
            },
          });

          const urls = extractAllImageDataUrls(resp);
          if (urls.length < 2) {
            throw new Error(`Native decomposition returned ${urls.length} image(s)`);
          }
          return urls;
        }
      );

      res.json({ layerDataUrls, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Step B: Single-layer grayscale matte via image model
  app.post('/api/ai/matte', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        segmentLabel,
        width = 1280,
        height = 800,
        modelOverride,
      } = req.body ?? {};

      if (!imageBase64 || !segmentLabel) {
        res.status(400).json({ error: 'imageBase64 and segmentLabel are required.' });
        return;
      }

      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const { result: maskDataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const matteResp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                {
                  text: `Return a black-and-white matte of this exact image at the same framing. Pure white = pixels that belong to: ${segmentLabel}. Pure black = everything else. Anti-alias the edges only. No text, no borders, no other changes.`,
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MINIMAL,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(matteResp);
          if (!url) {
            throw new Error(`Model ${model} returned no matte for "${segmentLabel}".`);
          }
          return url;
        }
      );

      res.json({ maskDataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Step C: Clean plate reconstruction (removing foreground layers)
  app.post('/api/ai/clean-plate', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        removeLabels,
        width = 1280,
        height = 800,
        modelOverride,
      } = req.body ?? {};

      if (!imageBase64 || !removeLabels) {
        res.status(400).json({ error: 'imageBase64 and removeLabels are required.' });
        return;
      }

      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const { result: plateDataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const plateResp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                {
                  text: `Edit this image: completely remove ${removeLabels} and realistically reconstruct what was behind them. Continue the surfaces, perspective, lighting, shadows, film grain and colour grade naturally. Do not add new objects, people or text. Keep every other pixel unchanged. Same framing and resolution.`,
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(plateResp);
          if (!url) {
            throw new Error(`Model ${model} did not return a reconstructed clean plate.`);
          }
          return url;
        }
      );

      res.json({ plateDataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Lab: Depth & Normal Maps
  app.post('/api/ai/perception', async (req, res) => {
    try {
      const { imageBase64, mimeType = 'image/png', width = 1280, height = 800, modelOverride } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing composite imageBase64 payload.' });
        return;
      }
      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const [depthWrap, normalWrap] = await Promise.all([
        withModelFallback(IMAGE_MODEL_CANDIDATES, modelOverride, async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                {
                  text: 'Generate a dense, smooth monocular metric depth map aligned pixel-for-pixel to this input image. Nearest foreground objects are bright white, midground is mid-gray, and farthest sky/background is near black. Output only the aligned grayscale depth map.',
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(resp);
          if (!url) throw new Error(`Model ${model} returned no depth map`);
          return url;
        }),
        withModelFallback(IMAGE_MODEL_CANDIDATES, modelOverride, async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                {
                  text: 'Generate a dense camera-space 3D surface normal map aligned pixel-for-pixel to this input image using standard tangent-space RGB normal encoding (light blue-violet for camera-facing surfaces, cyan/pink/green for angled faces). Output only the aligned surface normal map.',
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(resp);
          if (!url) throw new Error(`Model ${model} returned no normal map`);
          return url;
        }),
      ]);

      res.json({
        depthMapDataUrl: depthWrap.result,
        normalMapDataUrl: normalWrap.result,
        modelUsed: depthWrap.modelUsed,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Brush: Hard-mask edit
  app.post('/api/ai/mask-edit', async (req, res) => {
    try {
      const {
        layerBase64,
        layerMimeType = 'image/png',
        maskBase64,
        prompt,
        width = 1280,
        height = 800,
        isBackground = false,
        modelOverride,
      } = req.body ?? {};

      if (!layerBase64 || !maskBase64 || !prompt) {
        res.status(400).json({ error: 'Layer image, mask image, and edit instruction are required.' });
        return;
      }

      const cleanLayer = stripDataUrlPrefix(layerBase64);
      const cleanMask = stripDataUrlPrefix(maskBase64);
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const { result: editedDataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const response = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    data: cleanLayer.base64,
                    mimeType: layerMimeType || cleanLayer.mimeType,
                  },
                  imageMetadata: { referenceType: ImageReferenceType.BASE_IMAGE },
                },
                {
                  inlineData: {
                    data: cleanMask.base64,
                    mimeType: 'image/png',
                  },
                  imageMetadata: { referenceType: ImageReferenceType.MASK },
                },
                {
                  text: `${String(prompt).trim()}. Only modify pixels inside the white masked region while preserving everything outside the mask exactly as-is.${isBackground ? '' : ' Maintain consistent lighting and colors.'}`,
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(response);
          if (!url) throw new Error(`Model ${model} did not return an edited layer image.`);
          return url;
        }
      );

      res.json({ editedDataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Lab: Upscale 2K / 4K
  app.post('/api/ai/upscale', async (req, res) => {
    try {
      const { images, targetSize = '2K' } = req.body ?? {};
      if (!Array.isArray(images) || images.length === 0) {
        res.status(400).json({ error: 'At least one layer image is required for upscaling.' });
        return;
      }
      const imageSize = targetSize === '4K' ? '4K' : '2K';
      const { imageBetaAi } = getClients(req);

      let used = 'gemini-nano-banana-3';
      const results = await Promise.all(
        images.map(async (item: { id: string; base64: string; mimeType?: string }) => {
          const clean = stripDataUrlPrefix(item.base64);
          const { result: dataUrl, modelUsed } = await withModelFallback(
            // Only Nano Banana 3 has the upscale task.
            ['gemini-nano-banana-3'],
            undefined,
            async (model) => {
              const resp = await imageBetaAi.models.generateContent({
                model,
                contents: {
                  parts: [
                    {
                      inlineData: {
                        data: clean.base64,
                        mimeType: item.mimeType || clean.mimeType,
                      },
                    },
                  ],
                },
                config: buildImageRequestConfig(model, {
                  task: ImageTask.UPSCALE,
                  imageSize,
                }),
              });
              const url = extractFirstImageDataUrl(resp);
              if (!url) throw new Error(`Upscale failed for layer ${item.id} on ${model}`);
              return url;
            }
          );
          used = modelUsed;
          return { id: item.id, dataUrl };
        })
      );

      res.json({ upscaled: results, modelUsed: used });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Lab: Outpaint (Auto-overscan or Aspect Remix)
  app.post('/api/ai/outpaint', async (req, res) => {
    try {
      const {
        imageBase64,
        aspectRatio = '16:9',
        instruction = 'Seamlessly outpaint and extend the scene beyond the borders matching perspective, lighting, and grain.',
        modelOverride,
      } = req.body ?? {};
      if (!imageBase64) {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }
      const clean = stripDataUrlPrefix(imageBase64);
      const { imageBetaAi } = getClients(req);

      const { result: dataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: clean.mimeType } },
                { text: String(instruction) },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio: String(aspectRatio),
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(resp);
          if (!url) throw new Error(`Outpaint on ${model} did not return an image.`);
          return url;
        }
      );
      res.json({ dataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Lab: Background / Layer Variations
  app.post('/api/ai/variation', async (req, res) => {
    try {
      const { imageBase64, prompt, width = 1280, height = 800, modelOverride } = req.body ?? {};
      if (!imageBase64 || !prompt) {
        res.status(400).json({ error: 'imageBase64 and prompt are required.' });
        return;
      }
      const clean = stripDataUrlPrefix(imageBase64);
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const { result: dataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: clean.mimeType } },
                {
                  text: `Transform the lighting, atmosphere, and environment of this background plate to: ${String(prompt).trim()}. Keep composition and perspective aligned at exact same framing.`,
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.OPAQUE,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(resp);
          if (!url) throw new Error(`Variation on ${model} returned no image.`);
          return url;
        }
      );
      res.json({ dataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Compose: Generate AI element matching scene lighting
  app.post('/api/ai/element', async (req, res) => {
    try {
      const { referenceBase64, prompt, width = 1280, height = 800, modelOverride } = req.body ?? {};
      if (!referenceBase64 || !prompt) {
        res.status(400).json({ error: 'referenceBase64 and prompt are required.' });
        return;
      }
      const clean = stripDataUrlPrefix(referenceBase64);
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const { result: dataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const resp = await imageBetaAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: clean.mimeType } },
                {
                  text: `Using the lighting, palette, and perspective of this scene, generate ONLY "${String(prompt).trim()}" isolated on a pure flat solid black background (#000000) so it can be composited as an overlay element.`,
                },
              ],
            },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.TRANSPARENT,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(resp);
          if (!url) throw new Error(`AI element generation on ${model} returned no image.`);
          return url;
        }
      );

      res.json({ dataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // AI Lab: Alt text & SEO description
  app.post('/api/ai/alt-text', async (req, res) => {
    try {
      const { imageBase64 } = req.body ?? {};
      if (!imageBase64) {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }
      const clean = stripDataUrlPrefix(imageBase64);
      const { textAi } = getClients(req);

      const { result: resp } = await withModelFallback(VISION_MODEL_CANDIDATES, undefined, (model) =>
        textAi.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { data: clean.base64, mimeType: clean.mimeType } },
              {
                text: 'Write concise accessible alt text (<= 125 characters), an SEO description (1-2 sentences), and 5 relevant keywords for this image. Return JSON only.',
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: ['altText', 'seoDescription', 'seoKeywords'],
              properties: {
                altText: { type: Type.STRING },
                seoDescription: { type: Type.STRING },
                seoKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
            },
          },
        })
      );
      let parsed = {};
      try {
        parsed = JSON.parse((resp.text ?? '{}').trim());
      } catch {
        parsed = {};
      }
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Analyze distinct semantic parts / body parts / outfit regions inside a single layer
  app.post('/api/ai/analyze-parts', async (req, res) => {
    try {
      const { imageBase64, mimeType = 'image/png', layerName = 'Layer' } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }

      const clean = stripDataUrlPrefix(imageBase64);
      const imageMime = mimeType || clean.mimeType;
      const { textAi } = getClients(req);

      const prompt = `Analyze the non-transparent foreground subject(s) in this isolated layer named "${String(layerName).trim()}". Ignore empty/transparent background space. Detect and list each distinct body part, clothing piece, outfit section, or structural component separately (for example, for characters or creatures: head/ears, outfit/coat/sweater, scarf/collar, arms/hands, legs/boots, and held props; if multiple characters exist in this layer, prefix part names cleanly such as "Pink Creature — Head", "Pink Creature — Outfit", "Pink Creature — Arms", "Pink Creature — Legs"). For each part return tight normalized bounding box coordinates box_2d as [ymin, xmin, ymax, xmax] integers from 0 to 1000, the dominant visible sRGB hex color #RRGGBB of that part, a short category (head, body, outfit, arms, legs, accessory, prop, surface), and a concise description. Return 3 to 12 parts ordered by visual prominence. Return JSON only.`;

      const { result: parsed, modelUsed } = await withModelFallback(
        VISION_MODEL_CANDIDATES,
        undefined,
        async (model) => {
          const resp = await textAi.models.generateContent({
            model,
            contents: {
              parts: [
                { inlineData: { data: clean.base64, mimeType: imageMime } },
                { text: prompt },
              ],
            },
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                required: ['parts'],
                properties: {
                  subjectSummary: { type: Type.STRING },
                  parts: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      required: ['id', 'name', 'category', 'box_2d', 'dominantHex', 'description'],
                      properties: {
                        id: { type: Type.STRING },
                        name: { type: Type.STRING },
                        category: { type: Type.STRING },
                        box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                        dominantHex: { type: Type.STRING },
                        description: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          });
          const data = JSON.parse((resp.text ?? '{}').trim()) as {
            subjectSummary?: string;
            parts?: Array<{
              id?: string;
              name?: string;
              category?: string;
              box_2d?: number[];
              dominantHex?: string;
              description?: string;
            }>;
          };
          if (!Array.isArray(data.parts) || data.parts.length === 0) {
            throw new Error(`Model ${model} found no distinct parts.`);
          }
          const normalized = data.parts
            .filter((p) => Array.isArray(p.box_2d) && p.box_2d.length === 4)
            .map((p, i) => {
              const rawBox = p.box_2d!;
              const y0 = Math.max(0, Math.min(990, Math.round(Number(rawBox[0]) || 0)));
              const x0 = Math.max(0, Math.min(990, Math.round(Number(rawBox[1]) || 0)));
              const y1 = Math.max(y0 + 10, Math.min(1000, Math.round(Number(rawBox[2]) || 1000)));
              const x1 = Math.max(x0 + 10, Math.min(1000, Math.round(Number(rawBox[3]) || 1000)));
              const hex = /^#[0-9a-fA-F]{6}$/.test(String(p.dominantHex ?? ''))
                ? String(p.dominantHex).toUpperCase()
                : '#E490A4';
              return {
                id: p.id || `part-${i + 1}`,
                name: String(p.name || `Section ${i + 1}`),
                category: String(p.category || 'part'),
                box_2d: [y0, x0, y1, x1] as [number, number, number, number],
                dominantHex: hex,
                description: String(p.description || p.name || ''),
              };
            });
          if (normalized.length === 0) {
            throw new Error(`Model ${model} returned invalid part bounds.`);
          }
          return { subjectSummary: data.subjectSummary ?? '', parts: normalized };
        }
      );

      res.json({ ...parsed, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Edit a specific detected part / section of an isolated layer using an AI prompt
  app.post('/api/ai/edit-part', async (req, res) => {
    try {
      const {
        layerBase64,
        layerMimeType = 'image/png',
        maskBase64,
        partName = 'selected part',
        partDescription = '',
        box_2d,
        prompt,
        width = 1280,
        height = 800,
        modelOverride,
      } = req.body ?? {};

      if (!layerBase64 || !prompt) {
        res.status(400).json({ error: 'layerBase64 and prompt are required.' });
        return;
      }

      const cleanLayer = stripDataUrlPrefix(layerBase64);
      const aspectRatio = findClosestAspectRatio(Number(width), Number(height));
      const { imageBetaAi } = getClients(req);

      const partsPayload: Array<Record<string, unknown>> = [
        {
          inlineData: {
            data: cleanLayer.base64,
            mimeType: layerMimeType || cleanLayer.mimeType,
          },
          imageMetadata: { referenceType: ImageReferenceType.BASE_IMAGE },
        },
      ];

      if (maskBase64 && typeof maskBase64 === 'string') {
        const cleanMask = stripDataUrlPrefix(maskBase64);
        partsPayload.push({
          inlineData: {
            data: cleanMask.base64,
            mimeType: 'image/png',
          },
          imageMetadata: { referenceType: ImageReferenceType.MASK },
        });
      }

      const boxHint =
        Array.isArray(box_2d) && box_2d.length === 4
          ? ` located around normalized region [ymin=${box_2d[0]}, xmin=${box_2d[1]}, ymax=${box_2d[2]}, xmax=${box_2d[3]}]`
          : '';

      partsPayload.push({
        text: `Edit ONLY the "${String(partName)}" (${String(partDescription)})${boxHint} inside the masked region according to this instruction: ${String(prompt).trim()}. Preserve exact pose, proportions, camera framing, art style, lighting, and keep all other parts and pixels outside the masked section completely unchanged.`,
      });

      const { result: editedDataUrl, modelUsed } = await withModelFallback(
        IMAGE_MODEL_CANDIDATES,
        modelOverride,
        async (model) => {
          const response = await imageBetaAi.models.generateContent({
            model,
            contents: { parts: partsPayload as never },
            config: buildImageRequestConfig(model, {
              aspectRatio,
              thinkingLevel: ThinkingLevel.MEDIUM,
              background: Background.TRANSPARENT,
              imageSize: '1K',
            }),
          });
          const url = extractFirstImageDataUrl(response);
          if (!url) throw new Error(`Model ${model} did not return an edited part image.`);
          return url;
        }
      );

      res.json({ editedDataUrl, modelUsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/download-source', async (_req, res) => {
    try {
      const zip = new JSZip();
      const rootDir = __dirname;
      const excludedDirs = new Set([
        'node_modules',
        'dist',
        '.git',
        '.playwright-cli',
        '.vite',
      ]);
      const excludedFiles = new Set(['server.js']);
      // Never package .env, .env.production, etc.: they hold keys.
      const isEnvFile = (name: string) => name.startsWith('.env') && name !== '.env.example';

      const addDirToZip = (dirPath: string, relBase: string) => {
        const entries = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (excludedDirs.has(entry.name)) continue;
          const fullPath = path.join(dirPath, entry.name);
          const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;

          if (entry.isDirectory()) {
            addDirToZip(fullPath, relPath);
          } else if (entry.isFile()) {
            if (excludedFiles.has(entry.name) || isEnvFile(entry.name) || entry.name.endsWith('.zip')) continue;
            zip.file(relPath, fs.readFileSync(fullPath));
          }
        }
      };

      addDirToZip(rootDir, '');
      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="layer-explode-studio-source.zip"'
      );
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Layer Explode Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
