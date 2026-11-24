/**
 * Ticket & Wallet Service for Prestige Planner Mobile (Milestone 4)
 * Handles:
 * - Fetching attendee registrations and orders from API Gateway (/api/v1/attendee/registrations)
 * - Safe offline ticket caching with hardware-encrypted credentials (SecureStore) and metadata in AsyncStorage
 * - Safe Offline Pass fallback strictly on real network drop (never on 403/5xx errors)
 * - Session lock and generation checks to prevent revived stale cache writes after logout
 * - Release 2 Dynamic QR retrieval (/api/v1/tickets/{id}/dynamic-qr)
 */

import { apiRequest, HttpError, getCurrentSessionGeneration } from './apiClient';
import { GATEWAY_BASE_URL } from '../config/gateway';
import { HTTP_HEADERS } from '../constants/headers';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { getAccessToken } from './storage/tokenStorage';
import { RegistrationDetailResponse, DynamicQrResponse } from '../types/backendDtos';
import { UIOrder, TicketStub } from '../types/domain';
import { mapRegistrationToUIOrder, mapUIOrderToTicketStubs } from './adapters/orderAdapter';
import {
  getActiveAccountId,
  getAccountCache,
  saveAccountCache,
} from './storage/cacheStorage';
import { runWithStorageLock } from './storage/sessionStorage';
import {
  saveSecureTicketTokens,
  getSecureTicketTokens,
  getSecureTicketToken,
} from './storage/secureTicketStorage';

export class TicketConflictError extends HttpError {
  readonly code?: string;
  readonly checkedInAt?: string;
  readonly lockedFrom?: string;

  constructor(
    status: number,
    message: string,
    code?: string,
    checkedInAt?: string,
    lockedFrom?: string
  ) {
    super(status, message);
    this.name = 'TicketConflictError';
    this.code = code;
    this.checkedInAt = checkedInAt;
    this.lockedFrom = lockedFrom;
    Object.setPrototypeOf(this, TicketConflictError.prototype);
  }
}

export interface MyTicketsResult {
  orders: UIOrder[];
  ticketStubs: TicketStub[];
  isOffline: boolean;
  lastSyncedAt?: string;
  error?: string;
  errorType?: 'FORBIDDEN' | 'SERVER_ERROR' | 'NETWORK_ERROR';
}

export interface VerifyTicketResult {
  ticket: TicketStub | null;
  isOffline: boolean;
  error?: string;
  errorType?: 'FORBIDDEN' | 'SERVER_ERROR' | 'NETWORK_ERROR' | 'NOT_FOUND';
}

export interface TransferTicketRequest {
  recipientEmail: string;
  recipientName?: string;
  senderName?: string;
  eventTitle?: string;
  venue?: string;
  address?: string;
  startDate?: string;
  seatNumber?: string;
  eventId?: string;
  isOnline?: boolean;
}

export interface TicketTransferResponse {
  id: string;
  ticketCode: string;
  ticketTypeName?: string;
  ticketPrice?: number;
  status?: string;
  checkedInAt?: string;
  holderName?: string;
  holderEmail?: string;
}

function toTicketConflictError(err: HttpError): TicketConflictError {
  if (err instanceof TicketConflictError) {
    return err;
  }
  const body = err.body;
  return new TicketConflictError(
    err.status,
    err.message,
    err.code,
    typeof body?.checkedInAt === 'string' ? body.checkedInAt : undefined,
    typeof body?.lockedFrom === 'string' ? body.lockedFrom : undefined
  );
}

