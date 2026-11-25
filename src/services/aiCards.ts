import { AiAnswerCard, AiCardRouteKey, AiCardType } from '../types/backendDtos';

export const MAX_AI_CARDS = 10;
export const MAX_CARD_TITLE_LENGTH = 255;
export const ROUTE_PARAM_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export type AiCardRoute =
  | { pathname: '/events/[id]'; params: { id: string } }
  | { pathname: '/tickets/[id]'; params: { id: string } }
  | { pathname: '/(tabs)/tickets' }
  | { pathname: '/orders/[id]'; params: { id: string } };

const EXPECTED_TYPE_BY_ROUTE_KEY: Record<AiCardRouteKey, AiCardType> = {
  EVENT_DETAILS: 'EVENT',
  MY_TICKETS: 'TICKET',
  ORDER_DETAILS: 'ORDER',
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidRouteParam(value: unknown): value is string {
  return typeof value === 'string' && ROUTE_PARAM_PATTERN.test(value);
}

function isAllowedRouteKey(value: unknown): value is AiCardRouteKey {
  return value === 'EVENT_DETAILS' || value === 'MY_TICKETS' || value === 'ORDER_DETAILS';
}

function isAllowedCardType(value: unknown): value is AiCardType {
  return value === 'EVENT' || value === 'ORDER' || value === 'TICKET';
}

/**
 * Validates and sanitizes server-built AI answer cards against the allowlist:
 * - At most 10 cards
 * - type in {EVENT, ORDER, TICKET} matching routeKey
 * - routeKey in {EVENT_DETAILS, MY_TICKETS, ORDER_DETAILS} (unknown dropped)
 * - routeParams IDs match ^[A-Za-z0-9-]{1,64}$ (never copies URLs or extra fields)
 * - title non-empty and <= 255 chars
 */
export function validateCards(raw: unknown): AiAnswerCard[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const valid: AiAnswerCard[] = [];

  for (const item of raw) {
    if (valid.length >= MAX_AI_CARDS) {
      break;
    }
    if (!isPlainObject(item)) {
      continue;
    }

    const { type, resourceId, title, status, asOf, routeKey, routeParams } = item;

    if (!isAllowedCardType(type) || !isAllowedRouteKey(routeKey)) {
      continue;
    }
    if (EXPECTED_TYPE_BY_ROUTE_KEY[routeKey] !== type) {
      continue;
    }
    if (!isNonEmptyString(resourceId) || !isNonEmptyString(status) || !isNonEmptyString(asOf)) {
      continue;
    }
    if (!isNonEmptyString(title) || title.length > MAX_CARD_TITLE_LENGTH) {
      continue;
    }
    if (!isPlainObject(routeParams)) {
      continue;
    }

    const cleanParams: AiAnswerCard['routeParams'] = {};

    if (routeKey === 'EVENT_DETAILS') {
      if (!isValidRouteParam(routeParams.eventId)) {
        continue;
      }
      cleanParams.eventId = routeParams.eventId;
    } else if (routeKey === 'ORDER_DETAILS') {
      if (!isValidRouteParam(routeParams.registrationId)) {
        continue;
      }
      cleanParams.registrationId = routeParams.registrationId;
    } else if (routeKey === 'MY_TICKETS') {
      if (routeParams.registrationId !== undefined) {
        if (!isValidRouteParam(routeParams.registrationId)) {
          continue;
        }
        cleanParams.registrationId = routeParams.registrationId;
      }
      if (routeParams.ticketId !== undefined) {
        if (!isValidRouteParam(routeParams.ticketId)) {
          continue;
        }
        cleanParams.ticketId = routeParams.ticketId;
      }
    }

    valid.push({
      type,
      resourceId,
      title,
      status,
      asOf,
      routeKey,
      routeParams: cleanParams,
    });
  }

  return valid;
}

/**
 * Maps a validated AI card to an allowlisted in-app Expo Router target.
 * Never reads or returns any URL from the payload.
 */
export function toRoute(card: AiAnswerCard): AiCardRoute | null {
  if (!card || !isAllowedRouteKey(card.routeKey)) {
    return null;
  }

  switch (card.routeKey) {
    case 'EVENT_DETAILS': {
      const eventId = card.routeParams?.eventId;
      return isValidRouteParam(eventId)
        ? { pathname: '/events/[id]', params: { id: eventId } }
        : null;
    }
    case 'MY_TICKETS': {
      const ticketId = card.routeParams?.ticketId;
      if (ticketId === undefined || ticketId === '') {
        return { pathname: '/(tabs)/tickets' };
      }
      return isValidRouteParam(ticketId)
        ? { pathname: '/tickets/[id]', params: { id: ticketId } }
        : null;
    }
    case 'ORDER_DETAILS': {
      const registrationId = card.routeParams?.registrationId;
      return isValidRouteParam(registrationId)
        ? { pathname: '/orders/[id]', params: { id: registrationId } }
        : null;
    }
    default:
      return null;
  }
}

/**
 * Formats card asOf ISO timestamp in vi-VN locale for display under "Cập nhật lúc".
 */
export function formatCardAsOfVi(asOf: string): string {
  const date = new Date(asOf);
  if (Number.isNaN(date.getTime())) {
    return asOf;
  }
  return date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const KIND_LABELS: Record<string, string> = { EVENT: 'Sự kiện', ORDER: 'Đơn hàng', TICKET: 'Vé' };

// Owner status codes (event/order/ticket services); same labels as web. PENDING differs per kind.
const STATUS_LABELS: Record<string, Record<string, string>> = {
  EVENT: {
    DRAFT: 'Bản nháp', PUBLISHED: 'Đã công bố', ON_SALE: 'Đang mở bán', SOLD_OUT: 'Hết vé',
    ONGOING: 'Đang diễn ra', COMPLETED: 'Đã kết thúc', CANCELLED: 'Đã huỷ',
  },
  ORDER: {
    PENDING: 'Chờ thanh toán', CONFIRMED: 'Đã xác nhận', CANCELLED: 'Đã huỷ',
    REFUNDED: 'Đã hoàn tiền',
  },
  TICKET: {
    PENDING: 'Chờ xác nhận', ACTIVE: 'Còn hiệu lực', USED: 'Đã sử dụng', CANCELLED: 'Đã huỷ',
    REFUNDED: 'Đã hoàn tiền',
  },
};

/** What a card is, and its status in Vietnamese (unknown codes are shown as-is). */
export function cardLabels(card: { type: string; status: string }): { kind: string; status: string } {
  return {
    kind: KIND_LABELS[card.type] ?? card.type,
    status: STATUS_LABELS[card.type]?.[card.status] ?? card.status,
  };
}

export interface AnswerSegment {
  text: string;
  bold: boolean;
  italic: boolean;
}

/**
 * Splits answer text on the same **bold** / *italic* markers the web renderer formats, with the
 * same rules: a marker never spans lines and never touches a third "*", so a masked email such as
 * "c***@example.test" stays literal.
 */
export function answerSegments(text: string): AnswerSegment[] {
  const segments: AnswerSegment[] = [];
  const pattern = /(?<!\*)\*\*(?!\*)([^*\n]+)\*\*(?!\*)|(?<!\*)\*(?![*\s])([^*\n]+)\*(?!\*)/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index), bold: false, italic: false });
    segments.push({ text: match[1] ?? match[2], bold: match[1] !== undefined, italic: match[2] !== undefined });
    last = pattern.lastIndex;
  }
  if (last < text.length || segments.length === 0) {
    segments.push({ text: text.slice(last), bold: false, italic: false });
  }
  return segments;
}
