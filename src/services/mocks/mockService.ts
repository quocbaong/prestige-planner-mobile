/**
 * Mock Service Layer for Testing and Development without Backend Docker
 */

import {
  mockAuthUser,
  mockEvents,
  mockPendingPaidRegistration,
  mockPayOSAuthorization,
  mockFreeRegistration,
  mockPaidRegistration,
} from './mockData';
import { AuthResponse, LoginRequest, RegisterRequest } from '../../types/auth';
import { EventDetailDTO } from '../../types/events';
import {
  RegistrationDetailResponse,
  PaymentAuthorizationResponse,
  RegisterEventRequest,
} from '../../types/backendDtos';

export const mockService = {
  login: async (request: LoginRequest): Promise<AuthResponse> => {
    await new Promise((r) => setTimeout(r, 200));
    if (!request.email || !request.password) {
      throw new Error('Email và mật khẩu không được để trống');
    }
    return mockAuthUser;
  },

  register: async (request: RegisterRequest): Promise<string> => {
    await new Promise((r) => setTimeout(r, 200));
    if (request.role !== 'ATTENDEE') {
      throw new Error('Chỉ tài khoản người tham dự (ATTENDEE) mới được phép đăng ký qua Mobile');
    }
    return 'Vui lòng kiểm tra email để nhận mã OTP kích hoạt';
  },

  getEvents: async (): Promise<EventDetailDTO[]> => {
    await new Promise((r) => setTimeout(r, 150));
    return mockEvents;
  },

  getEventDetail: async (eventId: string): Promise<EventDetailDTO> => {
    await new Promise((r) => setTimeout(r, 150));
    const event = mockEvents.find((e) => e.id === eventId);
    if (!event) {
      throw new Error('Không tìm thấy sự kiện');
    }
    return event;
  },

  createRegistration: async (
    eventId: string,
    request: RegisterEventRequest,
    idempotencyKey?: string
  ): Promise<RegistrationDetailResponse> => {
    await new Promise((r) => setTimeout(r, 300));
    if (!request.tickets || request.tickets.length === 0) {
      throw new Error('Phải chọn ít nhất một vé');
    }

    // Check if free ticket pass
    const isFree = request.tickets.some((t) => t.ticketTypeId === 'tt000000-0000-0000-0000-000000000003');
    if (isFree) {
      return {
        ...mockFreeRegistration,
        eventId,
      };
    }

    return {
      ...mockPendingPaidRegistration,
      id: `reg-auto-${Date.now()}`,
      eventId,
    };
  },

  getPaymentLink: async (registrationId: string): Promise<PaymentAuthorizationResponse> => {
    await new Promise((r) => setTimeout(r, 250));
    return {
      ...mockPayOSAuthorization,
      description: `ORD${registrationId.substring(0, 8)}`,
    };
  },

  getMyRegistrations: async (): Promise<RegistrationDetailResponse[]> => {
    await new Promise((r) => setTimeout(r, 200));
    return [mockPaidRegistration, mockFreeRegistration, mockPendingPaidRegistration];
  },

  getRegistrationDetail: async (registrationId: string): Promise<RegistrationDetailResponse> => {
    await new Promise((r) => setTimeout(r, 150));
    if (registrationId.includes('free')) return mockFreeRegistration;
    if (registrationId.includes('paid')) return mockPaidRegistration;
    return {
      ...mockPendingPaidRegistration,
      id: registrationId,
    };
  },
};

