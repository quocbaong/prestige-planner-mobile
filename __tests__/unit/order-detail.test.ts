/**
 * Unit tests for /orders/[id] order detail service and pure view-model helper.
 */

import assert from 'node:assert/strict';
import {
  buildOrderDetailViewModel,
  formatOrderAmount,
} from '../../src/features/orders/orderDetailViewModel';
import {
  ORDER_NOT_FOUND_MESSAGE,
  orderDetailService,
} from '../../src/features/orders/orderDetailService';
import { HttpError } from '../../src/services/apiClient';
import { saveTokens, clearTokens } from '../../src/services/storage/tokenStorage';
import { RegistrationDetailResponse } from '../../src/types/backendDtos';

const originalFetch = globalThis.fetch;

function makeRegistration(overrides: Partial<RegistrationDetailResponse> = {}): RegistrationDetailResponse {
  return {
    id: 'reg-order-001',
    orderNumber: 'ORD-2026-1001',
    eventId: 'evt-summit-2026',
    eventTitle: 'Prestige Tech Summit 2026',
    eventStartDate: '2026-12-20T09:00:00Z',
    eventEndDate: '2026-12-20T17:00:00Z',
    eventVenue: 'GEM Center, TP.HCM',
    eventCategory: 'TECH',
    attendeeId: 'user-owner-1',
    attendeeName: 'Nguyen Van A',
    attendeeEmail: 'owner@example.com',
    status: 'CONFIRMED',
    totalAmount: 1000000,
    discountAmount: 100000,
    finalAmount: 900000,
    currency: 'VND',
    createdAt: '2026-11-25T08:00:00Z',
    confirmedAt: '2026-11-25T08:05:00Z',
    paymentUrl: 'https://pay.example.invalid/secret-link',
    tickets: [
      {
        id: 'tkt-1',
        ticketCode: 'SECRET-CODE-1',
        ticketTypeName: 'VIP Pass',
        ticketPrice: 500000,
        status: 'ACTIVE',
        qrCodeToken: 'qr-secret-token-1',
        qrImageUrl: 'https://cdn.example.invalid/qr1.png',
      },
      {
        id: 'tkt-2',
        ticketCode: 'SECRET-CODE-2',
        ticketTypeName: 'Standard Pass',
        ticketPrice: 500000,
        status: 'ACTIVE',
        qrCodeToken: 'qr-secret-token-2',
        transferredAt: '2026-11-25T09:00:00Z',
        recipientName: 'Tran Thi B',
        recipientEmailMasked: 'b***@gmail.com',
      },
    ],
    ...overrides,
  };
}

