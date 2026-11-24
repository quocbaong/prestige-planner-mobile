/**
 * Unit Tests for Check-in 401 Retry Error Preservation & Real Ticket Transfer/Revoke API
 */

import assert from 'node:assert/strict';
import { API_ENDPOINTS } from '../../src/constants/apiEndpoints';
import { checkinService, CheckInHttpError } from '../../src/features/checkin/checkinService';
import { ticketService, TicketConflictError } from '../../src/services/ticketService';
import { saveTokens, clearTokens } from '../../src/services/storage/tokenStorage';

console.log('=== RUNNING CHECK-IN RETRY & TICKET TRANSFER UNIT TESTS ===\n');

const originalFetch = globalThis.fetch;

// ==========================================
// 1. Check-in 401 -> token refresh -> 409 TICKET_ALREADY_CHECKED_IN preserves CheckInHttpError
// ==========================================
console.log('1. Testing submitCheckIn 401 refresh retry preserves CheckInHttpError details...');
{
  await saveTokens('expired-access-token', 'valid-refresh-token');

  let checkInAttempts = 0;
  let refreshAttempts = 0;
  const checkedInAt = '2026-12-01T08:30:00Z';

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.endsWith(API_ENDPOINTS.AUTH.REFRESH)) {
      refreshAttempts += 1;
      return new Response(
        JSON.stringify({
          accessToken: 'fresh-access-token',
          refreshToken: 'fresh-refresh-token',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith(API_ENDPOINTS.CHECKIN.SUBMIT)) {
      checkInAttempts += 1;
      if (checkInAttempts === 1) {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          code: 'TICKET_ALREADY_CHECKED_IN',
          message: 'Ticket already checked in',
          checkedInAt,
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    let caught: unknown;
    try {
      await checkinService.submitCheckIn({ eventId: 'evt-1', token: 'PPQ1.test' });
    } catch (err) {
      caught = err;
    }

    assert.ok(caught instanceof CheckInHttpError, 'Error must be an instance of CheckInHttpError');
    assert.strictEqual(caught.status, 409);
    assert.strictEqual(caught.code, 'TICKET_ALREADY_CHECKED_IN');
    assert.strictEqual(caught.checkedInAt, checkedInAt);
    assert.strictEqual(refreshAttempts, 1);
    assert.strictEqual(checkInAttempts, 2);
    console.log('   ✓ CheckInHttpError preserved code and checkedInAt after 401 retry.');
  } finally {
    globalThis.fetch = originalFetch;
    await clearTokens();
  }
}

// ==========================================
// 2. Ticket Transfer & Revoke API endpoints and error preservation
// ==========================================
console.log('2. Testing ticketService.transferTicket and revokeTransfer...');
{
  assert.strictEqual(API_ENDPOINTS.TARGET_6B.TRANSFER('TKT-001'), '/tickets/TKT-001/transfer');
  assert.strictEqual(
    API_ENDPOINTS.TARGET_6B.REVOKE_TRANSFER('TKT-001'),
    '/tickets/TKT-001/revoke-transfer'
  );

  await saveTokens('valid-access-token', 'valid-refresh-token');
  const recorded: Array<{ url: string; method: string; body?: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const body = typeof init?.body === 'string' ? init.body : undefined;
    recorded.push({ url, method: init?.method ?? 'GET', body });

    if (url.endsWith('/tickets/TKT-OK/transfer')) {
      return new Response(
        JSON.stringify({
          id: 'tkt-1',
          ticketCode: 'TKT-OK',
          status: 'ACTIVE',
          holderEmail: 'friend@example.com',
          holderName: 'Ban Be',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/tickets/TKT-LOCKED/transfer')) {
      return new Response(
        JSON.stringify({
          code: 'TRANSFER_LOCKED',
          message: 'Transfer is locked',
          lockedFrom: '2026-12-01T07:00:00Z',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/tickets/TKT-OK/revoke-transfer')) {
      return new Response(
        JSON.stringify({
          id: 'tkt-1',
          ticketCode: 'TKT-OK',
          status: 'ACTIVE',
          holderEmail: 'owner@example.com',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    const transferred = await ticketService.transferTicket('TKT-OK', {
      recipientEmail: 'friend@example.com',
      recipientName: 'Ban Be',
      eventTitle: 'Tech Summit',
    });
    assert.strictEqual(transferred.holderEmail, 'friend@example.com');
    assert.strictEqual(recorded[0].method, 'POST');
    const sentBody = JSON.parse(recorded[0].body || '{}');
    assert.strictEqual(sentBody.recipientEmail, 'friend@example.com');
    assert.strictEqual(sentBody.recipientName, 'Ban Be');
    assert.strictEqual(sentBody.eventTitle, 'Tech Summit');
    assert.strictEqual('seatNumber' in sentBody, false, 'Omitted fields must not be sent');

    let lockedErr: unknown;
    try {
      await ticketService.transferTicket('TKT-LOCKED', { recipientEmail: 'friend@example.com' });
    } catch (err) {
      lockedErr = err;
    }
    assert.ok(lockedErr instanceof TicketConflictError, 'Transfer lock must throw TicketConflictError');
    assert.strictEqual(lockedErr.status, 409);
    assert.strictEqual(lockedErr.code, 'TRANSFER_LOCKED');
    assert.strictEqual(lockedErr.lockedFrom, '2026-12-01T07:00:00Z');

    const revoked = await ticketService.revokeTransfer('TKT-OK');
    assert.strictEqual(revoked.holderEmail, 'owner@example.com');
    assert.strictEqual(recorded[2].method, 'POST');
    assert.strictEqual(recorded[2].body, '{}');

    console.log('   ✓ transferTicket and revokeTransfer work and preserve TRANSFER_LOCKED details.');
  } finally {
    globalThis.fetch = originalFetch;
    await clearTokens();
  }
}

console.log('\n✓ ALL CHECK-IN RETRY & TICKET TRANSFER TESTS PASSED\n');
