/**
 * Mobile UI Domain Model (Clean Architecture)
 * Completely decouples UI components and state from backend microservice DTO variations.
 */

export type UIOrderStatus =
  | 'PENDING_PAYMENT'
  | 'ISSUING_TICKETS'
  | 'PAID'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'AWAITING_RECONCILIATION'
  | 'REFUNDED';

export type UITicketStatus =
  | 'ACTIVE'
  | 'USED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PENDING';

export interface UIPaymentInfo {
  accountNumber: string;
  accountName: string;
  bin: string;
  amount: number;
  description: string;
  qrPayload: string;
  orderCode?: number;
  expiresAtTimestamp?: number; // In milliseconds
  isManualTransferComplete?: boolean;
  isQrAvailable?: boolean;
}

export interface UITicket {
  id: string;
  code: string;
  typeName: string;
  price: number;
  status: UITicketStatus;
  qrToken?: string;
  qrImageUrl?: string;
  isDynamic: boolean;
  ttlSeconds?: number;
  checkedInTime?: string;
}

export interface UIOrder {
  id: string;
  orderNumber?: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventEndDate?: string;
  eventVenue: string;
  eventCategory?: string;
  eventBanner?: string;
  status: UIOrderStatus;
  totalAmount: number;
  finalAmount: number;
  discountAmount?: number;
  isFree: boolean;
  tickets: UITicket[];
  paymentInfo?: UIPaymentInfo;
  createdAt: string;
  confirmedAt?: string;
  cancelledAt?: string;
}

export interface TicketStub {
  ticketId: string;
  orderId: string;
  ticketCode: string;
  ticketTypeName: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  attendeeName: string;
  status: UITicketStatus;
  qrToken?: string;
  isDynamic: boolean;
  lastSyncedAt: string;
  isOfflineSnapshot: boolean;
}

export interface BookingAttempt {
  id: string;
  accountId: string;
  eventId: string;
  payloadHash: string;
  idempotencyKey: string;
  createdAt: number;
}

