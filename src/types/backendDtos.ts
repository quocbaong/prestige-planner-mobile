/**
 * Authoritative Backend DTO Contracts (Release 1 As-Is & Target Release 2)
 * Aligned with Spring Boot backend: OrderService, TicketService, PaymentService
 */

export interface TicketSelectionRequest {
  ticketTypeId: string;
  quantity: number;
}

export interface RegisterEventRequest {
  tickets: TicketSelectionRequest[];
  couponCode?: string;
  notes?: string;
}

export interface OrderTicketItemResponse {
  id: string;
  ticketCode: string;
  ticketTypeName: string;
  ticketPrice: number;
  status: 'ACTIVE' | 'USED' | 'CANCELLED' | 'REFUNDED' | 'PENDING';
  qrCodeToken?: string;
  qrImageUrl?: string;
  checkedInAt?: string;
  transferredAt?: string | null;
  holderName?: string | null;
  holderEmail?: string | null;
  recipientName?: string | null;
  recipientEmailMasked?: string | null;
}

export interface RegistrationDetailResponse {
  id: string;
  orderNumber?: string;
  eventId: string;
  eventTitle: string;
  eventStartDate: string;
  eventEndDate: string;
  eventVenue: string;
  eventCategory: string;
  eventBannerUrl?: string;
  attendeeId: string;
  attendeeName: string;
  attendeeEmail: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'REFUNDED';
  totalAmount: number;
  discountAmount?: number;
  finalAmount: number;
  currency?: string;
  couponCode?: string;
  notes?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  tickets: OrderTicketItemResponse[];
  paymentUrl?: string;
  eventSlug?: string;
}

export interface PaymentAuthorizationResponse {
  paymentId?: string;
  status: string;
  paymentUrl?: string;
  message?: string;
  qrCode?: string;         // Chuỗi dữ liệu VietQR từ PayOS
  accountNumber?: string;  // Số tài khoản ngân hàng thụ hưởng
  accountName?: string;    // Tên chủ tài khoản thụ hưởng
  bin?: string;            // Mã định danh ngân hàng (BIN)
  amount?: number;         // Số tiền cần thanh toán
  description?: string;    // Nội dung chuyển khoản
  orderCode?: number;      // Mã đơn hàng PayOS
  expiredAt?: number;      // Unix timestamp tính bằng giây (PayOS TTL)
}

export interface DynamicQrResponse {
  ticketId: string;
  payload: string;
  ttlSeconds: number;       // Thời hạn hiệu lực của mã tính bằng giây
  expiresAt: string;        // Thời điểm hết hạn ISO 8601
}

// ==========================================
// Milestone 5: Reviews & User Profile DTOs
// ==========================================

export interface ReviewRequest {
  eventId: string;
  rating: number;           // 1.0 đến 5.0
  comment?: string;
}

export interface ReviewResponse {
  id: string;
  eventId: string;
  userId: string;
  eventTitle?: string;
  eventBannerUrl?: string;
  userName?: string;
  comment?: string;
  rating: number;
  createdAt: string;
}

export interface ReviewableEvent {
  eventId: string;
  eventTitle: string;
  eventBannerUrl?: string;
  eventDate?: string;
  eventVenue?: string;
  orderId?: string;
  attendedAt?: string;
  hasReviewed?: boolean;
}

export interface UpdateProfileRequest {
  fullName?: string;
  phone?: string;
  address?: string;
  dob?: string | null;
  gender?: string;
  interests?: string;
  bio?: string;
}

export interface UserProfileResponse {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isVerified?: boolean;
  phone?: string;
  address?: string;
  website?: string;
  dob?: string;
  gender?: string;
  interests?: string;
  bio?: string;
}

export interface NotificationItem {
  id: string;
  type: 'approval' | 'reminder' | 'update' | 'location' | string;
  title: string;
  description: string;
  time?: string;
  date?: string;
  location?: string;
  actionLabel?: string;
  unread: boolean;
  isNew?: boolean;
  createdAt?: string;
}

export interface InvitationResponse {
  id: string;
  eventId: string;
  eventTitle?: string;
  email: string;
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'DECLINED' | string;
  sentAt?: string;
  respondedAt?: string;
  createdAt?: string;
}

export type AiCardType = 'EVENT' | 'ORDER' | 'TICKET';

