/**
 * Unit Tests for Organizer Check-in Feature: Endpoints, Window Logic & Filtering (MB-02)
 */

import assert from 'node:assert/strict';
import { API_ENDPOINTS } from '../../src/constants/apiEndpoints';
import {
  filterEvents,
  isSelectable,
  label,
  windowFor,
} from '../../src/features/checkin/checkinWindow';
import { checkinService, isNetworkFailure } from '../../src/features/checkin/checkinService';
import { HttpError } from '../../src/services/apiClient';
import type { CheckInPolicy, OrganizerEvent } from '../../src/features/checkin/types';

console.log('=== RUNNING CHECK-IN ORGANIZER UNIT TESTS ===\n');

// 1. API_ENDPOINTS.CHECKIN contract
assert.strictEqual(API_ENDPOINTS.CHECKIN.ORGANIZER_EVENTS, '/organizer/events');
assert.strictEqual(API_ENDPOINTS.CHECKIN.POLICY, '/tickets/check-in-policy');
assert.strictEqual(
  API_ENDPOINTS.CHECKIN.METRICS('evt-123'),
  '/organizer/events/evt-123/ticket-metrics'
);
assert.strictEqual(API_ENDPOINTS.CHECKIN.SUBMIT, '/tickets/check-in');

// 2. Window boundaries inclusive (driven strictly by policy, non-default values 120m / 45m)
const customPolicy: CheckInPolicy = {
  opensBeforeMinutes: 120,
  closesAfterStartMinutes: 45,
};
const startIso = '2026-12-01T10:00:00Z';
const startMs = new Date(startIso).getTime();
const expectedOpensAt = startMs - 120 * 60_000; // 08:00:00Z (15:00 Asia/Ho_Chi_Minh)
const expectedClosesAt = startMs + 45 * 60_000; // 10:45:00Z

const baseEvent: OrganizerEvent = {
  id: 'evt-1',
  title: 'Tech Gala',
  status: 'PUBLISHED',
  startDate: startIso,
  endDate: '2026-12-01T14:00:00Z',
  venue: 'SECC',
  isOnline: false,
  timezone: 'Asia/Ho_Chi_Minh',
};

// 1ms before opensAt -> NOT_OPEN
assert.deepStrictEqual(windowFor(baseEvent, customPolicy, expectedOpensAt - 1), {
  status: 'NOT_OPEN',
  opensAt: expectedOpensAt,
  closesAt: expectedClosesAt,
});

// Exact opensAt -> OPEN (inclusive)
assert.deepStrictEqual(windowFor(baseEvent, customPolicy, expectedOpensAt), {
  status: 'OPEN',
  opensAt: expectedOpensAt,
  closesAt: expectedClosesAt,
});

// Mid-window -> OPEN
assert.strictEqual(windowFor(baseEvent, customPolicy, startMs).status, 'OPEN');

// Exact closesAt -> OPEN (inclusive)
assert.deepStrictEqual(windowFor(baseEvent, customPolicy, expectedClosesAt), {
  status: 'OPEN',
  opensAt: expectedOpensAt,
  closesAt: expectedClosesAt,
});

// 1ms after closesAt -> CLOSED
assert.deepStrictEqual(windowFor(baseEvent, customPolicy, expectedClosesAt + 1), {
  status: 'CLOSED',
  opensAt: expectedOpensAt,
  closesAt: expectedClosesAt,
});

// 3. Labels
assert.strictEqual(label(baseEvent, customPolicy, expectedOpensAt - 1), 'Mở lúc 15:00');
assert.strictEqual(label(baseEvent, customPolicy, expectedOpensAt), 'Đang mở check-in');
assert.strictEqual(label(baseEvent, customPolicy, expectedClosesAt), 'Đang mở check-in');
assert.strictEqual(label(baseEvent, customPolicy, expectedClosesAt + 1), 'Đã đóng');

// 4. Selectability
assert.strictEqual(isSelectable(baseEvent, customPolicy, expectedOpensAt), true);
assert.strictEqual(isSelectable(baseEvent, customPolicy, expectedOpensAt - 1), false);
assert.strictEqual(isSelectable(baseEvent, customPolicy, expectedClosesAt + 1), false);
assert.strictEqual(
  isSelectable({ ...baseEvent, isOnline: true }, customPolicy, expectedOpensAt),
  false
);
assert.strictEqual(
  isSelectable({ ...baseEvent, status: 'CANCELLED' }, customPolicy, expectedOpensAt),
  false
);

