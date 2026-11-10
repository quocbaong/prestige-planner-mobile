/**
 * Order & Ticket Adapter Layer
 * Translates Backend DTO schemas into clean, decoupled UI domain models.
 */

import {
  RegistrationDetailResponse,
  OrderTicketItemResponse,
  PaymentAuthorizationResponse,
} from '../../types/backendDtos';
import {
  UIOrder,
  UITicket,
  UIOrderStatus,
  UITicketStatus,
  TicketStub,
} from '../../types/domain';

/**
 * Normalizes ticket status from backend string to typed UITicketStatus
 */
export function normalizeTicketStatus(status?: string): UITicketStatus {
  switch (status?.toUpperCase()) {
    case 'ACTIVE':
      return 'ACTIVE';
    case 'USED':
      return 'USED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'REFUNDED':
      return 'REFUNDED';
    case 'PENDING':
    default:
      return 'PENDING';
  }
}

/**
 * Maps single backend ticket item DTO to UI ticket domain model
 */
export function mapOrderTicketItemToUITicket(dto: OrderTicketItemResponse): UITicket {
  return {
    id: dto.id,
    code: dto.ticketCode || '',
    typeName: dto.ticketTypeName || 'Hạng vé tiêu chuẩn',
    price: Number(dto.ticketPrice ?? 0),
    status: normalizeTicketStatus(dto.status),
    qrToken: dto.qrCodeToken || undefined,
    qrImageUrl: dto.qrImageUrl || undefined,
    isDynamic: false, // Release 1 is static token; Release 2 will be dynamic
    checkedInTime: dto.checkedInAt || undefined,
  };
}

/**
 * Accurately determines UIOrderStatus based on registration status,
 * tickets issuance completion, and optional reconciliation flags.
 */
export function determineOrderStatus(
  registrationStatus?: string,
  tickets: OrderTicketItemResponse[] = [],
  finalAmount: number = 0,
  options?: { isReconciliationRequired?: boolean; isExpired?: boolean; currentTimeMs?: number }
): UIOrderStatus {
  const normalizedStatus = registrationStatus?.toUpperCase();

  // 1. Terminal states from backend ALWAYS take precedence over local advisory flags
  if (normalizedStatus === 'REFUNDED') {
    return 'REFUNDED';
  }

  if (normalizedStatus === 'CANCELLED') {
    return 'CANCELLED';
  }

  if (normalizedStatus === 'CONFIRMED') {
    // Workstream B §17.1: Check if ticket issuance worker has completed
    if (!tickets || tickets.length === 0) {
      return 'ISSUING_TICKETS';
    }

    const hasUnfulfilledTicket = tickets.some(
      (t) => !t.ticketCode || t.status === 'PENDING'
    );

    if (hasUnfulfilledTicket) {
      return 'ISSUING_TICKETS';
    }

    return 'PAID';
  }

  // 2. For PENDING (or unconfirmed) orders, check advisory flags from client
  if (options?.isExpired) {
    return 'EXPIRED';
  }

  if (options?.isReconciliationRequired) {
    return 'AWAITING_RECONCILIATION';
  }

  if (normalizedStatus === 'PENDING') {
    return 'PENDING_PAYMENT';
  }

  return 'AWAITING_RECONCILIATION';
}

/**
 * Maps backend RegistrationDetailResponse and optional PayOS authorization
 * into a complete, safe UIOrder domain model.
 */
