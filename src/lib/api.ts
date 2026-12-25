import type { Donation, DonationOutreachAttempt, FoodItem } from '../types';
import { supabaseBrowser } from './supabase';

const TOKEN_STORAGE_KEY = 'foodwise_session_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncSupabaseBrowserSession(
  accessToken?: string,
  refreshToken?: string
): Promise<void> {
  if (!supabaseBrowser) return;
  try {
    if (accessToken && refreshToken) {
      await supabaseBrowser.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    } else {
      await supabaseBrowser.auth.signOut();
    }
  } catch {
    // Ignore browser session sync errors; API bearer token remains valid
  }
}

export async function getFreshAuthToken(): Promise<string | null> {
  if (supabaseBrowser) {
    try {
      const { data } = await supabaseBrowser.auth.getSession();
      if (data.session?.access_token) {
        setStoredToken(data.session.access_token);
        return data.session.access_token;
      }
    } catch {
      // Fallback to stored token
    }
  }
  return getStoredToken();
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseRetryAfterSeconds(res: Response, payload?: { retryAfterSeconds?: unknown }): number | undefined {
  if (typeof payload?.retryAfterSeconds === 'number' && Number.isFinite(payload.retryAfterSeconds)) {
    return Math.max(1, Math.ceil(payload.retryAfterSeconds));
  }
  const headerVal = res.headers.get('Retry-After');
  if (!headerVal) return undefined;
  const numeric = Number(headerVal);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.max(1, Math.ceil(numeric));
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    const diff = Math.ceil((dateMs - Date.now()) / 1000);
    return diff > 0 ? diff : 1;
  }
  return undefined;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getFreshAuthToken();
  const headers = new Headers(options.headers || {});
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!headers.has('Content-Type') && options.body && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errorMsg = `Request failed (${res.status})`;
    let retryAfterSeconds: number | undefined;
    try {
      const payload = (await res.json()) as { error?: string; retryAfterSeconds?: unknown };
      if (payload?.error) errorMsg = payload.error;
      retryAfterSeconds = parseRetryAfterSeconds(res, payload);
    } catch {
      retryAfterSeconds = parseRetryAfterSeconds(res);
    }
    throw new ApiError(errorMsg, res.status, retryAfterSeconds);
  }

  return (await res.json()) as T;
}

export async function authRequestWithRetry<T>(
  path: string,
  body: unknown,
  opts?: {
    maxRetries?: number;
    maxAutoWaitSeconds?: number;
    onWaiting?: (seconds: number, attempt: number) => void;
  }
): Promise<T> {
  const maxRetries = opts?.maxRetries ?? 2;
  const maxAutoWaitSeconds = opts?.maxAutoWaitSeconds ?? 5;
  let attempt = 0;

  while (true) {
    try {
      return await apiRequest<T>(path, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 429 && attempt < maxRetries) {
        const waitSec = err.retryAfterSeconds ?? Math.min(maxAutoWaitSeconds, Math.pow(2, attempt + 1));
        if (waitSec <= maxAutoWaitSeconds) {
          attempt += 1;
          opts?.onWaiting?.(waitSec, attempt);
          await sleepMs(waitSec * 1000);
          continue;
        }
      }
      throw err;
    }
  }
}

export async function uploadImageFile(
  target: 'food-image' | 'avatar',
  file: File
): Promise<{ url: string; bucket: string; path: string }> {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<{ url: string; bucket: string; path: string }>(`/api/upload/${target}`, {
    method: 'POST',
    body: formData,
  });
}

export async function downloadCsvReport(scope: 'all' | 'inventory' | 'waste' = 'all'): Promise<void> {
  const token = await getFreshAuthToken();
  const res = await fetch(`/api/export/csv?scope=${encodeURIComponent(scope)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error('Unable to export CSV report.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download =
    scope === 'waste'
      ? 'foodwise-waste-report.csv'
      : scope === 'inventory'
        ? 'foodwise-inventory-export.csv'
        : 'foodwise-inventory-and-waste-report.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface DispatchQueueEntry {
  step: number;
  charityId: string;
  charityName: string;
  neighborhood: string;
  contactPhone: string;
  contactEmail: string;
  distanceKm: number;
  acceptsCategory: boolean;
  operatingHours: string;
}

export interface AiDispatchCallbacks {
  onQueue?: (payload: { itemName: string; category: string; total: number; queue: DispatchQueueEntry[] }) => void;
  onCalling?: (payload: {
    step: number;
    total: number;
    charityId: string;
    charityName: string;
    contactPhone: string;
    contactEmail: string;
    distanceKm: number;
  }) => void;
  onAttempt?: (payload: { step: number; total: number; attempt: DonationOutreachAttempt }) => void;
  onNext?: (payload: { fromCharity: string; nextStep: number; nextCharity: string; nextPhone: string }) => void;
  onCompleted?: (payload: {
    accepted: boolean;
    donation: Donation;
    item: FoodItem;
    outreachLog: DonationOutreachAttempt[];
    aiSummary: string;
  }) => void;
  onExhausted?: (payload: { accepted: boolean; outreachLog: DonationOutreachAttempt[]; message: string }) => void;
  onError?: (errorMessage: string) => void;
}

export async function streamAiDonationDispatch(
  body: {
    itemId: string;
    charityId?: string;
    pickupWindow: string;
    notes?: string;
    lat?: number;
    lng?: number;
  },
  callbacks: AiDispatchCallbacks
): Promise<void> {
  const token = await getFreshAuthToken();
  const headers = new Headers({
    'Content-Type': 'application/json',
  });
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch('/api/donations/ai-dispatch', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let errorMsg = `AI dispatch failed (${res.status})`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload?.error) errorMsg = payload.error;
    } catch {
      // Keep default error
    }
    throw new ApiError(errorMsg, res.status);
  }

  if (!res.body) {
    throw new Error('Streaming response unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleChunkBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawJson = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'queue') {
      callbacks.onQueue?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onQueue']>>[0]);
    } else if (eventName === 'calling') {
      callbacks.onCalling?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onCalling']>>[0]);
    } else if (eventName === 'attempt') {
      callbacks.onAttempt?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onAttempt']>>[0]);
    } else if (eventName === 'next') {
      callbacks.onNext?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onNext']>>[0]);
    } else if (eventName === 'completed') {
      callbacks.onCompleted?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onCompleted']>>[0]);
    } else if (eventName === 'exhausted') {
      callbacks.onExhausted?.(parsed as Parameters<NonNullable<AiDispatchCallbacks['onExhausted']>>[0]);
    } else if (eventName === 'error') {
      callbacks.onError?.(String(parsed.error || 'AI charity contact error.'));
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      if (buffer.trim()) handleChunkBlock(buffer);
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) handleChunkBlock(part);
    }
  }
}
