/**
 * Unit Tests for QR Scan Deduplication & Result Mapping (MB-03)
 * Must not import expo-camera.
 */

import assert from 'node:assert/strict';
import { CheckInHttpError } from '../../src/features/checkin/checkinService';
import {
  mapResult,
  SCAN_DEDUP_WINDOW_MS,
  shouldIgnore,
} from '../../src/features/checkin/scanLogic';
import type { CheckInResult } from '../../src/features/checkin/types';

console.log('=== RUNNING CHECK-IN SCAN UNIT TESTS ===\n');

// 1. shouldIgnore: lock & 3 s deduplication window
assert.strictEqual(SCAN_DEDUP_WINDOW_MS, 3000);
assert.strictEqual(shouldIgnore('PPQ1.abc', null, 10_000, false), false);
assert.strictEqual(shouldIgnore('PPQ1.abc', null, 10_000, true), true);
assert.strictEqual(shouldIgnore('', null, 10_000, false), true);
assert.strictEqual(shouldIgnore('   ', null, 10_000, false), true);

const last = { data: 'PPQ1.abc', atMs: 10_000 };
assert.strictEqual(shouldIgnore('PPQ1.abc', last, 10_000, false), true);
assert.strictEqual(shouldIgnore('PPQ1.abc', last, 12_999, false), true);
assert.strictEqual(shouldIgnore('PPQ1.abc', last, 13_000, false), false);
assert.strictEqual(shouldIgnore('PPQ1.xyz', last, 10_500, false), false);

// 2. mapResult: success -> green
const successRes: CheckInResult = {
  ticketId: 'tkt-1',
  eventId: 'evt-1',
  ticketCode: 'TKT-001',
  holderName: 'Nguyen Van A',
  ticketTypeName: 'VIP',
  status: 'USED',
  checkedInAt: '2026-12-01T08:30:00Z',
};
assert.deepStrictEqual(mapResult(successRes), {
  tone: 'green',
  title: 'Mời vào',
  detail: 'Nguyen Van A • VIP',
});

// 3. mapResult: TICKET_ALREADY_CHECKED_IN -> yellow with HH:mm
const alreadyErr = new CheckInHttpError(409, 'Ticket already checked in', {
  code: 'TICKET_ALREADY_CHECKED_IN',
  checkedInAt: '2026-12-01T08:30:00Z',
});
const alreadyMapped = mapResult(alreadyErr, 'Asia/Ho_Chi_Minh');
assert.strictEqual(alreadyMapped.tone, 'yellow');
assert.strictEqual(alreadyMapped.title, 'Đã check-in lúc 15:30');

// 4. mapResult: QR_INVALID & TICKET_NOT_VALID -> red 'Vé không hợp lệ'
for (const code of ['QR_INVALID', 'TICKET_NOT_VALID']) {
  const err = new CheckInHttpError(400, 'Invalid', { code });
  const mapped = mapResult(err);
  assert.strictEqual(mapped.tone, 'red');
  assert.strictEqual(mapped.title, 'Vé không hợp lệ');
}

// 5. mapResult: QR_EXPIRED -> red 'Mã QR đã hết hạn'
{
  const err = new CheckInHttpError(400, 'Expired', { code: 'QR_EXPIRED' });
  const mapped = mapResult(err);
  assert.strictEqual(mapped.tone, 'red');
  assert.strictEqual(mapped.title, 'Mã QR đã hết hạn');
}

// 6. mapResult: CHECKIN_NOT_OPEN & CHECKIN_CLOSED -> red 'Ngoài giờ check-in' showing opensAt/closesAt
for (const code of ['CHECKIN_NOT_OPEN', 'CHECKIN_CLOSED']) {
  const err = new CheckInHttpError(409, 'Outside window', {
    code,
    opensAt: '2026-12-01T07:00:00Z',
    closesAt: '2026-12-01T10:30:00Z',
  });
  const mapped = mapResult(err, 'Asia/Ho_Chi_Minh');
  assert.strictEqual(mapped.tone, 'red');
  assert.strictEqual(mapped.title, 'Ngoài giờ check-in');
  assert.ok(mapped.detail.includes('14:00'));
  assert.ok(mapped.detail.includes('17:30'));
}

// 7. mapResult: EVENT_CANCELLED -> red 'Sự kiện đã huỷ'
{
  const err = new CheckInHttpError(409, 'Cancelled', { code: 'EVENT_CANCELLED' });
  const mapped = mapResult(err);
  assert.strictEqual(mapped.tone, 'red');
  assert.strictEqual(mapped.title, 'Sự kiện đã huỷ');
}

console.log('✓ ALL CHECK-IN SCAN TESTS PASSED\n');
