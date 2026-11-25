/**
 * Unit tests for Mobile AI Answer Cards (MB-01):
 * - validateCards allowlist (<=10, type EVENT|ORDER|TICKET, routeKey, routeParams, title <=255)
 * - toRoute in-app Expo Router mapping (never a URL from payload)
 * - aiService message normalization & redaction clearing cards
 * - Friendly Vietnamese texts for AI_AUTHORIZATION_UNAVAILABLE and AI_CONTEXT_REVOKED
 */

import assert from 'node:assert/strict';
import {
  validateCards,
  toRoute,
  formatCardAsOfVi,
  cardLabels,
  answerSegments,
} from '../../src/services/aiCards';
import { getAiErrorMessage, normalizeAiMessage, pickOpenAiConversation } from '../../src/services/aiService';
import type { AiAnswerCard } from '../../src/types/backendDtos';

// Committed contract fixture from ai-answer-cards.example.json
const contractFixture = {
  schemaVersion: 1,
  turnId: '7c2c59d7-77b6-47f8-b537-8930bbd4ba27',
  runId: '7c2c59d7-77b6-47f8-b537-8930bbd4ba27',
  outcome: 'ANSWERED',
  citations: [],
  cards: [
    {
      type: 'TICKET',
      resourceId: 'ticket-1',
      title: 'General',
      status: 'ACTIVE',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'MY_TICKETS',
      routeParams: {
        registrationId: 'registration-1',
        ticketId: 'ticket-1',
      },
    },
    {
      type: 'EVENT',
      resourceId: 'event-1',
      title: 'Example Event',
      status: 'PUBLISHED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'EVENT_DETAILS',
      routeParams: {
        eventId: 'event-1',
      },
    },
  ],
};

console.log('\n=== RUNNING AI CARDS UNIT TESTS (MB-01) ===\n');

// 1. Validate committed contract fixture
{
  const cards = validateCards(contractFixture.cards);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].type, 'TICKET');
  assert.equal(cards[0].routeKey, 'MY_TICKETS');
  assert.equal(cards[0].status, 'ACTIVE');
  assert.equal(cards[1].type, 'EVENT');
  assert.equal(cards[1].routeKey, 'EVENT_DETAILS');
  assert.equal(cards[1].status, 'PUBLISHED');

  assert.deepEqual(toRoute(cards[0]), {
    pathname: '/tickets/[id]',
    params: { id: 'ticket-1' },
  });
  assert.deepEqual(toRoute(cards[1]), {
    pathname: '/events/[id]',
    params: { id: 'event-1' },
  });
}

// 2. ORDER_DETAILS and MY_TICKETS without ticketId fallback to tickets tab
{
  const cards = validateCards([
    {
      type: 'ORDER',
      resourceId: 'reg-99',
      title: 'Đơn hàng #PP-099',
      status: 'CONFIRMED',
      asOf: '2026-11-25T10:05:00Z',
      routeKey: 'ORDER_DETAILS',
      routeParams: {
        registrationId: 'reg-99',
      },
    },
    {
      type: 'TICKET',
      resourceId: 'ticket-group',
      title: 'Vé của tôi',
      status: 'ACTIVE',
      asOf: '2026-11-25T10:05:00Z',
      routeKey: 'MY_TICKETS',
      routeParams: {
        registrationId: 'reg-99',
      },
    },
  ]);

  assert.equal(cards.length, 2);
  assert.deepEqual(toRoute(cards[0]), {
    pathname: '/orders/[id]',
    params: { id: 'reg-99' },
  });
  assert.deepEqual(toRoute(cards[1]), {
    pathname: '/(tabs)/tickets',
  });
}

// 3. Drop unknown routeKey, mismatched type, invalid routeParams, long title, and extra URL fields
{
  const longTitle = 'A'.repeat(256);
  const cards = validateCards([
    {
      type: 'EVENT',
      resourceId: 'ev-1',
      title: 'Unknown Route',
      status: 'PUBLISHED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'EXTERNAL_URL',
      routeParams: { eventId: 'ev-1' },
      url: 'https://evil.example/phish',
    },
    {
      type: 'EVENT',
      resourceId: 'ev-2',
      title: 'Mismatched Type',
      status: 'CONFIRMED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'ORDER_DETAILS',
      routeParams: { registrationId: 'reg-1' },
    },
    {
      type: 'EVENT',
      resourceId: 'ev-3',
      title: 'Invalid Param Traversal',
      status: 'PUBLISHED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'EVENT_DETAILS',
      routeParams: { eventId: '../admin' },
    },
    {
      type: 'EVENT',
      resourceId: 'ev-4',
      title: longTitle,
      status: 'PUBLISHED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'EVENT_DETAILS',
      routeParams: { eventId: 'ev-4' },
    },
    {
      type: 'EVENT',
      resourceId: 'ev-5',
      title: 'Valid With Extra Url Stripped',
      status: 'PUBLISHED',
      asOf: '2026-11-25T10:00:00Z',
      routeKey: 'EVENT_DETAILS',
      routeParams: { eventId: 'ev-5', extra: 'ignored' },
      url: 'https://evil.example/redirect',
      qrToken: 'secret-qr',
    },
  ]);

  assert.equal(cards.length, 1);
  assert.equal(cards[0].resourceId, 'ev-5');
  assert.equal((cards[0] as unknown as Record<string, unknown>).url, undefined);
  assert.equal((cards[0] as unknown as Record<string, unknown>).qrToken, undefined);
  assert.deepEqual(cards[0].routeParams, { eventId: 'ev-5' });
  assert.deepEqual(toRoute(cards[0]), {
    pathname: '/events/[id]',
    params: { id: 'ev-5' },
  });
}

