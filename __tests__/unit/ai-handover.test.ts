/**
 * Unit tests for Mobile AI Handover (MB-03):
 * - AC-14: No handover request without explicit consent; summary shown is sent verbatim
 * - AC-15/16: Pure state helper reuses Idempotency-Key across retries; rotates only on content change, success, or close
 * - Partial handover (messageSent=false) shows retry message and never reports success
 * - aiService.handoverToHuman removes fake fallback and surfaces typed errors (422, 409, 429, 401)
 * - aiService.getHandover queries /chat/conversations/{id}/handovers/{operationId}
 */

import assert from 'node:assert/strict';
import {
  HANDOVER_PARTIAL_MESSAGE,
  HANDOVER_SUMMARY_MAX_CHARS,
  applyHandoverFailure,
  applyHandoverResult,
  beginHandoverSubmit,
  canSubmitHandover,
  closeHandoverDialog,
  createInitialHandoverState,
  offersHandover,
  openHandoverDialog,
  questionBefore,
  handoverKeyFor,
  prefillHandoverSummary,
  setHandoverConsent,
  updateHandoverContent,
} from '../../src/services/aiHandoverState';
import {
  AiHandoverError,
  aiService,
  getHandoverErrorMessage,
  toAiHandoverError,
} from '../../src/services/aiService';
import { HttpError } from '../../src/services/apiClient';
import { API_ENDPOINTS } from '../../src/constants/apiEndpoints';

console.log('\n=== RUNNING AI HANDOVER UNIT TESTS (MB-03) ===\n');

// 1. Prefill summary trims and caps at 2000 chars without model call
{
  const longText = 'A'.repeat(2500);
  const prefilled = prefillHandoverSummary(`  ${longText}  `);
  assert.equal(prefilled.length, HANDOVER_SUMMARY_MAX_CHARS);
  assert.equal(prefillHandoverSummary(null), '');
  assert.equal(prefillHandoverSummary('   '), '');
}

// 2. AC-14: Consent switch required before submit; toggling consent preserves key
{
  const initial = createInitialHandoverState({ eventId: 'ev-1' });
  let state = openHandoverDialog(initial, {
    eventId: 'ev-1',
    lastUserQuestion: 'Tôi cần hỗ trợ hoàn vé',
  });
  const sessionKey = state.idempotencyKey;
  assert.ok(sessionKey.length > 0 && sessionKey.length <= 64);
  assert.equal(state.consent, false);
  assert.equal(canSubmitHandover(state), false);

  state = setHandoverConsent(state, true);
  assert.equal(state.idempotencyKey, sessionKey);
  assert.equal(canSubmitHandover(state), true);

  // Empty summary or empty eventId blocks submission even with consent;
  // changing eventId, topic, or summary resets consent to false
  const noEvent = updateHandoverContent(state, { eventId: '' });
  assert.equal(noEvent.consent, false);
  assert.equal(canSubmitHandover(noEvent), false);

  const reconsented = setHandoverConsent(
    updateHandoverContent(noEvent, { eventId: 'ev-1' }),
    true
  );
  assert.equal(reconsented.consent, true);

  const topicChanged = updateHandoverContent(reconsented, { topic: 'OTHER' });
  assert.equal(topicChanged.consent, false);
  assert.equal(canSubmitHandover(topicChanged), false);

  const reconsented2 = setHandoverConsent(topicChanged, true);
  const blankSummary = updateHandoverContent(reconsented2, { summary: '   ' });
  assert.equal(blankSummary.consent, false);
  assert.equal(canSubmitHandover(blankSummary), false);
}

