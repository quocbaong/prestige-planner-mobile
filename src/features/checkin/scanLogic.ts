/**
 * Pure QR Scan Deduplication & Result Mapping Logic (M5, M6)
 */

import { HttpError } from '../../services/apiClient';
import { formatTimeWithTimezone } from '../../utils/eventHelpers';
import type { CheckInApiError, CheckInResult } from './types';

export const SCAN_DEDUP_WINDOW_MS = 3_000;
const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

export interface LastScan {
  data: string;
  atMs: number;
}

export type ScanResultTone = 'green' | 'yellow' | 'red';

export interface ScanMappedResult {
  tone: ScanResultTone;
  title: string;
  detail: string;
}

/**
 * Determines whether a barcode scan event should be ignored.
 * Ignores empty payloads, scans while locked, or identical payloads seen < 3 s ago.
 */
export function shouldIgnore(
  data: string,
  last: LastScan | null | undefined,
  nowMs = Date.now(),
  locked = false
): boolean {
  if (locked) {
    return true;
  }
  if (!data || data.trim().length === 0) {
    return true;
  }
  if (last && last.data === data && nowMs - last.atMs < SCAN_DEDUP_WINDOW_MS) {
    return true;
  }
  return false;
}

type ErrorLike = Partial<CheckInApiError> & { message?: string };

function isErrorLike(input: unknown): input is ErrorLike {
  if (input instanceof Error || input instanceof HttpError) {
    return true;
  }
  if (typeof input === 'object' && input !== null) {
    const record = input as Record<string, unknown>;
    if (typeof record.code === 'string' || record.isHttpError === true) {
      return true;
    }
  }
  return false;
}

function formatWindowDetail(
  opensAt: string | undefined,
  closesAt: string | undefined,
  timeZone: string
): string {
  const opens = opensAt ? formatTimeWithTimezone(opensAt, timeZone) : '';
  const closes = closesAt ? formatTimeWithTimezone(closesAt, timeZone) : '';

  if (opens && closes) {
    return `Khung giờ: ${opens} – ${closes}`;
  }
  if (opens) {
    return `Mở check-in lúc ${opens}`;
  }
  if (closes) {
    return `Đã đóng lúc ${closes}`;
  }
  return 'Hiện tại ngoài khung giờ check-in.';
}

/**
 * Maps a check-in API response or error into a UI result card state.
 */
export function mapResult(
  input: CheckInResult | ErrorLike | unknown,
  timeZone = DEFAULT_TIMEZONE
): ScanMappedResult {
  if (!isErrorLike(input) && typeof input === 'object' && input !== null) {
    const res = input as Partial<CheckInResult>;
    if ('holderName' in res || 'ticketCode' in res || 'ticketId' in res) {
      const detail = [res.holderName, res.ticketTypeName].filter(Boolean).join(' • ');
      return {
        tone: 'green',
        title: 'Mời vào',
        detail: detail || 'Check-in thành công',
      };
    }
  }

  const err = (isErrorLike(input) ? input : {}) as ErrorLike;
  const code = typeof err.code === 'string' ? err.code : '';

  switch (code) {
    case 'TICKET_ALREADY_CHECKED_IN': {
      const checkedInTime = err.checkedInAt
        ? formatTimeWithTimezone(err.checkedInAt, timeZone)
        : '';
      return {
        tone: 'yellow',
        title: checkedInTime ? `Đã check-in lúc ${checkedInTime}` : 'Đã check-in trước đó',
        detail: 'Vé đã được sử dụng trước đó.',
      };
    }
    case 'QR_INVALID':
    case 'TICKET_NOT_VALID':
      return {
        tone: 'red',
        title: 'Vé không hợp lệ',
        detail: 'Mã QR hoặc vé không hợp lệ cho sự kiện này.',
      };
    case 'QR_EXPIRED':
      return {
        tone: 'red',
        title: 'Mã QR đã hết hạn',
        detail: 'Vui lòng yêu cầu khách mở lại mã QR mới nhất.',
      };
    case 'CHECKIN_NOT_OPEN':
    case 'CHECKIN_CLOSED':
      return {
        tone: 'red',
        title: 'Ngoài giờ check-in',
        detail: formatWindowDetail(err.opensAt, err.closesAt, timeZone),
      };
    case 'EVENT_CANCELLED':
      return {
        tone: 'red',
        title: 'Sự kiện đã huỷ',
        detail: 'Sự kiện này đã bị huỷ, không thể soát vé.',
      };
    case 'EVENT_ONLINE':
      return {
        tone: 'red',
        title: 'Sự kiện trực tuyến',
        detail: 'Sự kiện trực tuyến không hỗ trợ quét QR tại cổng.',
      };
    default:
      return {
        tone: 'red',
        title: 'Không thể soát vé',
        detail:
          typeof err.message === 'string' && err.message.trim().length > 0
            ? err.message
            : 'Đã xảy ra lỗi khi kiểm tra vé.',
      };
  }
}
