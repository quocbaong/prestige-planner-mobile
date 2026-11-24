/**
 * Organizer Check-in API Service (M4, M9)
 * Routes all requests through the existing apiRequest/apiClient and Gateway.
 */

import { API_ENDPOINTS } from '../../constants/apiEndpoints';
import { apiRequest, HttpError } from '../../services/apiClient';
import type {
  CheckInApiError,
  CheckInPolicy,
  CheckInRequest,
  CheckInResult,
  OrganizerEvent,
  TicketMetrics,
} from './types';

export class CheckInHttpError extends HttpError {
  readonly code?: string;
  readonly checkedInAt?: string;
  readonly opensAt?: string;
  readonly closesAt?: string;

  constructor(status: number, message: string, body?: Partial<CheckInApiError>) {
    super(status, message);
    this.name = 'CheckInHttpError';
    this.code = body?.code;
    this.checkedInAt = body?.checkedInAt;
    this.opensAt = body?.opensAt;
    this.closesAt = body?.closesAt;
    Object.setPrototypeOf(this, CheckInHttpError.prototype);
  }
}

export function isNetworkFailure(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof HttpError || Boolean((error as { isHttpError?: boolean }).isHttpError)) {
    return false;
  }
  return true;
}

export const checkinService = {
  async getOrganizerEvents(signal?: AbortSignal): Promise<OrganizerEvent[]> {
    const res = await apiRequest<OrganizerEvent[]>(API_ENDPOINTS.CHECKIN.ORGANIZER_EVENTS, {
      method: 'GET',
      signal,
    });
    return Array.isArray(res) ? res : [];
  },

  async getCheckInPolicy(signal?: AbortSignal): Promise<CheckInPolicy> {
    return apiRequest<CheckInPolicy>(API_ENDPOINTS.CHECKIN.POLICY, {
      method: 'GET',
      signal,
    });
  },

  async getEventTicketMetrics(eventId: string, signal?: AbortSignal): Promise<TicketMetrics> {
    return apiRequest<TicketMetrics>(API_ENDPOINTS.CHECKIN.METRICS(eventId), {
      method: 'GET',
      signal,
    });
  },

  async submitCheckIn(payload: CheckInRequest): Promise<CheckInResult> {
    try {
      return await apiRequest<CheckInResult>(API_ENDPOINTS.CHECKIN.SUBMIT, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } catch (error: unknown) {
      if (error instanceof CheckInHttpError) {
        throw error;
      }
      if (error instanceof HttpError) {
        throw new CheckInHttpError(
          error.status,
          error.message,
          error.body as Partial<CheckInApiError> | undefined
        );
      }
      throw error;
    }
  },

  submit(payload: CheckInRequest): Promise<CheckInResult> {
    return this.submitCheckIn(payload);
  },
};
