/**
 * Authoritative API Client & Network Interceptor for Prestige Planner Mobile
 * 
 * Features:
 * - Strictly routed through Single API Gateway (/api/v1)
 * - Automatic headers: X-Client-Platform: mobile, X-Correlation-Id
 * - Single-Flight Refresh Mutex catching 401 errors without queue-freeze race conditions
 * - Network vs Server Rejection segregation (preserves session on network drop)
 * - Request replay bounded to max 1 retry (_retryCount <= 1)
 * - Auth endpoints excluded from refresh loop
 * - AbortController registry & Session Generation validation (prevents stale token revival)
 * - Origin verification (prevents leaking Bearer token to external hosts)
 * - Timeout enforcement (8s for refresh, 15s for standard requests) covering both headers & body reading
 * - HttpError segregation: Business HTTP errors (400, 403, 404, etc.) never trigger onNetworkOffline
 */

import { GATEWAY_BASE_URL } from '../config/gateway';
import { HTTP_HEADERS } from '../constants/headers';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { getAccessToken, getRefreshToken, saveTokens, clearTokens } from './storage/tokenStorage';
import { runWithStorageLock } from './storage/sessionStorage';
import { getCurrentSessionGeneration, bumpSessionGeneration } from './storage/sessionGeneration';
import { TokenRefreshResponse } from '../types/auth';

export { getCurrentSessionGeneration };

export class HttpError extends Error {
  readonly status: number;
  readonly isHttpError = true;
  readonly retryAfterSeconds?: number;
  readonly code?: string;
  readonly body?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    retryAfterSeconds?: number,
    body?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.body = body;
    this.code = typeof body?.code === 'string' ? body.code : undefined;
    Object.setPrototypeOf(this, HttpError.prototype);
  }
}

export interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  _retryCount?: number;
  correlationId?: string;
  generation?: number;
  timeoutMs?: number;
}

export interface ApiClientListeners {
  onSessionExpired?: () => void;
  onNetworkOffline?: (error: Error) => void;
}

let isRefreshing = false;
let failedQueue: {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}[] = [];

const inFlightAbortControllers = new Set<AbortController>();
const listeners: ApiClientListeners = {};

export function setApiClientListeners(newListeners: ApiClientListeners): void {
  Object.assign(listeners, newListeners);
}

/**
 * Aborts all currently in-flight network requests.
 * Called automatically when session generation increments or on logout.
 */
export function abortAllInFlightRequests(reason = 'User logged out'): void {
  for (const controller of inFlightAbortControllers) {
    try {
      controller.abort(new Error(reason));
    } catch {}
  }
  inFlightAbortControllers.clear();
}