async function runTests() {
  console.log('\n=== RUNNING ORDER DETAIL UNIT TESTS ===\n');

  // 1. View-model keeps status verbatim and strips QR / ticketCode / paymentUrl
  {
    const dto = makeRegistration();
    const vm = buildOrderDetailViewModel(dto);

    assert.strictEqual(vm.id, 'reg-order-001');
    assert.strictEqual(vm.orderNumber, 'ORD-2026-1001');
    assert.strictEqual(vm.eventId, 'evt-summit-2026');
    assert.strictEqual(vm.status, 'CONFIRMED', 'Status must remain verbatim CONFIRMED');
    assert.strictEqual(vm.totalAmount, 1000000);
    assert.strictEqual(vm.discountAmount, 100000);
    assert.strictEqual(vm.finalAmount, 900000);
    assert.strictEqual(vm.createdAt, '2026-11-25T08:00:00Z');
    assert.strictEqual(vm.confirmedAt, '2026-11-25T08:05:00Z');

    assert.strictEqual(vm.tickets.length, 2);
    assert.strictEqual(vm.tickets[0].id, 'tkt-1');
    assert.strictEqual(vm.tickets[0].ticketTypeName, 'VIP Pass');
    assert.strictEqual(vm.tickets[0].status, 'ACTIVE');
    assert.strictEqual(vm.tickets[0].transfer.isTransferred, false);
    assert.strictEqual(vm.tickets[0].transfer.label, 'Chưa chuyển nhượng');

    assert.strictEqual(vm.tickets[1].id, 'tkt-2');
    assert.strictEqual(vm.tickets[1].transfer.isTransferred, true);
    assert.strictEqual(vm.tickets[1].transfer.label, 'Đã chuyển nhượng');
    assert.strictEqual(vm.tickets[1].transfer.transferredAt, '2026-11-25T09:00:00Z');
    assert.strictEqual(vm.tickets[1].transfer.recipientDisplay, 'Tran Thi B • b***@gmail.com');

    const serialized = JSON.stringify(vm);
    assert.ok(!serialized.includes('SECRET-CODE-1'), 'ticketCode must not appear in view model');
    assert.ok(!serialized.includes('SECRET-CODE-2'), 'ticketCode must not appear in view model');
    assert.ok(!serialized.includes('qr-secret-token'), 'qrCodeToken must not appear in view model');
    assert.ok(!serialized.includes('qrImageUrl'), 'qrImageUrl must not appear in view model');
    assert.ok(!serialized.includes('paymentUrl'), 'paymentUrl must not appear in view model');
    console.log('✓ 1. View-model preserves verbatim status, transfer state, and omits QR/ticketCode.');
  }

  // 2. Amount formatting
  {
    assert.strictEqual(formatOrderAmount(0, 'VND'), 'Miễn phí');
    assert.ok(formatOrderAmount(900000, 'VND').includes('900'));
    assert.ok(formatOrderAmount(900000, 'USD').endsWith('USD'));
    console.log('✓ 2. Amount formatting verified.');
  }

  // 3. Service returns FOUND for caller's order
  {
    const dto = makeRegistration({ status: 'PENDING' });
    let capturedUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(JSON.stringify(dto), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const result = await orderDetailService.getOrderDetail('reg-order-001');
      assert.ok(
        capturedUrl.endsWith('/attendee/registrations/reg-order-001'),
        `Expected existing registration detail endpoint, got ${capturedUrl}`
      );
      assert.strictEqual(result.status, 'FOUND');
      if (result.status === 'FOUND') {
        assert.strictEqual(result.order.status, 'PENDING');
      }
      console.log('✓ 3. Service loads caller order from existing registration detail endpoint.');
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  // 4. Service maps 403 and 404 to identical generic not-found state
  {
    for (const statusCode of [403, 404]) {
      globalThis.fetch = (async () => {
        return new Response(JSON.stringify({ message: 'Forbidden or missing' }), {
          status: statusCode,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      try {
        const result = await orderDetailService.getOrderDetail('other-user-order');
        assert.deepStrictEqual(result, {
          status: 'NOT_FOUND',
          message: ORDER_NOT_FOUND_MESSAGE,
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
    console.log('✓ 4. 403 and 404 both map to generic "Không tìm thấy đơn hàng" state.');
  }

  // 5. Empty orderId fails closed to NOT_FOUND without calling fetch
  {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    try {
      const result = await orderDetailService.getOrderDetail('   ');
      assert.strictEqual(fetchCalled, false);
      assert.deepStrictEqual(result, {
        status: 'NOT_FOUND',
        message: ORDER_NOT_FOUND_MESSAGE,
      });
      console.log('✓ 5. Empty orderId returns generic not-found without network call.');
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  // 6. 500 error returns ERROR state (not disguised as NOT_FOUND) and 401 rethrows
  {
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ message: 'Internal Server Error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const result = await orderDetailService.getOrderDetail('reg-order-001');
      assert.strictEqual(result.status, 'ERROR');
    } finally {
      globalThis.fetch = originalFetch;
    }

    await saveTokens('access-token-1', 'refresh-token-1');
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ message: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await assert.rejects(
        () => orderDetailService.getOrderDetail('reg-order-001'),
        (err: unknown) => err instanceof HttpError && err.status === 401
      );
      console.log('✓ 6. 500 returns ERROR state and 401 rethrows for session handling.');
    } finally {
      await clearTokens();
      globalThis.fetch = originalFetch;
    }
  }
}

await runTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
