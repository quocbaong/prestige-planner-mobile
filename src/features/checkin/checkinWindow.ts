/**
 * Check-in Window & Organizer Event Filtering Logic (M4)
 * Computes check-in open/closed state strictly from server policy.
 */

import { formatTimeWithTimezone } from '../../utils/eventHelpers';
import type { CheckInPolicy, CheckInWindow, OrganizerEvent } from './types';

const MS_PER_MINUTE = 60_000;
const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Computes the inclusive check-in window for an event given the server policy.
 * Boundaries are inclusive: opensAt <= nowMs <= closesAt is OPEN.
 */
export function windowFor(
  event: Pick<OrganizerEvent, 'startDate'>,
  policy: CheckInPolicy,
  nowMs = Date.now()
): CheckInWindow {
  const startMs = new Date(event.startDate).getTime();
  if (Number.isNaN(startMs)) {
    return { status: 'CLOSED', opensAt: Number.NaN, closesAt: Number.NaN };
  }

  const opensAt = startMs - policy.opensBeforeMinutes * MS_PER_MINUTE;
  const closesAt = startMs + policy.closesAfterStartMinutes * MS_PER_MINUTE;

  if (nowMs < opensAt) {
    return { status: 'NOT_OPEN', opensAt, closesAt };
  }
  if (nowMs > closesAt) {
    return { status: 'CLOSED', opensAt, closesAt };
  }
  return { status: 'OPEN', opensAt, closesAt };
}

/**
 * Returns the Vietnamese UI label for an event's check-in window.
 */
export function label(
  event: Pick<OrganizerEvent, 'startDate' | 'timezone'>,
  policy: CheckInPolicy,
  nowMs = Date.now()
): string {
  const win = windowFor(event, policy, nowMs);

  if (win.status === 'OPEN') {
    return 'Đang mở check-in';
  }
  if (win.status === 'CLOSED') {
    return 'Đã đóng';
  }

  const opensAtIso = new Date(win.opensAt).toISOString();
  const formattedTime = formatTimeWithTimezone(opensAtIso, event.timezone || DEFAULT_TIMEZONE);
  return `Mở lúc ${formattedTime}`;
}

/**
 * Determines whether an organizer can tap an event to open the check-in scanner.
 */
export function isSelectable(
  event: Pick<OrganizerEvent, 'startDate' | 'status' | 'isOnline'>,
  policy: CheckInPolicy,
  nowMs = Date.now()
): boolean {
  if (event.isOnline === true) {
    return false;
  }
  if (event.status?.toUpperCase() === 'CANCELLED') {
    return false;
  }
  return windowFor(event, policy, nowMs).status === 'OPEN';
}

/**
 * Filters out online and cancelled events, and (given the policy) events whose check-in
 * window has already closed, then sorts ascending by startDate.
 */
export function filterEvents(
  events: OrganizerEvent[],
  policy?: CheckInPolicy,
  nowMs = Date.now()
): OrganizerEvent[] {
  return events
    .filter(
      (event) => event.isOnline !== true && event.status?.toUpperCase() !== 'CANCELLED'
    )
    .filter((event) => !policy || windowFor(event, policy, nowMs).status !== 'CLOSED')
    .sort((a, b) => {
      const timeA = new Date(a.startDate).getTime();
      const timeB = new Date(b.startDate).getTime();
      if (Number.isNaN(timeA) && Number.isNaN(timeB)) return 0;
      if (Number.isNaN(timeA)) return 1;
      if (Number.isNaN(timeB)) return -1;
      return timeA - timeB;
    });
}
