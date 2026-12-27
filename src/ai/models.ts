export const IMAGE_MODEL_CANDIDATES = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
] as const;

export const VISION_MODEL_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-3.5-flash-lite',
] as const;

export const MODEL_DISPLAY_NAMES: Record<string, string> = {
  'gemini-nano-banana-3': 'Nano Banana 3',
  'gemini-nano-banana-2.1': 'Nano Banana 2.1',
  'gemini-3.1-flash-image': 'Nano Banana 2',
  'gemini-3.1-flash-lite-image': 'Nano Banana 2 Lite',
  'gemini-3-pro-image': 'Nano Banana Pro',
};

export function getModelDisplayName(modelId: string): string {
  return MODEL_DISPLAY_NAMES[modelId] ?? modelId;
}
