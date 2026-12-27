import { useStudioStore } from '../state/store';
import { getModelDisplayName } from './models';

const STORAGE_KEY = 'lxs.apiKey';
export const API_KEY_HEADER = 'x-gemini-api-key';

export interface HealthResponse {
  ok: boolean;
  hasServerKey: boolean;
  /** null when no key was available to check. */
  keyValid: boolean | null;
  keyError?: string;
  availableModels?: string[];
  activeModel?: string;
}

/** The key entered in this browser. Empty when only the server key (if any) is used. */
export function getUserApiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setUserApiKey(key: string): void {
  if (key) localStorage.setItem(STORAGE_KEY, key);
  else localStorage.removeItem(STORAGE_KEY);
}

export function aiHeaders(): Record<string, string> {
  const key = getUserApiKey();
  return {
    'Content-Type': 'application/json',
    ...(key ? { [API_KEY_HEADER]: key } : {}),
  };
}

/** Checks a key (or the saved/server key when omitted) without storing it. */
export async function checkApiKey(key = getUserApiKey()): Promise<HealthResponse> {
  const res = await fetch('/api/health', { headers: key ? { [API_KEY_HEADER]: key } : {} });
  if (!res.ok) throw new Error(`Server check failed (${res.status})`);
  return (await res.json()) as HealthResponse;
}

/** Updates the key and model status shown in the UI. */
export async function refreshAiStatus(): Promise<void> {
  const health = await checkApiKey();
  const models = health.availableModels ?? [];
  useStudioStore
    .getState()
    .setAiStatus(
      health.hasServerKey,
      Boolean(getUserApiKey()),
      models,
      getModelDisplayName(health.activeModel ?? models[0] ?? '')
    );
}

/** Runs `action` now, or after the user has added a key. */
export function withApiKey(action: () => void): void {
  const store = useStudioStore.getState();
  if (store.hasAiKey) action();
  else store.openApiKeyModal(action);
}