export type AiCardRouteKey = 'EVENT_DETAILS' | 'MY_TICKETS' | 'ORDER_DETAILS';

export interface AiAnswerCard {
  type: AiCardType;
  resourceId: string;
  title: string;
  status: string;
  asOf: string;
  routeKey: AiCardRouteKey;
  routeParams: {
    eventId?: string;
    registrationId?: string;
    ticketId?: string;
  };
}

export interface ChatMessage {
  id: string;
  clientMessageId?: string;
  conversationId?: string;
  senderId?: string;
  senderName?: string;
  senderRole?: 'ATTENDEE' | 'ORGANIZER' | 'ADMIN' | 'ASSISTANT' | 'AI_ASSISTANT' | string;
  body: string;
  kind?: 'TEXT' | 'IMAGE' | 'ATTACHMENT';
  createdAt: string;
  seq?: string | number;
  status?: 'sending' | 'sent' | 'error';
  contentStatus?: 'AVAILABLE' | 'REDACTED' | string;
  errorCode?: string;
  runId?: string;
  payload?: {
    schemaVersion?: number;
    turnId?: string;
    runId?: string;
    outcome?: 'ANSWERED' | 'NEEDS_CLARIFICATION' | 'INSUFFICIENT_EVIDENCE' | 'BLOCKED' | string;
    citations?: {
      id?: string;
      title?: string;
      sourceType?: string;
      excerpt?: string;
    }[];
    cards?: AiAnswerCard[];
  };
  rating?: 'HELPFUL' | 'NOT_HELPFUL';
}

export interface ChatConversation {
  id: string;
  type?: 'HUMAN_CHAT' | 'AI_CHAT';
  contextType: 'EVENT' | 'SERVICE' | 'BOOKING';
  contextId: string;
  topic?: 'TICKET_INFO' | 'EVENT_PROGRAM' | 'REFUND_SUPPORT' | 'OTHER' | string;
  organizerId?: string;
  lastReadSeq?: string;
  unreadCount?: number;
  title?: string;
  lastMessage?: {
    body: string;
    createdAt: string;
    senderRole?: string;
    senderName?: string;
  };
  participants?: {
    userId: string;
    role: string;
    displayName?: string;
    avatarUrl?: string;
  }[];
  updatedAt?: string;
}

export type AiHandoverTopic = 'TICKET_INFO' | 'EVENT_PROGRAM' | 'REFUND_SUPPORT' | 'OTHER';

export interface AiHandoverRequest {
  eventId: string;
  topic: AiHandoverTopic;
  summary: string;
  shareSummary: true;
}

export interface AiHandoverResponse {
  operationId: string;
  sourceConversationId?: string;
  targetConversationId: string | null;
  targetMessageId?: string | null;
  messageSent: boolean;
  status: 'PENDING' | 'CONVERSATION_CREATED' | 'DELIVERED' | 'FAILED';
  version?: number;
  errorCode?: string | null;
}

export interface AiRunProjection {
  id: string;
  turnId: string;
  attempt: number;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  deliveryStatus: 'PENDING' | 'COMMITTED' | 'SUPPRESSED' | 'FAILED';
  version: number;
  deadlineAt?: string;
  errorCode?: string | null;
  retryable?: boolean | null;
}

export interface AiUsageResponse {
  periodStart: string;
  periodEnd: string;
  resetAt: string;
  currency: string;
  estimatedCost: string;
  settledCost: string;
  unreportedCalls: number;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  remainingRuns: number;
}

export interface AiCapabilitiesResponse {
  schemaVersion: number;
  features: Record<string, { enabled: boolean; reasonCode?: string | null }>;
  limits: {
    messageMaxChars: number;
    briefMaxChars: number;
    maxActiveRunsPerUser: number;
    pollingInitialMs: number;
    pollingMaxMs: number;
  };
}

export interface AiFeedbackRequest {
  runId: string;
  rating: 'HELPFUL' | 'NOT_HELPFUL';
  reasonCode?: 'INCORRECT' | 'IRRELEVANT' | 'MISSING_SOURCE' | 'UNSAFE' | 'OTHER';
  comment?: string;
}

export interface AiFeedbackResponse {
  id: string;
  runId: string;
  rating: string;
  updatedAt: string;
}



