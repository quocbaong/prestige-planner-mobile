/**
 * Pure state helpers for CheckinQrScreen.
 * Handles dynamic QR payload gating, refresh timing, 409/403 error mapping,
 * transfer lock formatting, and real-time socket check-in transitions.
 */

import { TicketStub } from '../../types/domain';
import { formatTimeWithTimezone } from '../../utils/eventHelpers';

export interface TicketCheckedInSocketEvent {
  ticketId?: string;
  eventId?: string;
  checkedInAt?: string;
}

export type DynamicQrErrorKind =
  | 'TRANSFERRED'
  | 'ALREADY_CHECKED_IN'
  | 'NOT_VALID'
  | 'FORBIDDEN'
  | 'TRANSIENT';

export interface DynamicQrErrorResolution {
  kind: DynamicQrErrorKind;
  message: string;
  checkedInAt?: string;
  stopRefreshing: boolean;
}

export interface RefreshSchedule {
  expiresAtMs: number;
  ttlSec: number;
  delayMs: number;
}

interface ErrorLike {
  status?: number;
  isHttpError?: boolean;
  name?: string;
  code?: string;
  message?: string;
  checkedInAt?: string;
  lockedFrom?: string;
}

export const OFFLINE_RETRY_DELAY_MS = 10_000;

/**
 * How long a code may stay on screen past its expiresAt while the next one is fetched. The
 * server still accepts the previous step for its first 10 s (D7), so 8 s keeps a margin; after
 * that the code is cleared rather than shown when the scanner would reject it.
 */
export const STALE_QR_GRACE_MS = 8_000;

export const TRANSFERRED_TICKET_MESSAGE =
  'Vé đã chuyển cho người khác — mã QR chỉ hiện trên máy người nhận';

/**
 * Returns true when an error represents a network failure (no HTTP response received),
 * as opposed to an HTTP 4xx/5xx server response, explicit abort, or session invalidation.
 */
export function isNetworkFailureError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as ErrorLike;
  if (err.isHttpError === true) {
    return false;
  }
  if (typeof err.status === 'number' && err.status > 0) {
    return false;
  }
  if (err.name === 'AbortError') {
    return false;
  }
  if (typeof err.message === 'string' && err.message.includes('session generation expired')) {
    return false;
  }
  return true;
}

/**
 * Formats an ISO-8601 timestamp into HH:mm in the event timezone (default Asia/Ho_Chi_Minh).
 */
export function formatCheckedInTime(
  isoString?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  if (!isoString) return '';
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return '';
  return formatTimeWithTimezone(isoString, timeZone);
}

/**
 * Formats the checked-in status label as 'Đã check-in lúc HH:mm' when timestamp is available.
 */
export function formatCheckedInLabel(
  checkedInAt?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  const hhmm = formatCheckedInTime(checkedInAt, timeZone);
  return hhmm ? `Đã check-in lúc ${hhmm}` : 'Đã check-in';
}

/**
 * Maps 409 TRANSFER_LOCKED (lockedFrom) to 'Đã khoá chuyển nhượng từ HH:mm'.
 */
export function formatTransferLockedMessage(
  lockedFrom?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  const hhmm = formatCheckedInTime(lockedFrom, timeZone);
  return hhmm ? `Đã khoá chuyển nhượng từ ${hhmm}` : 'Đã khoá chuyển nhượng';
}

/**
 * Maps errors from GET /tickets/{ticketId}/dynamic-qr into UI state transitions.
 */
