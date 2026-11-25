import { OrderTicketItemResponse, RegistrationDetailResponse } from '../../types/backendDtos';
import {
  formatDateWithTimezone,
  formatPrice,
  formatTimeWithTimezone,
} from '../../utils/eventHelpers';

export interface OrderTicketTransferViewModel {
  isTransferred: boolean;
  label: string;
  transferredAt?: string;
  recipientDisplay?: string;
}

export interface OrderTicketSummaryViewModel {
  id: string;
  ticketTypeName: string;
  ticketPrice: number;
  status: string;
  checkedInAt?: string;
  transfer: OrderTicketTransferViewModel;
}

export interface OrderDetailViewModel {
  id: string;
  orderNumber: string;
  eventId: string;
  eventTitle: string;
  eventVenue: string;
  eventStartDate?: string;
  eventEndDate?: string;
  status: string;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  currency: string;
  createdAt?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  tickets: OrderTicketSummaryViewModel[];
}

function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) {
    return trimmed;
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local.charAt(0)}***@${domain}`;
}

function buildTicketTransferViewModel(
  ticket: OrderTicketItemResponse,
  attendeeEmail?: string
): OrderTicketTransferViewModel {
  const transferredAt = ticket.transferredAt?.trim() || undefined;
  const holderEmail = ticket.holderEmail?.trim();
  const ownerEmail = attendeeEmail?.trim();
  const holderDiffers = Boolean(
    holderEmail && ownerEmail && holderEmail.toLowerCase() !== ownerEmail.toLowerCase()
  );

  const isTransferred = Boolean(
    transferredAt ||
      ticket.recipientEmailMasked?.trim() ||
      ticket.recipientName?.trim() ||
      holderDiffers
  );

  if (!isTransferred) {
    return {
      isTransferred: false,
      label: 'Chưa chuyển nhượng',
    };
  }

  const recipientName = ticket.recipientName?.trim() || ticket.holderName?.trim() || undefined;
  const maskedEmail =
    ticket.recipientEmailMasked?.trim() ||
    (holderDiffers && holderEmail ? maskEmail(holderEmail) : undefined);

  const recipientParts = [recipientName, maskedEmail].filter(
    (part): part is string => Boolean(part && part.length > 0)
  );

  return {
    isTransferred: true,
    label: 'Đã chuyển nhượng',
    transferredAt,
    recipientDisplay: recipientParts.length > 0 ? recipientParts.join(' • ') : undefined,
  };
}

/**
 * Pure view-model mapper for /orders/[id].
 * Keeps owner order & ticket statuses verbatim and strips all QR/ticketCode/paymentUrl fields.
 */
export function buildOrderDetailViewModel(dto: RegistrationDetailResponse): OrderDetailViewModel {
  const tickets = Array.isArray(dto.tickets) ? dto.tickets : [];

  return {
    id: dto.id,
    orderNumber: dto.orderNumber?.trim() || dto.id,
    eventId: dto.eventId,
    eventTitle: dto.eventTitle?.trim() || 'Sự kiện Prestige Planner',
    eventVenue: dto.eventVenue?.trim() || 'Đang cập nhật địa điểm',
    eventStartDate: dto.eventStartDate || undefined,
    eventEndDate: dto.eventEndDate || undefined,
    status: String(dto.status ?? '').trim(),
    totalAmount: Number(dto.totalAmount ?? 0),
    discountAmount: Number(dto.discountAmount ?? 0),
    finalAmount: Number(dto.finalAmount ?? 0),
    currency: dto.currency?.trim() || 'VND',
    createdAt: dto.createdAt || undefined,
    confirmedAt: dto.confirmedAt || undefined,
    cancelledAt: dto.cancelledAt || undefined,
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      ticketTypeName: ticket.ticketTypeName?.trim() || 'Hạng vé tiêu chuẩn',
      ticketPrice: Number(ticket.ticketPrice ?? 0),
      status: String(ticket.status ?? '').trim(),
      checkedInAt: ticket.checkedInAt || undefined,
      transfer: buildTicketTransferViewModel(ticket, dto.attendeeEmail),
    })),
  };
}

export function formatOrderAmount(amount: number, currency = 'VND'): string {
  if (currency.toUpperCase() === 'VND') {
    return formatPrice(amount);
  }
  return `${amount.toLocaleString('vi-VN')} ${currency}`;
}

export function formatOrderDateTime(isoString?: string): string | undefined {
  if (!isoString) return undefined;
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  const time = formatTimeWithTimezone(isoString);
  const date = formatDateWithTimezone(isoString);
  return `${time} • ${date}`;
}
