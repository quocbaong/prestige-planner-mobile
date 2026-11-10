/**
 * Attendee Booking & Payment Service
 * Orchestrates ticket reservation, Idempotency-Key headers, VietQR PayOS link retrieval,
 * and controlled background-aware polling.
 */

import { apiRequest } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { HTTP_HEADERS } from '../constants/headers';
import {
  RegisterEventRequest,
  RegistrationDetailResponse,
  PaymentAuthorizationResponse,
  TicketSelectionRequest,
} from '../types/backendDtos';
import { UIOrder } from '../types/domain';
import { mapRegistrationToUIOrder } from './adapters/orderAdapter';

export interface BookingFlowOptions {
  notes?: string;
  couponCode?: string;
  signal?: AbortSignal;
}

export interface PollingOptions {
  intervalMs?: number;
  maxAttempts?: number;
  onUpdate?: (order: UIOrder) => void;
  isAppActive?: () => boolean;
  signal?: AbortSignal;
}

export const bookingService = {
  /**
   * Creates an event registration order with mandatory Idempotency-Key header.
   */
  async createRegistration(
    eventId: string,
    request: RegisterEventRequest,
    idempotencyKey: string,
    signal?: AbortSignal
  ): Promise<RegistrationDetailResponse> {
    return apiRequest<RegistrationDetailResponse>(
      API_ENDPOINTS.REGISTRATIONS.REGISTER(eventId),
      {
        method: 'POST',
        headers: {
          [HTTP_HEADERS.IDEMPOTENCY_KEY]: idempotencyKey,
        },
        body: JSON.stringify(request),
        signal,
      }
    );
  },

  /**
   * Obtains genuine VietQR PayOS payment authorization details.
   */
  async getPaymentLink(
    registrationId: string,
    signal?: AbortSignal
  ): Promise<PaymentAuthorizationResponse> {
    return apiRequest<PaymentAuthorizationResponse>(
      API_ENDPOINTS.REGISTRATIONS.PAYMENT_LINK(registrationId),
      {
        method: 'POST',
        signal,
      }
    );
  },

  /**
   * Retrieves single registration detail by ID (used for polling and status checks).
   */
  async getRegistrationDetail(
    registrationId: string,
    signal?: AbortSignal
  ): Promise<RegistrationDetailResponse> {
    return apiRequest<RegistrationDetailResponse>(
      API_ENDPOINTS.REGISTRATIONS.DETAIL(registrationId),
      {
        method: 'GET',
        signal,
      }
    );
  },

  /**
   * Cancels a pending registration.
   */
  async cancelRegistration(
    eventId: string,
    registrationId: string,
    signal?: AbortSignal
  ): Promise<void> {
    await apiRequest<void>(
      API_ENDPOINTS.REGISTRATIONS.CANCEL(eventId, registrationId),
      {
        method: 'POST',
        signal,
      }
    );
  },

  /**
   * Orchestrates the complete booking transaction:
   * 1. Submits registration request with Idempotency-Key.
   * 2. If finalAmount === 0 (Free tickets): Strictly bypasses payment-link and resolves directly.
   * 3. If finalAmount > 0 (Paid tickets): Requests PayOS payment authorization and maps to UIOrder.
   */
  async executeBookingFlow(
    eventId: string,
    tickets: TicketSelectionRequest[],
    idempotencyKey: string,
    options?: BookingFlowOptions
  ): Promise<UIOrder> {
    const registration = await this.createRegistration(
      eventId,
      {
        tickets,
        notes: options?.notes,
        couponCode: options?.couponCode,
      },
      idempotencyKey,
      options?.signal
    );

    const finalAmount = Number(registration.finalAmount ?? 0);

    // Free ticket branch: Do NOT call payment-link
    if (finalAmount === 0) {
      return mapRegistrationToUIOrder(registration, null);
    }

    // Paid ticket branch: Call PayOS payment-link
    const paymentAuth = await this.getPaymentLink(registration.id, options?.signal);
    return mapRegistrationToUIOrder(registration, paymentAuth);
  },

  /**
   * Executes controlled, background-aware polling on registration status.
   * Pauses polling when isAppActive() returns false; stops when terminal status is reached.
   */
  async pollRegistrationStatus(
    registrationId: string,
    options: PollingOptions = {}
  ): Promise<UIOrder> {
    const {
      intervalMs = 2500,
      maxAttempts = 120,
      onUpdate,
      isAppActive = () => true,
      signal,
    } = options;

    let attempts = 0;

    while (attempts < maxAttempts) {
      if (signal?.aborted) {
        throw new Error('Polling aborted');
      }

      // If app is in background, wait without consuming max attempts
      if (!isAppActive()) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      try {
        const detail = await this.getRegistrationDetail(registrationId, signal);
        const order = mapRegistrationToUIOrder(detail, null);

        onUpdate?.(order);

        // Terminal states: Stop polling immediately
        if (order.status === 'PAID' || order.status === 'CANCELLED' || order.status === 'REFUNDED') {
          return order;
        }
      } catch (err: unknown) {
        if (signal?.aborted) throw err;
        // Network glitches during polling are tolerated until maxAttempts
      }

      attempts += 1;
      if (attempts < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }

    // Max attempts exhausted: Perform final reconciliation check
    const finalDetail = await this.getRegistrationDetail(registrationId, signal);
    return mapRegistrationToUIOrder(finalDetail, null, { isReconciliationRequired: true });
  },
};