export const ticketService = {
  /**
   * Fetches attendee registrations and transforms them into UIOrders and TicketStubs.
   * On success: Caches ticket stubs for offline access with credentials encrypted in SecureStore.
   * On network drop: Falls back gracefully to Safe Offline Pass stubs from cache.
   * On 403/5xx: Reports error directly without falling back to offline cache.
   */
  async getMyTickets(options: { accountId?: string; signal?: AbortSignal } = {}): Promise<MyTicketsResult> {
    const requestGeneration = getCurrentSessionGeneration();
    const accountId = options.accountId || (await getActiveAccountId()) || 'anonymous';

    try {
      const dtos = await apiRequest<RegistrationDetailResponse[]>(
        API_ENDPOINTS.REGISTRATIONS.MY_REGISTRATIONS,
        { signal: options.signal, generation: requestGeneration }
      );

      // Check session generation after network response arrives
      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Ticket request discarded: session invalidated by logout');
      }

      const registrations = Array.isArray(dtos) ? dtos : [];
      const orders: UIOrder[] = registrations.map((dto) => mapRegistrationToUIOrder(dto, null));

      // Flatten ticket stubs across all orders
      const nowIso = new Date().toISOString();
      const allStubs: TicketStub[] = [];
      const secureTokensMap: Record<string, string> = {};

      for (let i = 0; i < registrations.length; i++) {
        const dto = registrations[i];
        const order = orders[i];
        const attendeeName = dto.attendeeName || 'Khách mời tham dự';
        const stubs = mapUIOrderToTicketStubs(order, attendeeName, nowIso).map((s) => ({
          ...s,
          isOfflineSnapshot: false,
        }));
        allStubs.push(...stubs);

        // Collect raw credentials for hardware-encrypted SecureStore
        dto.tickets?.forEach((t) => {
          if (t.id && t.qrCodeToken) {
            secureTokensMap[t.id] = t.qrCodeToken;
          }
        });
      }

      // Persist to safe offline cache protected by storage lock & session generation check
      if (accountId && accountId !== 'anonymous') {
        await runWithStorageLock(async () => {
          // Verify generation and active account before and during storage write
          if (requestGeneration !== getCurrentSessionGeneration()) return;
          const currentActive = await getActiveAccountId();
          if (currentActive !== accountId) return;

          // 1. Save sanitized metadata in AsyncStorage (qrToken stripped inside saveAccountCache)
          await saveAccountCache(accountId, { ticketStubs: allStubs });

          // 2. Save raw credentials encrypted in SecureStore
          if (Object.keys(secureTokensMap).length > 0) {
            await saveSecureTicketTokens(accountId, secureTokensMap);
          }
        });
      }

      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Ticket response discarded: session invalidated by logout');
      }

      return {
        orders,
        ticketStubs: allStubs,
        isOffline: false,
        lastSyncedAt: nowIso,
      };
    } catch (err: unknown) {
      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Ticket request cancelled: session invalidated by logout');
      }

      // If it is an explicit abort, re-throw
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }

      // HTTP 401 Unauthorized: Session expired, rethrow so AuthContext redirects to login
      if (err instanceof HttpError && err.status === 401) {
        throw err;
      }

      // HTTP 403 Forbidden: Permission/role violation - DO NOT fallback to offline cache!
      if (err instanceof HttpError && err.status === 403) {
        return {
          orders: [],
          ticketStubs: [],
          isOffline: false,
          errorType: 'FORBIDDEN',
          error: 'Tài khoản không có quyền truy cập ví vé người tham dự.',
        };
      }

      // HTTP 5xx Server Error: Backend fault - DO NOT fallback to offline cache!
      if (err instanceof HttpError && err.status >= 500) {
        return {
          orders: [],
          ticketStubs: [],
          isOffline: false,
          errorType: 'SERVER_ERROR',
          error: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
        };
      }

      // Real Network Drop or Timeout: Attempt Safe Offline Pass recovery from cached partition
      if (accountId && accountId !== 'anonymous') {
        const cached = await getAccountCache(accountId);
        if (cached && cached.ticketStubs && cached.ticketStubs.length > 0) {
          // Re-attach encrypted credentials from SecureStore
          const secureTokens = await getSecureTicketTokens(accountId);
          const stubsWithTokens = cached.ticketStubs.map((stub) => ({
            ...stub,
            qrToken: secureTokens[stub.ticketId] || undefined,
            isOfflineSnapshot: true,
          }));

          return {
            orders: [],
            ticketStubs: stubsWithTokens,
            isOffline: true,
            lastSyncedAt: cached.lastSyncedAt,
          };
        }
      }

      // If network failed and no offline cache exists, report network error
      const msg = err instanceof Error ? err.message : 'Không thể kết nối đến máy chủ.';
      return {
        orders: [],
        ticketStubs: [],
        isOffline: true,
        errorType: 'NETWORK_ERROR',
        error: msg,
      };
    }
  },

  /**
   * Retrieves a verified ticket stub from cache or memory, populated with secure credential.
   */
  async getTicketStub(ticketId: string, accountId?: string): Promise<TicketStub | null> {
    const accId = accountId || (await getActiveAccountId());
    if (accId) {
      const cached = await getAccountCache(accId);
      if (cached && cached.ticketStubs) {
        const found = cached.ticketStubs.find((t) => t.ticketId === ticketId);
        if (found) {
          const secureToken = await getSecureTicketToken(accId, ticketId);
          return {
            ...found,
            qrToken: secureToken || found.qrToken,
          };
        }
      }
    }
    return null;
  },

  /**
   * Verifies ticket status and ownership against backend.
   * If online: Fetches fresh registrations, returning the verified ticket stub with latest status.
   * If network drops: Falls back to cached snapshot with isOffline: true (unverified state).
   * If 403 / 500: Reports error directly without falling back to stale cache.
   */
  async verifyTicketOnline(
    ticketId: string,
    options: { signal?: AbortSignal } = {}
  ): Promise<VerifyTicketResult> {
    const accountId = (await getActiveAccountId()) || 'anonymous';
    const myTicketsRes = await this.getMyTickets({ accountId, signal: options.signal });

    if (!myTicketsRes.isOffline && !myTicketsRes.error) {
      // Successfully fetched online from backend
      const found = myTicketsRes.ticketStubs.find((t) => t.ticketId === ticketId);
      if (found) {
        return {
          ticket: found,
          isOffline: false,
        };
      }
      return {
        ticket: null,
        isOffline: false,
        error: 'Không tìm thấy vé hoặc bạn không có quyền truy cập vé này.',
        errorType: 'NOT_FOUND',
      };
    }

    // If HTTP error (403 or 500): DO NOT fallback to cache
    if (myTicketsRes.errorType === 'FORBIDDEN' || myTicketsRes.errorType === 'SERVER_ERROR') {
      return {
        ticket: null,
        isOffline: false,
        error: myTicketsRes.error,
        errorType: myTicketsRes.errorType,
      };
    }

    // Real Network Failure / Offline: Fall back to Safe Offline Pass snapshot
    const cachedStub = await this.getTicketStub(ticketId, accountId);
    if (cachedStub) {
      return {
        ticket: {
          ...cachedStub,
          isOfflineSnapshot: true,
        },
        isOffline: true,
      };
    }

    return {
      ticket: null,
      isOffline: true,
      error: 'Không thể kết nối đến máy chủ và không có bản lưu vé ngoại tuyến.',
      errorType: 'NETWORK_ERROR',
    };
  },

  /**
   * Release 2 Target: Calls GET /api/v1/tickets/{id}/dynamic-qr
   * Retrieves rotating PPQ1 QR payload with server-dictated TTL/expiresAt.
   * Preserves machine-readable conflict codes (e.g. TICKET_TRANSFERRED, TICKET_ALREADY_CHECKED_IN).
   * Never persists dynamic QR payload to AsyncStorage or SecureStore.
   */
  async getDynamicQr(ticketId: string, signal?: AbortSignal): Promise<DynamicQrResponse> {
    const requestGeneration = getCurrentSessionGeneration();
    const endpoint = API_ENDPOINTS.TARGET_6B.DYNAMIC_QR(ticketId);
    const fullUrl = `${GATEWAY_BASE_URL}${endpoint}`;
    const token = await getAccessToken();

    const headers: Record<string, string> = {
      [HTTP_HEADERS.CLIENT_PLATFORM]: HTTP_HEADERS.CLIENT_PLATFORM_MOBILE,
      [HTTP_HEADERS.CONTENT_TYPE]: HTTP_HEADERS.APPLICATION_JSON,
    };
    if (token) {
      headers[HTTP_HEADERS.AUTHORIZATION] = `${HTTP_HEADERS.BEARER_PREFIX}${token}`;
    }

    const response = await fetch(fullUrl, {
      method: 'GET',
      headers,
      signal,
    });

    if (requestGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Request discarded: session generation expired');
    }

    if (response.status === 401) {
      try {
        return await apiRequest<DynamicQrResponse>(endpoint, { signal, generation: requestGeneration });
      } catch (err: unknown) {
        if (err instanceof HttpError) {
          throw toTicketConflictError(err);
        }
        throw err;
      }
    }

    if (!response.ok) {
      let errJson: {
        code?: string;
        message?: string;
        checkedInAt?: string;
        lockedFrom?: string;
      } = {};
      try {
        errJson = (await response.json()) as typeof errJson;
      } catch {
        // ignore JSON parse failure
      }
      throw new TicketConflictError(
        response.status,
        errJson.message || `HTTP ${response.status} ${response.statusText}`,
        errJson.code,
        errJson.checkedInAt,
        errJson.lockedFrom
      );
    }

    return (await response.json()) as DynamicQrResponse;
  },

  /**
   * Transfers a ticket to another recipient via POST /api/v1/tickets/{ticketCode}/transfer.
   * The server emails the recipient a signed magic link.
   */
  async transferTicket(
    ticketCode: string,
    payload: TransferTicketRequest,
    signal?: AbortSignal
  ): Promise<TicketTransferResponse> {
    const body: Record<string, unknown> = {
      recipientEmail: payload.recipientEmail,
    };
    if (payload.recipientName) body.recipientName = payload.recipientName;
    if (payload.senderName) body.senderName = payload.senderName;
    if (payload.eventTitle) body.eventTitle = payload.eventTitle;
    if (payload.venue) body.venue = payload.venue;
    if (payload.address) body.address = payload.address;
    if (payload.startDate) body.startDate = payload.startDate;
    if (payload.seatNumber) body.seatNumber = payload.seatNumber;
    if (payload.eventId) body.eventId = payload.eventId;
    if (typeof payload.isOnline === 'boolean') body.isOnline = payload.isOnline;

    try {
      return await apiRequest<TicketTransferResponse>(
        API_ENDPOINTS.TARGET_6B.TRANSFER(ticketCode),
        {
          method: 'POST',
          body: JSON.stringify(body),
          signal,
        }
      );
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        throw toTicketConflictError(err);
      }
      throw err;
    }
  },

  /**
   * Revokes a pending ticket transfer via POST /api/v1/tickets/{ticketCode}/revoke-transfer.
   */
  async revokeTransfer(
    ticketCode: string,
    signal?: AbortSignal
  ): Promise<TicketTransferResponse> {
    try {
      return await apiRequest<TicketTransferResponse>(
        API_ENDPOINTS.TARGET_6B.REVOKE_TRANSFER(ticketCode),
        {
          method: 'POST',
          body: JSON.stringify({}),
          signal,
        }
      );
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        throw toTicketConflictError(err);
      }
      throw err;
    }
  },
};
