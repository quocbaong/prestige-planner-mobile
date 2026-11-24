/**
 * Types for Organizer Check-in Feature (M4, M9)
 */

export interface OrganizerEvent {
  id: string;
  title: string;
  status: string;
  startDate: string;
  endDate?: string | null;
  venue?: string | null;
  isOnline?: boolean | null;
  timezone?: string | null;
}

export interface CheckInPolicy {
  opensBeforeMinutes: number;
  closesAfterStartMinutes: number;
}

export interface TicketMetrics {
  activeTickets: number;
  checkedInTickets: number;
  totalTickets?: number;
  [key: string]: unknown;
}

export interface CheckInRequest {
  eventId: string;
  token: string;
}

export interface CheckInResult {
  ticketId: string;
  eventId: string;
  ticketCode: string;
  holderName: string;
  ticketTypeName: string;
  status: string;
  checkedInAt: string;
}

export interface CheckInApiError {
  code: string;
  message: string;
  checkedInAt?: string;
  opensAt?: string;
  closesAt?: string;
}

export type CheckInWindowStatus = 'OPEN' | 'NOT_OPEN' | 'CLOSED';

export interface CheckInWindow {
  status: CheckInWindowStatus;
  opensAt: number;
  closesAt: number;
}
