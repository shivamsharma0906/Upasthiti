/**
 * Centralized API Configuration & Typed HTTP Client (Upasthiti 2.0)
 *
 * - Normalizes VITE_API_BASE without duplicate /api prefixes.
 * - Routes through Vite's /api proxy in local browser development so LAN/mobile/tunnel clients work.
 * - Never embeds private secrets and never falls back to hardcoded localhost in production browser builds.
 * - Supports AbortSignal merging, timeouts, structured ApiError handling, and 401 expiry events.
 */

export const UNAUTHORIZED_EVENT = 'upasthiti:unauthorized';
const DEFAULT_TIMEOUT_MS = 15_000;

export function normalizeApiBase(rawBase?: string): string {
  const trimmed = (rawBase || '').trim();
  if (!trimmed) {
    if (typeof window !== 'undefined') {
      return '/api';
    }
    return 'http://127.0.0.1:5000/api';
  }

  let normalized = trimmed.replace(/\/+$/, '');
  // Collapse accidental repeated /api segments at the end (e.g., /api/api -> /api)
  while (normalized.toLowerCase().endsWith('/api/api')) {
    normalized = normalized.slice(0, -4);
  }
  if (!normalized.toLowerCase().endsWith('/api')) {
    normalized = `${normalized}/api`;
  }
  return normalized;
}

export const getApiBase = (): string => {
  return normalizeApiBase(import.meta.env.VITE_API_BASE);
};

export const API_BASE = getApiBase();

export const isProductionApiConfigured = (): boolean => {
  if (import.meta.env.DEV) return true;
  const configured = (import.meta.env.VITE_API_BASE || '').trim();
  return configured.length > 0;
};

export const getAuthHeader = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('ems_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const authHeader = getAuthHeader;

export type ErrorKind =
  | 'NETWORK_REFUSED'
  | 'TIMEOUT'
  | 'SERVICE_UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'SERVER_ERROR';

export class ApiError extends Error {
  status: number;
  code: string;
  errorKind: ErrorKind;
  isNetworkError: boolean;
  isTimeout: boolean;
  isUnauthorized: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      errorKind?: ErrorKind;
      isNetworkError?: boolean;
      isTimeout?: boolean;
      isUnauthorized?: boolean;
    } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.code = options.code ?? 'API_ERROR';
    this.isNetworkError = Boolean(options.isNetworkError);
    this.isTimeout = Boolean(options.isTimeout);
    this.isUnauthorized = Boolean(options.isUnauthorized || options.status === 401);
    this.errorKind =
      options.errorKind ??
      (this.isTimeout
        ? 'TIMEOUT'
        : this.isUnauthorized
          ? 'UNAUTHORIZED'
          : this.status === 403
            ? 'FORBIDDEN'
            : this.status === 502 || this.status === 503 || this.status === 504
              ? 'SERVICE_UNAVAILABLE'
              : this.isNetworkError
                ? 'NETWORK_REFUSED'
                : this.status >= 400 && this.status < 500
                  ? 'VALIDATION_ERROR'
                  : 'SERVER_ERROR');
  }
}

export function getErrorMessage(err: unknown, fallback = 'Unable to communicate with the server.'): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  timeoutMs?: number;
  skipAuth?: boolean;
  emitUnauthorizedEvent?: boolean;
}

function buildUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  // Prevent duplicate /api prefix if caller passed /api/...
  const dedupedPath = cleanPath.startsWith('/api/') && API_BASE.endsWith('/api')
    ? cleanPath.slice(4)
    : cleanPath;
  return `${API_BASE}${dedupedPath}`;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuth = false,
    emitUnauthorizedEvent = true,
    signal: externalSignal,
    headers: customHeaders,
    method = 'GET',
    ...rest
  } = options;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const headers: Record<string, string> = {
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(!skipAuth ? getAuthHeader() : {}),
    ...(customHeaders as Record<string, string> | undefined),
  };

  try {
    const response = await fetch(buildUrl(path), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      ...rest,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');

    let payload: Record<string, unknown> | null = null;
    if (isJson) {
      payload = await response.json().catch(() => null);
    } else {
      const text = await response.text().catch(() => '');
      // Detect SPA HTML fallback when backend API route is missing/unproxied
      if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
        throw new ApiError(
          'Backend API endpoint returned HTML instead of JSON. Verify VITE_API_BASE and backend deployment.',
          { status: response.status || 502, code: 'INVALID_API_RESPONSE', isNetworkError: true }
        );
      }
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = { error: text };
        }
      }
    }

    if (!response.ok) {
      const detailObj =
        payload?.detail && typeof payload.detail === 'object' && !Array.isArray(payload.detail)
          ? (payload.detail as Record<string, unknown>)
          : null;
      const extractedDetailMsg =
        (typeof payload?.error === 'string' && payload.error) ||
        (typeof payload?.message === 'string' && payload.message) ||
        (typeof detailObj?.error === 'string' && detailObj.error) ||
        (typeof payload?.detail === 'string' && payload.detail) ||
        '';
      const extractedCode =
        (typeof payload?.code === 'string' && payload.code) ||
        (typeof detailObj?.code === 'string' && detailObj.code) ||
        `HTTP_${response.status}`;

      // Treat 502/503/504 as raw proxy/gateway failure ONLY when no structured JSON error payload came from Express/FastAPI
      const isProxyOrGatewayFailure =
        !extractedDetailMsg &&
        (response.status === 502 ||
          response.status === 503 ||
          response.status === 504 ||
          (response.status === 500 && !isJson));

      const serverMsg = isProxyOrGatewayFailure
        ? 'Authentication/API server is unreachable. Please ensure the backend server is running.'
        : extractedDetailMsg || `Request failed with status ${response.status}`;

      if (response.status === 401 && emitUnauthorizedEvent && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { path, message: serverMsg } }));
      }

      throw new ApiError(serverMsg, {
        status: response.status,
        code: extractedCode,
        isUnauthorized: response.status === 401,
        isNetworkError: isProxyOrGatewayFailure || extractedCode === 'AI_SERVICE_UNAVAILABLE',
      });
    }

    return (payload ?? {}) as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }

    if (timedOut) {
      throw new ApiError('Request timed out while waiting for the backend server.', {
        status: 408,
        code: 'TIMEOUT',
        isNetworkError: true,
        isTimeout: true,
      });
    }

    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    const msg = err instanceof Error && err.message ? err.message : 'Network connection failed';
    const hint = !isProductionApiConfigured()
      ? ' Backend API URL (VITE_API_BASE) may not be configured.'
      : '';
    throw new ApiError(`Failed to reach backend service (${msg}).${hint}`, {
      status: 0,
      code: 'NETWORK_ERROR',
      isNetworkError: true,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export const apiGet = async <T = unknown>(path: string, options?: ApiRequestOptions): Promise<T> => {
  try {
    return await apiRequest<T>(path, { ...options, method: 'GET' });
  } catch (err) {
    const canRetry =
      err instanceof ApiError &&
      !options?.signal?.aborted &&
      (err.errorKind === 'SERVICE_UNAVAILABLE' || err.errorKind === 'NETWORK_REFUSED');
    if (!canRetry) {
      throw err;
    }
    await new Promise((r) => setTimeout(r, 250));
    if (options?.signal?.aborted) {
      throw err;
    }
    return apiRequest<T>(path, { ...options, method: 'GET' });
  }
};

export const apiPost = <T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions) =>
  apiRequest<T>(path, { ...options, method: 'POST', body });

export const apiPut = <T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions) =>
  apiRequest<T>(path, { ...options, method: 'PUT', body });

export const apiPatch = <T = unknown>(path: string, body?: unknown, options?: ApiRequestOptions) =>
  apiRequest<T>(path, { ...options, method: 'PATCH', body });

export const apiDelete = <T = unknown>(path: string, options?: ApiRequestOptions) =>
  apiRequest<T>(path, { ...options, method: 'DELETE' });

export interface HealthResponse {
  ok: boolean;
  status?: string;
  timestamp?: number;
  storage?: string;
  database?: { connected: boolean; error?: string } | string;
}

export async function checkBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/health', {
    signal,
    skipAuth: true,
    emitUnauthorizedEvent: false,
    timeoutMs: 5000,
  });
}
