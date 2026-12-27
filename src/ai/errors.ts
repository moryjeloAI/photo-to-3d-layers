import { useStudioStore } from '../state/store';
import { aiHeaders } from './apiKey';

export interface MappedAiError {
  status: number;
  message: string;
  detail?: string;
  actionLabel?: string;
  actionType?: 'apiKey' | 'switchModel' | 'retry';
  retryable: boolean;
}

export function mapAiError(status: number, rawMessage: string, activeModel = 'Nano Banana 3'): MappedAiError {
  const lower = rawMessage.toLowerCase();

  if (
    status === 401 ||
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('not configured')
  ) {
    return {
      status: 400,
      message: 'API key rejected or missing',
      detail: 'Check your Gemini API key, then try again.',
      actionLabel: 'Edit key',
      actionType: 'apiKey',
      retryable: false,
    };
  }

  if (status === 403 || lower.includes('permission_denied')) {
    return {
      status: 403,
      message: `This key can't use ${activeModel}`,
      detail: rawMessage,
      actionLabel: 'Switch model',
      actionType: 'switchModel',
      retryable: false,
    };
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Model busy (rate limit)',
      detail: 'Retrying automatically with backoff…',
      retryable: true,
    };
  }

  if (lower.includes('safety') || lower.includes('declined') || lower.includes('blocked')) {
    return {
      status: 422,
      message: 'The model declined this image',
      detail: rawMessage,
      retryable: false,
    };
  }

  if (lower.includes('cors') || lower.includes('networkerror') || lower.includes('failed to fetch')) {
    return {
      status: 0,
      message: 'Network blocked',
      detail: 'Check connection or download the image locally before uploading.',
      retryable: true,
    };
  }

  if (status >= 500) {
    return {
      status,
      message: 'Model busy',
      detail: rawMessage,
      actionLabel: 'Retry',
      actionType: 'retry',
      retryable: true,
    };
  }

  return {
    status,
    message: rawMessage || 'Unexpected AI error',
    retryable: false,
  };
}

export async function fetchAiWithRetry<T>(
  url: string,
  body: Record<string, unknown>,
  options?: { signal?: AbortSignal; activeModel?: string; onRetry?: () => void }
): Promise<T> {
  if (!useStudioStore.getState().hasAiKey) {
    useStudioStore.getState().openApiKeyModal();
    throw new Error('Add a Gemini API key to use AI tools.');
  }

  const maxAttempts = 4;
  let lastErr: Error | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: aiHeaders(),
        body: JSON.stringify(body),
        signal: options?.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      const mapped = mapAiError(0, (err as Error).message, options?.activeModel);
      useStudioStore.getState().addToast({
        kind: 'err',
        message: mapped.message,
        detail: mapped.detail,
      });
      throw new Error(mapped.message);
    }

    if (res.ok) {
      return (await res.json()) as T;
    }

    let errPayload: { error?: string; modelUsed?: string } = {};
    try {
      errPayload = await res.json();
    } catch {
      errPayload = { error: `HTTP ${res.status}` };
    }

    const rawMsg = errPayload.error || `Request failed (${res.status})`;
    const mapped = mapAiError(res.status, rawMsg, options?.activeModel);

    if (res.status === 429 && attempt < maxAttempts - 1) {
      const waitSec = Math.round(Math.pow(2, attempt + 1) + Math.random() * 2);
      useStudioStore.getState().addToast({
        kind: 'warn',
        message: `Busy, retrying in ${waitSec}s…`,
        detail: `Attempt ${attempt + 2} of ${maxAttempts}`,
        durationMs: waitSec * 1000,
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, waitSec * 1000);
        options?.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true }
        );
      });
      lastErr = new Error(rawMsg);
      continue;
    }

    useStudioStore.getState().addToast({
      kind: 'err',
      message: mapped.message,
      detail: mapped.detail,
      actionLabel: mapped.actionLabel,
      onAction:
        mapped.actionType === 'apiKey'
          ? () => useStudioStore.getState().openApiKeyModal()
          : mapped.actionType === 'switchModel'
            ? () => useStudioStore.getState().setActiveTab('settings')
            : mapped.actionType === 'retry'
              ? options?.onRetry
              : undefined,
    });
    throw new Error(mapped.message);
  }

  throw lastErr ?? new Error('AI request failed after retries.');
}
