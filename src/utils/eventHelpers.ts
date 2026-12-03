/**
 * Event Domain Helper Functions
 * Shared across Home Feed, Search, Event Detail, Booking Modal, and Test Suites.
 */

import { TicketTypeProjection, EventDetailDTO } from '../types/events';
import { TicketStub } from '../types/domain';
import { GATEWAY_ORIGIN } from '../config/gateway';

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '10.0.2.2']);

/**
 * Resolves an event media URL (banner or thumbnail) to an absolute URL reachable by the mobile app.
 * - If the URL is relative (e.g. /api/v1/events/media/...), prepends GATEWAY_ORIGIN.
 * - If the URL points to localhost, 127.0.0.1 or 10.0.2.2 (saved from local web dev), redirects host to GATEWAY_ORIGIN.
 * - If the URL is an external absolute URL (e.g. CDN/S3), preserves it.
 */
export function resolveEventImageUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  try {
    if (trimmed.startsWith('/')) {
      return new URL(trimmed, GATEWAY_ORIGIN).toString();
    }

    const parsed = new URL(trimmed);
    if (LOCALHOST_NAMES.has(parsed.hostname)) {
      const gatewayUrl = new URL(GATEWAY_ORIGIN);
      parsed.protocol = gatewayUrl.protocol;
      parsed.hostname = gatewayUrl.hostname;
      parsed.port = gatewayUrl.port;
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    try {
      const pathWithSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
      return new URL(pathWithSlash, GATEWAY_ORIGIN).toString();
    } catch {
      return undefined;
    }
  }
}

/**
 * Evaluates whether a ticket tier is currently available for purchase.
 * Enforces:
 * 1. Active state (isActive)
 * 2. Inventory quota (soldQuantity < totalQuantity)
 * 3. Sale window opening (saleStartDate <= now)
 * 4. Sale window closing (saleEndDate >= now)
 */
export function isTicketTierAvailable(tier: TicketTypeProjection, now = Date.now()): boolean {
  if (!tier.isActive) return false;
  if (tier.soldQuantity >= tier.totalQuantity) return false;

  if (tier.saleStartDate) {
    const startMs = new Date(tier.saleStartDate).getTime();
    if (!Number.isNaN(startMs) && startMs > now) {
      return false;
    }
  }

  if (tier.saleEndDate) {
    const endMs = new Date(tier.saleEndDate).getTime();
    if (!Number.isNaN(endMs) && endMs < now) {
      return false;
    }
  }

  return true;
}

/**
 * Returns detailed availability status and friendly label for a ticket tier.
 */
export function getTicketTierStatus(
  tier: TicketTypeProjection,
  now = Date.now(),
  timeZone = 'Asia/Ho_Chi_Minh'
): { isAvailable: boolean; label: string } {
  if (!tier.isActive) {
    return { isAvailable: false, label: 'Tạm dừng bán' };
  }

  if (tier.soldQuantity >= tier.totalQuantity) {
    return { isAvailable: false, label: 'Đã hết vé' };
  }

  if (tier.saleStartDate) {
    const startMs = new Date(tier.saleStartDate).getTime();
    if (!Number.isNaN(startMs) && startMs > now) {
      const dateStr = formatDateWithTimezone(tier.saleStartDate, timeZone);
      return { isAvailable: false, label: `Mở bán từ ${dateStr}` };
    }
  }

  if (tier.saleEndDate) {
    const endMs = new Date(tier.saleEndDate).getTime();
    if (!Number.isNaN(endMs) && endMs < now) {
      return { isAvailable: false, label: 'Đã hết hạn bán' };
    }
  }

  return { isAvailable: true, label: 'Đang mở bán' };
}

/**
 * Checks whether an event is hosted online (virtual/streaming) rather than in-person.
 */
export function isOnlineEvent(event?: EventDetailDTO | null): boolean {
  if (!event) return false;
  const anyEvent = event as unknown as Record<string, unknown>;
  const format = typeof anyEvent.eventFormat === 'string' ? anyEvent.eventFormat.toUpperCase() : '';
  const venue = (event.venue || '').toLowerCase();
  const city = (event.city || '').toLowerCase();
  const address = (event.address || '').toLowerCase();
  const category = (event.category || '').toUpperCase();

  return (
    anyEvent.isOnline === true ||
    format === 'ONLINE' ||
    category === 'ONLINE' ||
    venue.includes('trực tuyến') ||
    venue.includes('online') ||
    city === 'online' ||
    address.includes('trực tuyến')
  );
}

/**
 * Formats an event's display location, falling back cleanly for ONLINE events
 * whose venue/address/city columns are null.
 */
export function formatEventLocation(
  // List items (EventSummaryDTO) carry no address; only the detail view has one.
  event?: (Pick<EventDetailDTO, 'venue' | 'city' | 'category'> & { address?: string | null }) | null,
  fallback = 'Đang cập nhật địa điểm'
): string {
  if (!event) return fallback;
  if (isOnlineEvent(event as EventDetailDTO)) {
    return 'Trực tuyến (Online)';
  }
  return event.venue || event.city || event.address || fallback;
}

/**
 * Evaluates overall event booking feasibility and CTA button label.
 * Checks sales active flag, event terminal status, registration deadline, and tier inventory/windows.
 */