export function mapRegistrationToUIOrder(
  dto: RegistrationDetailResponse,
  paymentAuth?: PaymentAuthorizationResponse | null,
  options?: { isReconciliationRequired?: boolean; isExpired?: boolean; currentTimeMs?: number }
): UIOrder {
  const ticketsList = dto.tickets ?? [];
  const finalAmount = Number(dto.finalAmount ?? 0);
  const totalAmount = Number(dto.totalAmount ?? 0);
  const discountAmount = dto.discountAmount ? Number(dto.discountAmount) : 0;
  const isFree = finalAmount === 0;

  const status = determineOrderStatus(dto.status, ticketsList, finalAmount, options);

  // Issue 1 Fix: paymentInfo MUST ONLY be supplied if:
  // 1. Order status is PENDING_PAYMENT
  // 2. Order is not free (finalAmount > 0)
  // 3. paymentAuth provides complete, valid banking details (accountNumber, bin, qrCode non-empty)
  // 4. Payment link is in active PENDING status (not PAID, CANCELLED, EXPIRED, NEEDS_REVIEW, etc.)
  // 5. Payment link is not expired (expiredAt is present and expiredAt * 1000 > currentTimeMs)
  // 6. Effective payment amount is strictly greater than 0
  let paymentInfo = undefined;

  const currentTimeMs = options?.currentTimeMs ?? Date.now();

  const isLinkStatusPending =
    typeof paymentAuth?.status === 'string' &&
    paymentAuth.status.trim().toUpperCase() === 'PENDING';

  const isLinkNotExpired =
    typeof paymentAuth?.expiredAt === 'number' &&
    !Number.isNaN(paymentAuth.expiredAt) &&
    paymentAuth.expiredAt * 1000 > currentTimeMs;

  // Issue 3 Fix: Complete banking verification requires both manual transfer details
  // (accountNumber, accountName, bin, description) and QR payload (qrCode).
  // If either accountName or description is missing/blank, manual transfer is incomplete
  // and cannot be reconciled, so paymentInfo must be blocked.
  const hasCompleteManualTransfer = Boolean(
    paymentAuth &&
    typeof paymentAuth.accountNumber === 'string' &&
    paymentAuth.accountNumber.trim().length > 0 &&
    typeof paymentAuth.accountName === 'string' &&
    paymentAuth.accountName.trim().length > 0 &&
    typeof paymentAuth.bin === 'string' &&
    paymentAuth.bin.trim().length > 0 &&
    typeof paymentAuth.description === 'string' &&
    paymentAuth.description.trim().length > 0
  );

  const hasValidQr = Boolean(
    paymentAuth &&
    typeof paymentAuth.qrCode === 'string' &&
    paymentAuth.qrCode.trim().length > 0
  );

  const hasCompleteBankingInfo = hasCompleteManualTransfer && hasValidQr;

  if (
    status === 'PENDING_PAYMENT' &&
    !isFree &&
    hasCompleteBankingInfo &&
    isLinkStatusPending &&
    isLinkNotExpired
  ) {
    const paymentAmount = paymentAuth!.amount != null ? Number(paymentAuth!.amount) : finalAmount;
    if (paymentAmount > 0) {
      paymentInfo = {
        accountNumber: paymentAuth!.accountNumber!.trim(),
        accountName: paymentAuth!.accountName!.trim(),
        bin: paymentAuth!.bin!.trim(),
        amount: paymentAmount,
        description: paymentAuth!.description!.trim(),
        qrPayload: paymentAuth!.qrCode!.trim(),
        orderCode: paymentAuth!.orderCode,
        // Convert PayOS Unix timestamp in seconds to JavaScript milliseconds
        expiresAtTimestamp: paymentAuth!.expiredAt! * 1000,
        isManualTransferComplete: true,
        isQrAvailable: true,
      };
    }
  }

  return {
    id: dto.id,
    orderNumber: dto.orderNumber,
    eventId: dto.eventId,
    eventTitle: dto.eventTitle || 'Sự kiện Prestige Planner',
    eventDate: dto.eventStartDate || new Date().toISOString(),
    eventEndDate: dto.eventEndDate,
    eventVenue: dto.eventVenue || 'Đang cập nhật địa điểm',
    eventCategory: dto.eventCategory,
    eventBanner: dto.eventBannerUrl,
    status,
    totalAmount,
    finalAmount,
    discountAmount,
    isFree,
    tickets: ticketsList.map(mapOrderTicketItemToUITicket),
    paymentInfo,
    createdAt: dto.createdAt || new Date().toISOString(),
    confirmedAt: dto.confirmedAt,
    cancelledAt: dto.cancelledAt,
  };
}

/**
 * Transforms UIOrder tickets into standalone ticket stubs for safe offline viewing
 */
export function mapUIOrderToTicketStubs(
  order: UIOrder,
  attendeeName: string,
  lastSyncedAt: string = new Date().toISOString()
): TicketStub[] {
  return order.tickets.map((ticket) => ({
    ticketId: ticket.id,
    orderId: order.id,
    ticketCode: ticket.code,
    ticketTypeName: ticket.typeName,
    eventTitle: order.eventTitle,
    eventDate: order.eventDate,
    eventVenue: order.eventVenue,
    attendeeName: attendeeName || 'Khách mời tham dự',
    status: ticket.status,
    qrToken: ticket.qrToken,
    isDynamic: ticket.isDynamic,
    lastSyncedAt,
    isOfflineSnapshot: true,
  }));
}