// 5. Filtering & sorting (drops isOnline === true and CANCELLED, sorts by startDate ascending)
const mixedEvents: OrganizerEvent[] = [
  {
    id: 'evt-late',
    title: 'Later Offline Event',
    status: 'ON_SALE',
    startDate: '2026-12-05T10:00:00Z',
    isOnline: false,
  },
  {
    id: 'evt-online',
    title: 'Online Webinar',
    status: 'ON_SALE',
    startDate: '2026-12-02T10:00:00Z',
    isOnline: true,
  },
  {
    id: 'evt-cancelled',
    title: 'Cancelled Expo',
    status: 'CANCELLED',
    startDate: '2026-12-01T10:00:00Z',
    isOnline: false,
  },
  {
    id: 'evt-early',
    title: 'Early Offline Event',
    status: 'PUBLISHED',
    startDate: '2026-12-03T09:00:00Z',
    isOnline: false,
  },
];

const filtered = filterEvents(mixedEvents);
assert.deepStrictEqual(
  filtered.map((e) => e.id),
  ['evt-early', 'evt-late']
);

// 5b. With the policy, an event whose check-in window already closed is hidden; open and
// not-yet-open ones stay. customPolicy closes check-in 45 minutes after start.
const nowForWindow = Date.parse('2026-12-03T09:50:00Z');
const withWindow = filterEvents(mixedEvents, customPolicy, nowForWindow);
assert.deepStrictEqual(
  withWindow.map((e) => e.id),
  ['evt-late']
);

// 6. Network failure classification
assert.strictEqual(isNetworkFailure(new Error('Network request failed')), true);
assert.strictEqual(isNetworkFailure(new HttpError(409, 'CHECKIN_NOT_OPEN')), false);

// 7. Service calls route through Gateway endpoints
const originalFetch = globalThis.fetch;
const recordedCalls: Array<{ url: string; method: string; body?: string }> = [];

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input.toString();
  recordedCalls.push({
    url,
    method: init?.method ?? 'GET',
    body: typeof init?.body === 'string' ? init.body : undefined,
  });

  if (url.endsWith('/organizer/events')) {
    return new Response(JSON.stringify([baseEvent]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.endsWith('/tickets/check-in-policy')) {
    return new Response(JSON.stringify(customPolicy), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.endsWith('/organizer/events/evt-1/ticket-metrics')) {
    return new Response(JSON.stringify({ activeTickets: 100, checkedInTickets: 25 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (url.endsWith('/tickets/check-in')) {
    return new Response(
      JSON.stringify({
        ticketId: 'tkt-1',
        eventId: 'evt-1',
        ticketCode: 'TKT-001',
        holderName: 'Nguyen Van A',
        ticketTypeName: 'Standard',
        status: 'USED',
        checkedInAt: '2026-12-01T08:30:00Z',
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
  return new Response('{}', { status: 404 });
}) as typeof fetch;

try {
  const eventsRes = await checkinService.getOrganizerEvents();
  assert.strictEqual(eventsRes.length, 1);

  const policyRes = await checkinService.getCheckInPolicy();
  assert.deepStrictEqual(policyRes, customPolicy);

  const metricsRes = await checkinService.getEventTicketMetrics('evt-1');
  assert.strictEqual(metricsRes.checkedInTickets, 25);

  const checkInRes = await checkinService.submitCheckIn({ eventId: 'evt-1', token: 'PPQ1.test' });
  assert.strictEqual(checkInRes.ticketCode, 'TKT-001');

  assert.strictEqual(recordedCalls.length, 4);
  assert.ok(recordedCalls[0].url.endsWith('/api/v1/organizer/events'));
  assert.ok(recordedCalls[1].url.endsWith('/api/v1/tickets/check-in-policy'));
  assert.ok(recordedCalls[2].url.endsWith('/api/v1/organizer/events/evt-1/ticket-metrics'));
  assert.ok(recordedCalls[3].url.endsWith('/api/v1/tickets/check-in'));
  assert.strictEqual(recordedCalls[3].method, 'POST');
  assert.strictEqual(
    recordedCalls[3].body,
    JSON.stringify({ eventId: 'evt-1', token: 'PPQ1.test' })
  );
} finally {
  globalThis.fetch = originalFetch;
}

console.log('✓ ALL CHECK-IN ORGANIZER TESTS PASSED\n');