// 3. AC-15/16: Key reused on retry; rotated only on content change, success, or close
{
  let state = openHandoverDialog(createInitialHandoverState(), {
    eventId: 'ev-1',
    lastUserQuestion: 'Câu hỏi ban đầu',
  });
  state = setHandoverConsent(state, true);
  const key1 = state.idempotencyKey;

  // No-op update keeps key
  state = updateHandoverContent(state, { summary: 'Câu hỏi ban đầu' });
  assert.equal(state.idempotencyKey, key1);

  // Submitting and receiving messageSent=false keeps key1 and shows retry message
  state = beginHandoverSubmit(state);
  assert.equal(state.idempotencyKey, key1);
  const partial = applyHandoverResult(state, {
    operationId: 'op-1',
    targetConversationId: 'conv-human-1',
    messageSent: false,
    status: 'CONVERSATION_CREATED',
  });
  assert.equal(partial.completed, false);
  assert.equal(partial.state.isOpen, true);
  assert.equal(partial.state.idempotencyKey, key1);
  assert.equal(partial.state.canRetrySameKey, true);
  assert.equal(partial.state.errorMessage, HANDOVER_PARTIAL_MESSAGE);
  assert.equal(partial.state.errorMessage?.toLowerCase().includes('đã gửi'), false);

  // Network/HTTP failure also keeps key1
  state = beginHandoverSubmit(partial.state);
  state = applyHandoverFailure(state, { message: 'Lỗi mạng', code: 'NETWORK_ERROR' });
  assert.equal(state.idempotencyKey, key1);
  assert.equal(state.canRetrySameKey, true);

  // Changing content (topic/summary/eventId) rotates to a new key and resets consent
  state = updateHandoverContent(state, { topic: 'REFUND_SUPPORT' });
  const key2 = state.idempotencyKey;
  assert.notEqual(key2, key1);
  assert.equal(state.consent, false);
  assert.equal(state.canRetrySameKey, false);

  // Success (messageSent=true) closes dialog and rotates key
  state = setHandoverConsent(state, true);
  state = beginHandoverSubmit(state);
  const success = applyHandoverResult(state, {
    operationId: 'op-2',
    targetConversationId: 'conv-human-1',
    targetMessageId: 'msg-1',
    messageSent: true,
    status: 'DELIVERED',
  });
  assert.equal(success.completed, true);
  assert.equal(success.state.isOpen, false);
  assert.notEqual(success.state.idempotencyKey, key2);

  // Closing dialog rotates key
  const reopened = openHandoverDialog(success.state, {
    eventId: 'ev-2',
    lastUserQuestion: 'Câu hỏi khác',
  });
  const key3 = reopened.idempotencyKey;
  const closed = closeHandoverDialog(reopened);
  assert.equal(closed.isOpen, false);
  assert.notEqual(closed.idempotencyKey, key3);
}

