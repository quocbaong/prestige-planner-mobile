/**
 * Order & Registration Contract Test Fixtures
 * 
 * Used exclusively by contract and adapter test suites.
 */

import {
  RegistrationDetailResponse,
  PaymentAuthorizationResponse,
} from '../../src/types/backendDtos';

export const mockPendingPaidRegistration: RegistrationDetailResponse = {
  id: 'reg-pending-001',
  orderNumber: 'ORD-2026-0001',
  eventId: 'e1000000-0000-0000-0000-000000000001',
  eventTitle: 'Vietnam Tech Summit 2026',
  eventStartDate: '2026-11-20T08:00:00Z',
  eventEndDate: '2026-11-20T17:30:00Z',
  eventVenue: 'Trung tâm Hội chợ và Triển lãm Sài Gòn (SECC)',
  eventCategory: 'TECH',
  attendeeId: 'b182cb6a-7235-4cb2-8e10-c4664a7c8cf1',
  attendeeName: 'Nguyễn Minh Quân',
  attendeeEmail: 'attendee@prestigeplanner.vn',
  status: 'PENDING',
  totalAmount: 250000,
  finalAmount: 250000,
  createdAt: '2026-11-10T02:00:00Z',
  tickets: [],
};

export const mockPayOSAuthorization: PaymentAuthorizationResponse = {
  paymentId: 'pay-001',
  status: 'PENDING',
  accountNumber: '0000123456789',
  accountName: 'CONG TY PRESTIGE PLANNER',
  bin: '970422', // MBBank
  amount: 250000,
  description: 'ORD20260001',
  orderCode: 1000234,
  qrCode: '00020101021238540010A00000072701240006970422011300001234567890208QRIBFTTA530370454062500005802VN62150811ORD202600016304ABCD',
  expiredAt: Math.floor(Date.now() / 1000) + 1800, // 30 minutes in future (Unix seconds)
};

export const mockFreeRegistration: RegistrationDetailResponse = {
  id: 'reg-free-002',
  orderNumber: 'ORD-FREE-0002',
  eventId: 'e1000000-0000-0000-0000-000000000001',
  eventTitle: 'Vietnam Tech Summit 2026',
  eventStartDate: '2026-11-20T08:00:00Z',
  eventEndDate: '2026-11-20T17:30:00Z',
  eventVenue: 'Trung tâm Hội chợ và Triển lãm Sài Gòn (SECC)',
  eventCategory: 'TECH',
  attendeeId: 'b182cb6a-7235-4cb2-8e10-c4664a7c8cf1',
  attendeeName: 'Nguyễn Minh Quân',
  attendeeEmail: 'attendee@prestigeplanner.vn',
  status: 'CONFIRMED',
  totalAmount: 0,
  finalAmount: 0,
  createdAt: '2026-11-10T02:00:00Z',
  confirmedAt: '2026-11-10T02:00:01Z',
  tickets: [
    {
      id: 't-free-01',
      ticketCode: 'TK-FREE-8888',
      ticketTypeName: 'Vé Sinh viên (Student Pass - Free)',
      ticketPrice: 0,
      status: 'ACTIVE',
      qrCodeToken: 'qr-token-free-tk-8888-valid',
      checkedInAt: undefined,
    },
  ],
};

export const mockIssuingRegistration: RegistrationDetailResponse = {
  id: 'reg-issuing-003',
  orderNumber: 'ORD-2026-0003',
  eventId: 'e1000000-0000-0000-0000-000000000001',
  eventTitle: 'Vietnam Tech Summit 2026',
  eventStartDate: '2026-11-20T08:00:00Z',
  eventEndDate: '2026-11-20T17:30:00Z',
  eventVenue: 'Trung tâm Hội chợ và Triển lãm Sài Gòn (SECC)',
  eventCategory: 'TECH',
  attendeeId: 'b182cb6a-7235-4cb2-8e10-c4664a7c8cf1',
  attendeeName: 'Nguyễn Minh Quân',
  attendeeEmail: 'attendee@prestigeplanner.vn',
  status: 'CONFIRMED',
  totalAmount: 250000,
  finalAmount: 250000,
  createdAt: '2026-11-10T02:00:00Z',
  confirmedAt: '2026-11-10T02:05:00Z',
  tickets: [], // Tickets not minted yet by async worker (§17.1)
};

export const mockPaidRegistration: RegistrationDetailResponse = {
  id: 'reg-paid-004',
  orderNumber: 'ORD-2026-0004',
  eventId: 'e1000000-0000-0000-0000-000000000001',
  eventTitle: 'Vietnam Tech Summit 2026',
  eventStartDate: '2026-11-20T08:00:00Z',
  eventEndDate: '2026-11-20T17:30:00Z',
  eventVenue: 'Trung tâm Hội chợ và Triển lãm Sài Gòn (SECC)',
  eventCategory: 'TECH',
  attendeeId: 'b182cb6a-7235-4cb2-8e10-c4664a7c8cf1',
  attendeeName: 'Nguyễn Minh Quân',
  attendeeEmail: 'attendee@prestigeplanner.vn',
  status: 'CONFIRMED',
  totalAmount: 250000,
  finalAmount: 250000,
  createdAt: '2026-11-10T02:00:00Z',
  confirmedAt: '2026-11-10T02:05:10Z',
  tickets: [
    {
      id: 't-paid-01',
      ticketCode: 'TK-VIP-9999',
      ticketTypeName: 'Vé Tiêu chuẩn (Standard Pass)',
      ticketPrice: 250000,
      status: 'ACTIVE',
      qrCodeToken: 'qr-token-paid-tk-9999-valid',
      checkedInAt: undefined,
    },
  ],
};

export const mockCancelledRegistration: RegistrationDetailResponse = {
  ...mockPendingPaidRegistration,
  id: 'reg-cancelled-005',
  status: 'CANCELLED',
  cancelledAt: '2026-11-10T02:30:00Z',
};

export const mockRefundedRegistration: RegistrationDetailResponse = {
  ...mockPaidRegistration,
  id: 'reg-refunded-006',
  status: 'REFUNDED',
};