export function checkEventBookingFeasibility(
  event: EventDetailDTO,
  now = Date.now()
): { canBuy: boolean; label: string } {
  // Terminal statuses first: a finished or cancelled Event also has sales off, and "paused" would
  // wrongly suggest it may reopen.
  if (event.status === 'COMPLETED') {
    return { canBuy: false, label: 'Sự kiện đã kết thúc' };
  }

  if (event.status === 'CANCELLED') {
    return { canBuy: false, label: 'Sự kiện đã hủy' };
  }

  if (!event.isSalesActive) {
    return { canBuy: false, label: 'Tạm dừng bán vé' };
  }

  if (event.status === 'SOLD_OUT') {
    return { canBuy: false, label: 'Đã hết vé' };
  }

  if (event.registrationDeadline) {
    const deadlineMs = new Date(event.registrationDeadline).getTime();
    if (!Number.isNaN(deadlineMs) && deadlineMs < now) {
      return { canBuy: false, label: 'Hết hạn đăng ký' };
    }
  }

  const tiers = event.ticketTypes || [];
  if (tiers.length === 0) {
    return { canBuy: false, label: 'Chưa có hạng vé' };
  }

  const availableTiers = tiers.filter((t) => isTicketTierAvailable(t, now));
  if (availableTiers.length > 0) {
    return { canBuy: true, label: 'Mua vé ngay' };
  }

  // All tiers are unavailable; determine the primary blocker
  const allFutureSales = tiers.every(
    (t) => t.isActive && t.saleStartDate && new Date(t.saleStartDate).getTime() > now
  );
  if (allFutureSales) {
    return { canBuy: false, label: 'Chưa đến đợt mở bán' };
  }

  const allExpiredSales = tiers.every(
    (t) => t.saleEndDate && new Date(t.saleEndDate).getTime() < now
  );
  if (allExpiredSales) {
    return { canBuy: false, label: 'Đã hết hạn bán vé' };
  }

  return { canBuy: false, label: 'Đã hết vé' };
}

/**
 * Formats price into VND string.
 * Explicitly guards against undefined/null assuming "Miễn phí".
 */
export function formatPrice(price?: number): string {
  if (price === 0) return 'Miễn phí';
  if (price === undefined || price === null) return 'Xem giá vé';
  return `${price.toLocaleString('vi-VN')} đ`;
}

/**
 * Computes lowest starting price for an event given its ticket tiers and current time.
 */
export function getLowestPrice(ticketTypes?: TicketTypeProjection[], now = Date.now()): string {
  if (!ticketTypes || ticketTypes.length === 0) return 'Xem giá vé';

  const availableTiers = ticketTypes.filter((t) => isTicketTierAvailable(t, now));
  if (availableTiers.length === 0) {
    const allFuture = ticketTypes.every(
      (t) => t.isActive && t.saleStartDate && new Date(t.saleStartDate).getTime() > now
    );
    if (allFuture) return 'Chưa mở bán';
    return 'Tạm hết vé';
  }

  const prices = availableTiers.map((t) => t.price);
  const min = Math.min(...prices);
  return min === 0 ? 'Miễn phí' : `Từ ${min.toLocaleString('vi-VN')} đ`;
}

/**
 * Formats ISO Instant into HH:mm according to the event's IANA timezone.
 */
export function formatTimeWithTimezone(
  isoString?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return isoString;
  }
}

/**
 * Formats ISO Instant into DD/MM/YYYY according to the event's IANA timezone.
 */
export function formatDateWithTimezone(
  isoString?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch {
    return isoString;
  }
}

/**
 * Formats date range according to the event's IANA timezone.
 */
export function formatDateRangeWithTimezone(
  start?: string,
  end?: string,
  timeZone = 'Asia/Ho_Chi_Minh'
): string {
  if (!start) return '';
  try {
    const startStr = formatDateWithTimezone(start, timeZone);
    const timeStr = formatTimeWithTimezone(start, timeZone);
    if (!end) return `${timeStr} • ${startStr}`;
    const endStr = formatDateWithTimezone(end, timeZone);
    return startStr === endStr ? `${timeStr} • ${startStr}` : `${startStr} - ${endStr}`;
  } catch {
    return start;
  }
}

/**
 * Filters cached ticket stubs for Quick Ticket Widget:
 * Must be ACTIVE, within 3 days in the future (0 <= diffMs <= 3 days).
 * Sorts closest first. Returns null if none match.
 */
export function findUpcomingTicketStub(
  ticketStubs?: TicketStub[],
  now = Date.now()
): TicketStub | null {
  if (!ticketStubs || ticketStubs.length === 0) return null;

  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  const eligible = ticketStubs.filter((t) => {
    if (t.status !== 'ACTIVE' || !t.eventDate) return false;
    const startMs = new Date(t.eventDate).getTime();
    if (Number.isNaN(startMs)) return false;
    const diffMs = startMs - now;
    return diffMs >= 0 && diffMs <= THREE_DAYS_MS;
  });

  if (eligible.length === 0) return null;

  eligible.sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
  return eligible[0];
}

/**
 * Evaluates whether a paginated response should be accepted or discarded.
 * Guards against race conditions when user switches filters or queries during an in-flight request.
 */
export function shouldAcceptPaginationResponse(
  currentRequestId: number,
  requestIdAtStart: number,
  currentCategory: string,
  categoryAtStart: string,
  currentSearch: string,
  searchAtStart: string
): boolean {
  if (currentRequestId !== requestIdAtStart) return false;
  if (currentCategory !== categoryAtStart) return false;
  if (currentSearch !== searchAtStart) return false;
  return true;
}

/**
 * Merges new paginated items with existing items, deduplicating by unique ID.
 */
export function mergePaginationItems<T extends { id: string }>(
  existingItems: T[],
  newItems: T[]
): T[] {
  const existingIds = new Set(existingItems.map((e) => e.id));
  const deduplicated = newItems.filter((e) => !existingIds.has(e.id));
  return [...existingItems, ...deduplicated];
}