export function incrementSessionGeneration(): number {
  const next = bumpSessionGeneration();
  abortAllInFlightRequests('Session generation expired');
  return next;
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Verifies whether the endpoint is targeting the authorized API Gateway.
 * Relative paths ('/api/v1/...') or URLs matching the Gateway origin are allowed.
 */
export function isGatewayTarget(endpoint: string): boolean {
  if (endpoint.startsWith('/')) return true;
  try {
    const targetUrl = new URL(endpoint);
    const gatewayUrl = new URL(GATEWAY_BASE_URL);
    return targetUrl.origin === gatewayUrl.origin;
  } catch {
    return false;
  }
}

/**
 * Checks if the URL is an authentication endpoint excluded from automatic refresh.
 */
export function isAuthEndpoint(endpoint: string): boolean {
  const normalized = endpoint.toLowerCase();
  return (
    normalized.includes('/auth/login') ||
    normalized.includes('/auth/google') ||
    normalized.includes('/auth/logout') ||
    normalized.includes('/auth/register') ||
    normalized.includes('/auth/refresh') ||
    normalized.includes('/auth/verify-otp') ||
    normalized.includes('/auth/resend-otp') ||
    normalized.includes('/auth/forgot-password') ||
    normalized.includes('/auth/reset-password')
  );
}

function processQueue(error: Error | null, token: string | null = null): void {
  const currentQueue = failedQueue;
  failedQueue = [];
  currentQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
}

/**
 * Executes a token refresh request to the backend auth endpoint.
 * Accurately differentiates between server rejection (401) and temporary network drop.
 * Timeout and abort controllers span both HTTP headers and response body JSON parsing.
 */
async function performTokenRefresh(): Promise<string> {
  const refreshGeneration = getCurrentSessionGeneration();
  const currentRefreshToken = await getRefreshToken();
  if (!currentRefreshToken) {
    throw new Error('No refresh token available');
  }

  const refreshUrl = `${GATEWAY_BASE_URL}${API_ENDPOINTS.AUTH.REFRESH}`;

  const controller = new AbortController();
  inFlightAbortControllers.add(controller);
  const timeoutId = setTimeout(() => {
    controller.abort(new Error('Refresh request timed out after 8000ms'));
  }, 8000);

  try {
    const response = await fetch(refreshUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [HTTP_HEADERS.CLIENT_PLATFORM]: HTTP_HEADERS.CLIENT_PLATFORM_MOBILE,
        [HTTP_HEADERS.CORRELATION_ID]: generateUUID(),
      },
      body: JSON.stringify({ refreshToken: currentRefreshToken }),
      signal: controller.signal,
    });

    // Check session generation after headers return
    if (refreshGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Refresh request discarded: session invalidated by logout');
    }

    if (response.status === 401 || response.status === 403) {
      await clearTokens();
      listeners.onSessionExpired?.();
      throw new HttpError(response.status, 'Refresh token rejected by server: session ended');
    }

    if (!response.ok) {
      throw new HttpError(response.status, `Server returned status ${response.status} during refresh`);
    }

    // Read response JSON body under active timeout and controller protection!
    const data: TokenRefreshResponse = await response.json();
    if (!data.accessToken) {
      throw new Error('Server refresh response missing accessToken');
    }

    // Check session generation again after body has been parsed before writing to storage!
    if (refreshGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Refresh tokens discarded: session invalidated during response processing');
    }

    // Serialize token writing under storage lock
    await runWithStorageLock(async () => {
      if (refreshGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Refresh tokens discarded: session invalidated during response processing');
      }
      await saveTokens(data.accessToken, data.refreshToken);
    });

    return data.accessToken;
  } catch (networkError: unknown) {
    if (refreshGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Refresh cancelled: session invalidated by logout');
    }

    // Do NOT emit onNetworkOffline for HTTP status errors (401, 403, 5xx)!
    if (networkError instanceof HttpError || (networkError as { isHttpError?: boolean })?.isHttpError) {
      throw networkError;
    }

    const err = networkError instanceof Error ? networkError : new Error('Network failure during refresh');
    listeners.onNetworkOffline?.(err);
    throw err;
  } finally {
    clearTimeout(timeoutId);
    inFlightAbortControllers.delete(controller);
  }
}