// 4. aiService.handoverToHuman sends Idempotency-Key & exact body, and surfaces typed errors
async function runServiceTests() {
  const originalFetch = globalThis.fetch;
  try {
    // 4a. Rejects missing consent before making network call
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        aiService.handoverToHuman(
          'conv-1',
          {
            eventId: 'ev-1',
            topic: 'TICKET_INFO',
            summary: 'Tóm tắt',
            shareSummary: false as unknown as true,
          },
          'key-no-consent'
        ),
      (err: unknown) =>
        err instanceof AiHandoverError && err.status === 422 && err.code === 'AI_INPUT_INVALID'
    );
    assert.equal(fetchCalled, false);

    // 4b. Sends Idempotency-Key and verbatim summary
    let capturedUrl = '';
    let capturedHeaders: Headers | null = null;
    let capturedBody = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedHeaders = new Headers(init?.headers);
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          operationId: 'op-123',
          sourceConversationId: 'conv-1',
          targetConversationId: 'conv-human-9',
          targetMessageId: 'msg-9',
          messageSent: true,
          status: 'DELIVERED',
          version: 1,
          errorCode: null,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const exactSummary = '  Giữ nguyên khoảng trắng và nội dung  ';
    const res = await aiService.handoverToHuman(
      'conv-1',
      {
        eventId: 'ev-1',
        topic: 'EVENT_PROGRAM',
        summary: exactSummary,
        shareSummary: true,
      },
      'ho_test_key_1'
    );
    assert.ok(capturedUrl.endsWith(API_ENDPOINTS.AI.HANDOVER('conv-1')));
    assert.equal(capturedHeaders!.get('Idempotency-Key'), 'ho_test_key_1');
    assert.deepEqual(JSON.parse(capturedBody), {
      eventId: 'ev-1',
      topic: 'EVENT_PROGRAM',
      summary: exactSummary,
      shareSummary: true,
    });
    assert.equal(res.messageSent, true);
    assert.equal(res.targetConversationId, 'conv-human-9');

    // 4c. Typed errors: 422 AI_INPUT_INVALID, 409 HANDOVER_UNAVAILABLE, 409 IDEMPOTENCY_CONFLICT, 429 PRE_SALE_DAILY_LIMIT
    const errorCases: { status: number; bodyCode?: string; expectedCode: string }[] = [
      { status: 422, bodyCode: 'AI_INPUT_INVALID', expectedCode: 'AI_INPUT_INVALID' },
      { status: 409, bodyCode: 'HANDOVER_UNAVAILABLE', expectedCode: 'HANDOVER_UNAVAILABLE' },
      { status: 409, bodyCode: 'IDEMPOTENCY_CONFLICT', expectedCode: 'IDEMPOTENCY_CONFLICT' },
      { status: 429, expectedCode: 'PRE_SALE_DAILY_LIMIT' },
    ];

    for (const tc of errorCases) {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({ code: tc.bodyCode, message: 'Error' }),
          { status: tc.status, headers: { 'Content-Type': 'application/json', 'Retry-After': '60' } }
        )) as typeof fetch;

      await assert.rejects(
        () =>
          aiService.handoverToHuman(
            'conv-1',
            {
              eventId: 'ev-1',
              topic: 'OTHER',
              summary: 'Hỗ trợ',
              shareSummary: true,
            },
            'ho_test_err'
          ),
        (err: unknown) =>
          err instanceof AiHandoverError &&
          err.status === tc.status &&
          err.code === tc.expectedCode
      );
    }

    // 4d. 401 mapping via toAiHandoverError & user-facing messages
    const err401 = toAiHandoverError(new HttpError(401, 'Unauthorized'));
    assert.equal(err401.status, 401);
    assert.equal(err401.code, 'UNAUTHORIZED');
    assert.ok(getHandoverErrorMessage(err401).includes('đăng nhập'));

    // 4e. Network error is NOT swallowed into fake success
    globalThis.fetch = (async () => {
      throw new Error('Network down');
    }) as typeof fetch;

    await assert.rejects(
      () =>
        aiService.handoverToHuman(
          'conv-1',
          {
            eventId: 'ev-1',
            topic: 'OTHER',
            summary: 'Hỗ trợ',
            shareSummary: true,
          },
          'ho_test_net'
        ),
      (err: unknown) => err instanceof Error && err.message === 'Network down'
    );

    // 4f. getHandover calls GET /chat/conversations/{id}/handovers/{operationId}
    let getUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      getUrl = String(input);
      return new Response(
        JSON.stringify({
          operationId: 'op-123',
          sourceConversationId: 'conv-1',
          targetConversationId: 'conv-human-9',
          targetMessageId: null,
          messageSent: false,
          status: 'CONVERSATION_CREATED',
          version: 1,
          errorCode: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const op = await aiService.getHandover('conv-1', 'op-123');
    assert.ok(getUrl.endsWith(API_ENDPOINTS.AI.HANDOVER_DETAIL('conv-1', 'op-123')));
    assert.equal(op.operationId, 'op-123');
    assert.equal(op.messageSent, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Decision 2026-11-26 (same as web): no "Gặp BTC" header button and no offer under every answer;
// only under an answer the AI could not give (INSUFFICIENT_EVIDENCE), in an Event-context chat.
{
  const insufficient = { payload: { outcome: 'INSUFFICIENT_EVIDENCE' }, contentStatus: 'AVAILABLE' };
  assert.equal(offersHandover(insufficient, true), true);
  assert.equal(offersHandover(insufficient, false), false);
  assert.equal(offersHandover({ payload: { outcome: 'ANSWERED' } }, true), false);
  assert.equal(offersHandover({ payload: { outcome: 'NEEDS_CLARIFICATION' } }, true), false);
  assert.equal(offersHandover({ ...insufficient, contentStatus: 'REDACTED' }, true), false);
  assert.equal(offersHandover(null, true), false);
}

// The forwarded text is the question the unanswerable answer replied to, not the latest one.
{
  const thread = [
    { id: 'u1', senderRole: 'ATTENDEE', body: 'Có chỗ đậu xe không?' },
    { id: 'a1', senderRole: 'ASSISTANT', body: 'Chưa có thông tin.' },
    { id: 'u2', senderRole: 'ATTENDEE', body: 'Vé sắp tới của tôi?' },
    { id: 'a2', senderRole: 'ASSISTANT', body: '...' },
  ];
  assert.equal(questionBefore(thread, 'a1'), 'Có chỗ đậu xe không?');
  assert.equal(questionBefore(thread, 'a2'), 'Vé sắp tới của tôi?');
  assert.equal(questionBefore(thread, 'missing'), '');
}

// Same answer forwarded from web and mobile must not reach the organizer twice: the key is the
// answer's id, identical to web's, so the server replays the first forward.
{
  const id = '3f2b9c1e-8d4a-4b7e-9f10-2a6c5d7e8f90';
  assert.equal(handoverKeyFor(id), 'handover-' + id);
  assert.match(handoverKeyFor(id), /^[A-Za-z0-9._:-]{1,64}$/);
}

await runServiceTests();
console.log('✅ All AI handover unit tests passed!');