// 4. Cap at 10 cards max
{
  const twelve = Array.from({ length: 12 }, (_, i) => ({
    type: 'EVENT',
    resourceId: `ev-${i}`,
    title: `Event ${i}`,
    status: 'PUBLISHED',
    asOf: '2026-11-25T10:00:00Z',
    routeKey: 'EVENT_DETAILS',
    routeParams: { eventId: `ev-${i}` },
  }));
  const cards = validateCards(twelve);
  assert.equal(cards.length, 10);
  assert.equal(cards[9].resourceId, 'ev-9');
}

// 5. toRoute rejects unvalidated/tampered card
{
  const tampered = {
    type: 'EVENT',
    resourceId: 'ev-1',
    title: 'Bad',
    status: 'PUBLISHED',
    asOf: '2026-11-25T10:00:00Z',
    routeKey: 'EVENT_DETAILS',
    routeParams: { eventId: 'https://evil.example' },
  } as unknown as AiAnswerCard;
  assert.equal(toRoute(tampered), null);
}

// 6. normalizeAiMessage maps cards and clears them on REDACTED
{
  const normal = normalizeAiMessage({
    id: 'msg-1',
    sender_role: 'AI_ASSISTANT',
    body: 'Đây là vé của bạn.',
    payload: contractFixture,
  });
  assert.equal(normal.payload?.cards?.length, 2);

  const redacted = normalizeAiMessage({
    id: 'msg-1',
    sender_role: 'AI_ASSISTANT',
    contentStatus: 'REDACTED',
    body: null,
    payload: contractFixture,
  });
  assert.equal(redacted.contentStatus, 'REDACTED');
  assert.equal(redacted.body, '');
  assert.equal(redacted.payload, undefined);
}

// 7. Friendly Vietnamese error messages & asOf formatting
{
  const authUnavail = getAiErrorMessage('AI_AUTHORIZATION_UNAVAILABLE');
  assert.ok(authUnavail && authUnavail.includes('Bản nháp'));

  const ctxRevoked = getAiErrorMessage('AI_CONTEXT_REVOKED');
  assert.ok(ctxRevoked && ctxRevoked.includes('thu hồi'));

  assert.equal(getAiErrorMessage('UNKNOWN_CODE'), null);

  const formatted = formatCardAsOfVi('2026-11-25T10:00:00Z');
  assert.ok(formatted.length > 0);
}

// 8. Live 2026-11-25: ticket and Event cards looked alike with raw English codes; each card now
// names its kind and a Vietnamese status, same labels as web.
{
  assert.deepEqual(cardLabels({ type: 'TICKET', status: 'ACTIVE' }), { kind: 'Vé', status: 'Còn hiệu lực' });
  assert.deepEqual(cardLabels({ type: 'EVENT', status: 'PUBLISHED' }), { kind: 'Sự kiện', status: 'Đã công bố' });
  assert.deepEqual(cardLabels({ type: 'ORDER', status: 'PENDING' }), { kind: 'Đơn hàng', status: 'Chờ thanh toán' });
  assert.equal(cardLabels({ type: 'TICKET', status: 'PENDING' }).status, 'Chờ xác nhận');
  assert.equal(cardLabels({ type: 'TICKET', status: 'SOMETHING_NEW' }).status, 'SOMETHING_NEW');
}

// 9. Live 2026-11-25: web rendered **bold** and *italic* while mobile showed the raw asterisks.
{
  assert.deepEqual(answerSegments('Vé **CK 0117** lúc *01:17*'), [
    { text: 'Vé ', bold: false, italic: false },
    { text: 'CK 0117', bold: true, italic: false },
    { text: ' lúc ', bold: false, italic: false },
    { text: '01:17', bold: false, italic: true },
  ]);
  assert.deepEqual(answerSegments('plain'), [{ text: 'plain', bold: false, italic: false }]);
  assert.deepEqual(answerSegments('a ** b'), [{ text: 'a ** b', bold: false, italic: false }]);
}

// 10. Live 2026-11-26: "c***@example.test" lost its asterisks because "**" in the masked email
// opened bold that closed on the next line. Same rules as web answerMarkup.
{
  const text = 'cho Bạn Test 2 (c***@example.test) lúc 23:59\n- **CK 2309 Mở soát vé**: ACTIVE';
  const parts = answerSegments(text);
  assert.equal(parts.map((p) => p.text).join(''), text.replace('**CK 2309 Mở soát vé**', 'CK 2309 Mở soát vé'));
  assert.deepEqual(parts.filter((p) => p.bold).map((p) => p.text), ['CK 2309 Mở soát vé']);
  assert.ok(parts.some((p) => p.text.includes('c***@example.test')));
}

// 11. Live 2026-11-26: reopening the app always started an empty AI chat. A general AI
// conversation has context_id = its own id (context_type "AI"), and the old filter read any
// context_id as "tied to an Event", so it never reused one. Shape copied from the real list.
{
  const general = { id: 'c-general', type: 'AI_CHAT', aiLifecycle: 'OPEN', context: null,
    context_type: 'AI', context_id: 'c-general', event_id: null };
  const forEvent = { id: 'c-event', type: 'AI_CHAT', aiLifecycle: 'OPEN',
    context: { type: 'EVENT', eventId: 'evt-1' }, context_type: 'AI', context_id: 'c-event',
    event_id: 'evt-1' };
  const archived = { ...general, id: 'c-old', aiLifecycle: 'ARCHIVED' };
  assert.equal(pickOpenAiConversation([archived, forEvent, general])?.id, 'c-general');
  assert.equal(pickOpenAiConversation([general, forEvent], 'evt-1')?.id, 'c-event');
  assert.equal(pickOpenAiConversation([general], 'evt-2'), undefined);
}

console.log('✅ All AI cards unit tests passed!');