/**
 * Universal fetch wrapper with Single-Flight Refresh Mutex & correlation tracking.
 * Timeout and abort controllers span both HTTP headers and body parsing.
 * Dispatches onNetworkOffline exclusively for real network/timeout drops, never for HTTP responses.
 */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const requestGeneration = options.generation ?? getCurrentSessionGeneration();
  const retryCount = options._retryCount ?? 0;
  const correlationId = options.correlationId ?? generateUUID();
  const isGateway = isGatewayTarget(endpoint);

  // Combine headers
  const headers = new Headers(options.headers || {});
  if (isGateway) {
    headers.set(HTTP_HEADERS.CLIENT_PLATFORM, HTTP_HEADERS.CLIENT_PLATFORM_MOBILE);
    headers.set(HTTP_HEADERS.CORRELATION_ID, correlationId);
  }

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Only attach Authorization Bearer token to verified Gateway targets!
  if (!options.skipAuth && isGateway) {
    const token = await getAccessToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const fullUrl = endpoint.startsWith('http')
    ? endpoint
    : `${GATEWAY_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  // Enforce request timeout (default: 15s) spanning headers AND response body reading
  const timeoutMs = options.timeoutMs ?? 15000;
  const controller = new AbortController();
  inFlightAbortControllers.add(controller);
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  if (timeoutMs > 0) {
    timeoutTimer = setTimeout(() => {
      controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  }

  let externalAbortListener: (() => void) | null = null;
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort(options.signal.reason);
    } else {
      externalAbortListener = () => controller.abort(options.signal?.reason);
      options.signal.addEventListener('abort', externalAbortListener, { once: true });
    }
  }

  try {
    const response = await fetch(fullUrl, {
      ...options,
      headers,
      signal: controller.signal,
    });

    // Check if session generation mutated while waiting for headers (e.g. user logged out)
    if (requestGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Request discarded: session generation expired');
    }

    // Handle 401 Unauthorized
    if (response.status === 401 && !options.skipAuth && isGateway && !isAuthEndpoint(endpoint)) {
      if (retryCount >= 1) {
        throw new HttpError(401, `Request to ${endpoint} failed with 401 after token refresh replay`);
      }

      if (isRefreshing) {
        return new Promise<T>((resolve, reject) => {
          failedQueue.push({
            resolve: (newToken: string) => {
              const nextHeaders = new Headers(options.headers || {});
              nextHeaders.set('Authorization', `Bearer ${newToken}`);
              apiRequest<T>(endpoint, {
                ...options,
                headers: nextHeaders,
                _retryCount: retryCount + 1,
                correlationId,
                generation: requestGeneration,
              })
                .then(resolve)
                .catch(reject);
            },
            reject,
          });
        });
      }

      // Start Single-Flight Refresh
      isRefreshing = true;
      let newAccessToken: string;

      try {
        newAccessToken = await performTokenRefresh();
      } catch (refreshError: unknown) {
        isRefreshing = false;
        const error = refreshError instanceof Error ? refreshError : new Error('Token refresh failed');
        processQueue(error, null);
        throw error;
      }

      // Release mutex immediately before replay
      isRefreshing = false;
      processQueue(null, newAccessToken);

      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Request replay discarded: session generation expired');
      }

      const replayHeaders = new Headers(options.headers || {});
      replayHeaders.set('Authorization', `Bearer ${newAccessToken}`);

      return await apiRequest<T>(endpoint, {
        ...options,
        headers: replayHeaders,
        _retryCount: retryCount + 1,
        correlationId,
        generation: requestGeneration,
      });
    }

    // Rate Limiting (429)
    if (response.status === 429) {
      const retryAfterHeader = response.headers.get('Retry-After');
      let retryAfterSeconds: number | undefined;
      if (retryAfterHeader) {
        const parsed = parseInt(retryAfterHeader, 10);
        if (!isNaN(parsed) && parsed > 0) {
          retryAfterSeconds = parsed;
        }
      }
      throw new HttpError(
        429,
        `Rate limit exceeded (429). Retry-After: ${retryAfterHeader || 'unknown'}`,
        retryAfterSeconds
      );
    }

    // Handle error responses under timeout protection (throw HttpError without triggering onNetworkOffline)
    if (!response.ok) {
      let errorDetail = `HTTP ${response.status} ${response.statusText}`;
      let errorBody: Record<string, unknown> | undefined;
      try {
        const errJson = await response.json();
        if (errJson && typeof errJson === 'object') {
          errorBody = errJson as Record<string, unknown>;
          if (typeof errorBody.message === 'string' && errorBody.message) {
            errorDetail = errorBody.message;
          }
        }
      } catch {}
      throw new HttpError(response.status, errorDetail, undefined, errorBody);
    }

    // Read response body under active timeout and abort controller protection!
    const text = await response.text();

    // Check session generation again after body has arrived!
    if (requestGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Request discarded: session generation expired');
    }

    if (!text || text.trim().length === 0) {
      return {} as T;
    }

    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  } catch (error: unknown) {
    if (requestGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Request discarded: session generation expired');
    }

    // CRITICAL: Do NOT emit onNetworkOffline for business HTTP status errors!
    // Server responded with an HTTP status code; the network connection is ONLINE.
    if (error instanceof HttpError || (error as { isHttpError?: boolean })?.isHttpError) {
      throw error;
    }

    const err = error instanceof Error ? error : new Error('Network request failed');
    if (!err.message.includes('session generation expired')) {
      listeners.onNetworkOffline?.(err);
    }
    throw err;
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    if (externalAbortListener && options.signal) {
      options.signal.removeEventListener('abort', externalAbortListener);
    }
    inFlightAbortControllers.delete(controller);
  }
}