export function mapDynamicQrError(error: unknown): DynamicQrErrorResolution {
  const err = (error ?? {}) as ErrorLike;
  const code = typeof err.code === 'string' ? err.code.toUpperCase() : '';
  const status = typeof err.status === 'number' ? err.status : undefined;

  if (code === 'TICKET_TRANSFERRED') {
    return {
      kind: 'TRANSFERRED',
      message: TRANSFERRED_TICKET_MESSAGE,
      stopRefreshing: true,
    };
  }

  if (code === 'TICKET_ALREADY_CHECKED_IN') {
    return {
      kind: 'ALREADY_CHECKED_IN',
      message: formatCheckedInLabel(err.checkedInAt),
      checkedInAt: err.checkedInAt,
      stopRefreshing: true,
    };
  }

  if (code === 'TICKET_NOT_VALID') {
    return {
      kind: 'NOT_VALID',
      message: 'Vé không hợp lệ hoặc đã bị hủy.',
      stopRefreshing: true,
    };
  }

  if (status === 403) {
    return {
      kind: 'FORBIDDEN',
      message: 'Bạn không có quyền truy cập mã QR của vé này.',
      stopRefreshing: true,
    };
  }

  return {
    kind: 'TRANSIENT',
    message:
      error instanceof Error && error.message
        ? error.message
        : 'Không thể làm mới mã QR.',
    stopRefreshing: false,
  };
}

export const AFTER_EXPIRY_MARGIN_MS = 1_000;
export const REFRESH_JITTER_MAX_MS = 3_500;

/**
 * Computes expiry timestamp, TTL seconds, and next refresh delay from server-provided expiresAt/ttlSeconds.
 * Never uses a hardcoded refresh interval constant.
 */
export function computeRefreshDelayMs(
  expiresAt?: string,
  ttlSeconds?: number,
  nowMs: number = Date.now(),
  random: () => number = Math.random
): RefreshSchedule | null {
  // Anchor the server TTL to the phone clock so countdown and refresh share one deadline.
  if (typeof ttlSeconds === 'number' && Number.isFinite(ttlSeconds) && ttlSeconds > 0) {
    return computeResumeRefreshSchedule(nowMs + ttlSeconds * 1000, nowMs, random);
  }

  const parsedExpiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  return computeResumeRefreshSchedule(parsedExpiresMs, nowMs, random);
}

/** Recompute the remaining time without restarting the original TTL. */
export function computeResumeRefreshSchedule(
  expiresAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  random: () => number = Math.random
): RefreshSchedule | null {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs) {
    return null;
  }

  const remainingMs = expiresAtMs - nowMs;
  const ttlSec = Math.max(0, Math.ceil(remainingMs / 1000));
  if (ttlSec <= 0) {
    return null;
  }

  // The server can issue the next code only after the current step ends.
  // Spread requests across the grace window without changing the displayed countdown.
  const unit = Math.min(1, Math.max(0, random() || 0));
  const jitterMs = Math.round(unit * REFRESH_JITTER_MAX_MS);
  const delayMs = Math.max(1000, Math.round(remainingMs + AFTER_EXPIRY_MARGIN_MS + jitterMs));
  return { expiresAtMs, ttlSec, delayMs };
}

/**
 * Applies a 'ticket:checked-in' socket event to the current ticket state if ticketId matches.
 */
export function applyTicketCheckedInEvent(
  currentTicket: TicketStub | null,
  currentTicketId: string,
  event: TicketCheckedInSocketEvent
): { matched: boolean; nextTicket: TicketStub | null; checkedInAt?: string } {
  if (!currentTicketId || !event?.ticketId || event.ticketId !== currentTicketId) {
    return {
      matched: false,
      nextTicket: currentTicket,
    };
  }

  return {
    matched: true,
    nextTicket: currentTicket ? { ...currentTicket, status: 'USED' } : null,
    checkedInAt: event.checkedInAt,
  };
}

/**
 * Resolves the effective QR payload to render.
 * Enforces D5 & Q1: online + ACTIVE + valid server PPQ1 payload only; never static/cached qrToken, never offline.
 */
export function resolveEffectiveQrPayload(params: {
  ticket: TicketStub | null;
  isOffline: boolean;
  dynamicPayload: string | null;
  isDynamicExpired: boolean;
}): string | null {
  const { ticket, isOffline, dynamicPayload, isDynamicExpired } = params;
  if (!ticket) return null;
  if (isOffline) return null;
  if (ticket.status !== 'ACTIVE') return null;
  if (isDynamicExpired || !dynamicPayload) return null;
  return dynamicPayload;
}
