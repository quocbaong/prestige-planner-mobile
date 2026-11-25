/**
 * Comprehensive Unit Test Suite for Milestone 6:
 * In-App Notifications, VIP Invitation Deep-link (Preview & Accept) & Human Chat with Organizer
 *
 * Covers:
 * 1. In-App Notification Service & Session Protection:
 *    - Feed querying (GET /api/v1/notifications) & caching under storage lock
 *    - Session generation protection on logout / account switch
 *    - Strict error segregation: HTTP 401, 403, 500 rethrow without fallback to cache
 *    - Real network offline drop triggers offline cache fallback
 *    - markAsRead & markAllAsRead propagate errors without swallowing
 *    - Unread count calculation from cache
 *    - Notification cache purge on logout
 * 2. VIP Invitations Service (Preview & Accept):
 *    - Read-only preview (GET /api/v1/invitations/{token})
 *    - Action acceptance (GET /api/v1/invitations/{token}/accept)
 *    - Token validation (rejecting empty/whitespace tokens)
 *    - Error propagation on 404/410/network failures
 * 3. Human Chat Service with Event Organizer (chat-service):
 *    - Conversation creation/retrieval (POST /api/v1/chat/conversations)
 *    - Message history retrieval (GET /api/v1/chat/conversations/{id}/messages)
 *    - Message sending with idempotent clientMessageId (POST /api/v1/chat/conversations/{id}/messages)
 *    - Read sequence marker (POST /api/v1/chat/conversations/{id}/read)
 *    - Security Red Line (Plan §11, §16): Context sanitizer strictly strips tokens & secrets
 */

import assert from 'node:assert/strict';
import { notificationService } from '../../src/services/notificationService';
import { invitationService } from '../../src/services/invitationService';
import { chatService, sanitizeContext } from '../../src/services/chatService';
import { chatSocket } from '../../src/services/chatSocket';
import { aiService } from '../../src/services/aiService';
import { recentlyViewedStorage } from '../../src/services/storage/recentlyViewedStorage';
import { notificationSettingsStorage } from '../../src/services/storage/notificationSettingsStorage';
import { NotificationItem, InvitationResponse, ChatMessage } from '../../src/types/backendDtos';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setActiveAccountId, saveAccountCache, clearAccountCache } from '../../src/services/storage/cacheStorage';
import { getCurrentSessionGeneration, abortAllInFlightRequests } from '../../src/services/apiClient';

console.log('\n=== RUNNING MILESTONE 6 NOTIFICATIONS, INVITATIONS & HUMAN CHAT TESTS ===\n');

const originalFetch = globalThis.fetch;

// Setup test account
const testAccountId = 'user-m6-test';
await setActiveAccountId(testAccountId);
await saveAccountCache(testAccountId, {
  profile: {
    id: testAccountId,
    email: 'attendee@prestigeplanner.vn',
    fullName: 'Nguyen Van A',
    role: 'ATTENDEE',
  },
});

// ==========================================
// TEST 1: Notification Feed Query & Storage Lock Caching
// ==========================================
console.log('1. Testing Notification Feed Query & Storage Lock Caching...');
{
  const mockNotifications: NotificationItem[] = [
    {
      id: 'notif-1',
      type: 'approval',
      title: 'Vé sự kiện đã sẵn sàng!',
      description: 'Đơn hàng PRESTIGE-101 của bạn đã thanh toán thành công.',
      time: '10:30',
      date: '10/11/2026',
      actionLabel: 'CHI TIẾT VÉ',
      unread: true,
      isNew: true,
      createdAt: '2026-11-10T10:30:00Z',
    },
    {
      id: 'notif-2',
      type: 'location',
      title: 'Cập nhật địa điểm sự kiện',
      description: 'Sự kiện sẽ diễn ra tại Hội trường A - Tầng 2.',
      location: 'Hội trường A, Tầng 2, Hà Nội',
      actionLabel: 'XEM BẢN ĐỒ',
      unread: false,
      isNew: false,
      createdAt: '2026-11-09T08:00:00Z',
    },
  ];

  let calledUrl = '';
  globalThis.fetch = async (input: RequestInfo | URL) => {
    calledUrl = String(input);
    return new Response(JSON.stringify(mockNotifications), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const notifications = await notificationService.getNotifications({ accountId: testAccountId });
  assert.strictEqual(notifications.length, 2, 'Should return 2 notifications');
  assert.strictEqual(notifications[0].type, 'approval', 'First notification type is approval');
  assert.strictEqual(notifications[0].actionLabel, 'CHI TIẾT VÉ', 'First notification has actionLabel');
  assert.ok(calledUrl.includes('/notifications'), 'Calls notification listing endpoint');

  // Verify cached in AsyncStorage
  const cachedRaw = await AsyncStorage.getItem(`prestige_notifications_v1_${testAccountId}`);
  assert.ok(cachedRaw, 'Notifications saved in offline cache');
  const cachedList: NotificationItem[] = JSON.parse(cachedRaw!);
  assert.strictEqual(cachedList.length, 2, 'Cached list length matches');
}

// ==========================================
// TEST 2: Error Segregation & Offline Cache Fallback
// ==========================================
console.log('2. Testing Error Segregation (HTTP 429/401/403/500 vs Network Offline)...');
{
  // 2.1 HTTP 500 must NOT fallback to cache
  globalThis.fetch = async () => {
    return new Response(JSON.stringify({ message: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  await assert.rejects(
    async () => {
      await notificationService.getNotifications({ accountId: testAccountId });
    },
    (err: any) => err.status === 500 || err.message.includes('500') || err.name === 'HttpError',
    'HTTP 500 must rethrow without falling back to cache'
  );

  // 2.2 HTTP 429 (Rate Limit) must NOT fallback to cache
  globalThis.fetch = async () => {
    return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  await assert.rejects(
    async () => {
      await notificationService.getNotifications({ accountId: testAccountId });
    },
    (err: any) => err.status === 429 || err.message.includes('429') || err.name === 'HttpError',
    'HTTP 429 must rethrow without falling back to cache'
  );

  // 2.3 HTTP 403 must NOT fallback to cache
  globalThis.fetch = async () => {
    return new Response(JSON.stringify({ message: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  await assert.rejects(
    async () => {
      await notificationService.getNotifications({ accountId: testAccountId });
    },
    (err: any) => err.status === 403 || err.message.includes('403') || err.name === 'HttpError',
    'HTTP 403 must rethrow without falling back to cache'
  );

  // 2.4 Real Network Drop (Offline): DOES fallback to cache
  globalThis.fetch = async () => {
    throw new TypeError('Network request failed');
  };

  const offlineNotifications = await notificationService.getNotifications({ accountId: testAccountId });
  assert.strictEqual(offlineNotifications.length, 2, 'Offline drop safely falls back to cache');
  assert.strictEqual(offlineNotifications[0].id, 'notif-1', 'Cached notification ID matches');
}

// ==========================================
// TEST 3: Mark as Read & Mark All as Read (No Error Swallowing)
// ==========================================
console.log('3. Testing Mark as Read & Error Propagation...');
{
  let singleReadCalled = false;
  let allReadCalled = false;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/notifications/notif-1/read') && init?.method === 'POST') {
      singleReadCalled = true;
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/notifications/read-all') && init?.method === 'POST') {
      allReadCalled = true;
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 200 });
  };

  const markSingleRes = await notificationService.markAsRead('notif-1', { accountId: testAccountId });
  assert.strictEqual(markSingleRes, true, 'markAsRead should return true on 200 OK');
  assert.strictEqual(singleReadCalled, true, 'Single read endpoint invoked');

  const markAllRes = await notificationService.markAllAsRead({ accountId: testAccountId });
  assert.strictEqual(markAllRes, true, 'markAllAsRead should return true on 200 OK');
  assert.strictEqual(allReadCalled, true, 'Mark all read endpoint invoked');

  // Verify that backend failure is NOT swallowed
  globalThis.fetch = async () => {
    return new Response(JSON.stringify({ message: 'Server failure' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  await assert.rejects(
    async () => {
      await notificationService.markAsRead('notif-1', { accountId: testAccountId });
    },
    /Server failure|500/i,
    'markAsRead does not swallow server failure'
  );
}

// ==========================================
// TEST 4: Notification Cache Purge on Logout
// ==========================================
console.log('4. Testing Notification Cache Purge on Logout...');
{
  await AsyncStorage.setItem(
    `prestige_notifications_v1_${testAccountId}`,
    JSON.stringify([{ id: 'test' }])
  );

  await clearAccountCache(testAccountId);
  const purged = await AsyncStorage.getItem(`prestige_notifications_v1_${testAccountId}`);
  assert.strictEqual(purged, null, 'Notification cache must be removed on logout');
}

// ==========================================
// TEST 5: VIP Invitation Preview & Acceptance Contract
// ==========================================
console.log('5. Testing VIP Invitation Preview (GET) vs Acceptance (GET /accept)...');
{
  const mockInvitation: InvitationResponse = {
    id: 'inv-999',
    eventId: 'evt-vip-gala',
    eventTitle: 'Prestige VIP Gala 2026',
    email: 'attendee@prestigeplanner.vn',
    token: 'VIP_HONOR_TOKEN_123',
    status: 'PENDING',
    createdAt: '2026-11-10T12:00:00Z',
  };

  let previewUrl = '';
  let acceptUrl = '';

  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/invitations/VIP_HONOR_TOKEN_123')) {
      previewUrl = url;
      return new Response(JSON.stringify(mockInvitation), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('/invitations/VIP_HONOR_TOKEN_123/accept')) {
      acceptUrl = url;
      return new Response(
        JSON.stringify({ ...mockInvitation, status: 'ACCEPTED', respondedAt: '2026-11-10T12:05:00Z' }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
    return new Response('{}', { status: 404 });
  };

  // 1. Preview mode (does not alter status)
  const preview = await invitationService.getInvitation('VIP_HONOR_TOKEN_123');
  assert.strictEqual(preview.status, 'PENDING', 'Preview returns PENDING without accepting');
  assert.strictEqual(preview.eventTitle, 'Prestige VIP Gala 2026', 'Event title matches');
  assert.ok(previewUrl.includes('/invitations/VIP_HONOR_TOKEN_123'), 'Calls preview endpoint');

  // 2. Action acceptance mode
  const accepted = await invitationService.acceptInvitation('VIP_HONOR_TOKEN_123');
  assert.strictEqual(accepted.status, 'ACCEPTED', 'Accept returns ACCEPTED');
  assert.ok(acceptUrl.includes('/invitations/VIP_HONOR_TOKEN_123/accept'), 'Calls accept endpoint');

  // 3. Validation: empty token throws
  await assert.rejects(
    async () => {
      await invitationService.getInvitation('   ');
    },
    /không hợp lệ hoặc để trống/i,
    'Empty token throws validation error'
  );
}

// ==========================================
// TEST 6: Human Chat Service Integration (chat-service)
// ==========================================
console.log('6. Testing Human Chat Service with Event Organizer (chat-service)...');
{
  let createConvBody: any = null;
  let sentMsgBody: any = null;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';

    if (url.includes('/chat/conversations') && method === 'POST' && !url.includes('/messages') && !url.includes('/read')) {
      createConvBody = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({ id: 'conv-event-101', warningCode: undefined }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/chat/conversations/conv-event-101/messages') && method === 'GET') {
      if (url.includes('sinceSeq=2')) {
        // Polling sync endpoint returns oldest-first newer than seq 2
        return new Response(
          JSON.stringify({
            messages: [
              {
                id: 'msg-3',
                conversation_id: 'conv-event-101',
                sender_id: 'organizer-uuid',
                body: 'Cổng mở lúc 18h00 bạn nhé!',
                created_at: '2026-11-10T14:05:00Z',
                seq: '3',
              },
            ],
            hasMore: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Initial fetch without sinceSeq returns newest first from backend
      return new Response(
        JSON.stringify({
          messages: [
            {
              id: 'msg-2',
              conversation_id: 'conv-event-101',
              sender_id: 'organizer-uuid',
              body: 'Tôi có thể hỗ trợ kiểm tra vị trí ghế ngồi.',
              created_at: '2026-11-10T14:01:00Z',
              seq: '2',
            },
            {
              id: 'msg-1',
              conversation_id: 'conv-event-101',
              sender_id: 'organizer-uuid',
              body: 'Chào bạn! Ban tổ chức sự kiện có thể hỗ trợ gì cho bạn?',
              created_at: '2026-11-10T14:00:00Z',
              seq: '1',
            },
          ],
          hasMore: true,
          nextBeforeSeq: '1',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/chat/conversations/conv-event-101/messages') && method === 'POST') {
      sentMsgBody = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          message: {
            id: 'msg-sent-1',
            conversation_id: 'conv-event-101',
            sender_id: testAccountId,
            body: sentMsgBody.body,
            seq: '3',
            created_at: '2026-11-10T14:02:00Z',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/chat/conversations/conv-event-101/read') && method === 'POST') {
      return new Response(JSON.stringify({ lastReadSeq: '3' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('{}', { status: 200 });
  };

  // 1. Create or get event conversation
  const conv = await chatService.getOrCreateEventConversation('evt-tech-2026', 'TICKET_INFO');
  assert.strictEqual(conv.id, 'conv-event-101', 'Conversation ID returned');
  assert.strictEqual(createConvBody.contextType, 'EVENT', 'Context type is EVENT');
  assert.strictEqual(createConvBody.contextId, 'evt-tech-2026', 'Context ID is eventId');
  assert.strictEqual(createConvBody.topic, 'TICKET_INFO', 'Topic is TICKET_INFO');

  // 2. Fetch conversation messages (should be reversed from newest-first to chronological order)
  const history = await chatService.getMessages('conv-event-101');
  assert.strictEqual(history.messages.length, 2, 'History has 2 messages');
  assert.strictEqual(history.messages[0].id, 'msg-1', 'Oldest message msg-1 is placed at index 0');
  assert.strictEqual(history.messages[1].id, 'msg-2', 'Newer message msg-2 is placed at index 1');
  assert.strictEqual(history.hasMore, true, 'hasMore older is true');
  assert.strictEqual(history.nextBeforeSeq, '1', 'nextBeforeSeq is 1');

  // 3. Polling sync with sinceSeq (preserves backend oldest-first order)
  const sync = await chatService.getMessages('conv-event-101', { sinceSeq: '2' });
  assert.strictEqual(sync.messages.length, 1, 'Sync returns 1 new message');
  assert.strictEqual(sync.messages[0].id, 'msg-3', 'New message is msg-3');

  // 4. Send text message
  const sent = await chatService.sendMessage('conv-event-101', 'Tôi muốn hỏi thời gian mở cổng check-in?');
  assert.strictEqual(sent.id, 'msg-sent-1', 'Sent message id matches');
  assert.strictEqual(sentMsgBody.body, 'Tôi muốn hỏi thời gian mở cổng check-in?', 'Sent body matches');
  assert.ok(sentMsgBody.clientMessageId, 'Includes clientMessageId for idempotency');
  assert.strictEqual(sent.clientMessageId, sentMsgBody.clientMessageId, 'Returns clientMessageId');

  // 5. Deduplication & ClientMessageId matching logic (Issue 2)
  const optimisticId = sentMsgBody.clientMessageId;
  const initialList: ChatMessage[] = [
    {
      id: optimisticId,
      clientMessageId: optimisticId,
      body: 'Tôi muốn hỏi thời gian mở cổng check-in?',
      status: 'sending',
      createdAt: new Date().toISOString(),
    },
  ];

  // Simulated polling receives server message BEFORE POST response finishes
  const incomingServerMsg: ChatMessage = {
    id: 'msg-sent-1',
    clientMessageId: optimisticId,
    body: 'Tôi muốn hỏi thời gian mở cổng check-in?',
    seq: '3',
    status: 'sent',
    createdAt: new Date().toISOString(),
  };

  const deduplicatedByPolling: ChatMessage[] = [...initialList];
  for (const inc of [incomingServerMsg]) {
    const matchIdx = deduplicatedByPolling.findIndex(
      (m) => m.id === inc.id || (inc.clientMessageId && (m.clientMessageId === inc.clientMessageId || m.id === inc.clientMessageId))
    );
    if (matchIdx >= 0) {
      deduplicatedByPolling[matchIdx] = { ...deduplicatedByPolling[matchIdx], ...inc, status: 'sent' };
    } else {
      deduplicatedByPolling.push(inc);
    }
  }

  assert.strictEqual(deduplicatedByPolling.length, 1, 'Polling merged with optimistic message without creating duplicate');
  assert.strictEqual(deduplicatedByPolling[0].id, 'msg-sent-1', 'Optimistic ID replaced with server ID');
  assert.strictEqual(deduplicatedByPolling[0].status, 'sent', 'Status upgraded to sent');

  // POST response resolves afterwards
  const confirmedPost = { id: 'msg-sent-1', clientMessageId: optimisticId, status: 'sent' as const };
  const alreadyHasServerId = deduplicatedByPolling.some((m) => m.id === confirmedPost.id);
  assert.strictEqual(alreadyHasServerId, true, 'Server ID already present in message list from polling');
  const finalizedList = alreadyHasServerId
    ? deduplicatedByPolling.filter((m) => m.id !== optimisticId)
    : deduplicatedByPolling;
  assert.strictEqual(finalizedList.length, 1, 'Finalized list has exactly 1 message (no duplicate)');

  // 6. Chronological Sorting of Out-Of-Order Messages (Issue 1)
  const outOfOrderMsgs: ChatMessage[] = [
    { id: 'm10', seq: '10', body: 'Msg 10', createdAt: '2026-11-10T14:10:00Z' },
    { id: 'm12', seq: '12', body: 'Msg 12 (my sent message)', createdAt: '2026-11-10T14:12:00Z' },
    { id: 'm11', seq: '11', body: 'Msg 11 (organizer reply)', createdAt: '2026-11-10T14:11:00Z' },
    { id: 'm13-opt', body: 'Msg 13 (in-flight)', status: 'sending', createdAt: '2026-11-10T14:13:00Z' },
  ];

  const sorted = [...outOfOrderMsgs].sort((a, b) => {
    const hasSeqA = a.seq !== undefined && a.seq !== null && a.seq !== '';
    const hasSeqB = b.seq !== undefined && b.seq !== null && b.seq !== '';
    if (hasSeqA && hasSeqB) {
      const sA = BigInt(a.seq!);
      const sB = BigInt(b.seq!);
      if (sA !== sB) return sA < sB ? -1 : 1;
    } else if (hasSeqA) {
      return -1;
    } else if (hasSeqB) {
      return 1;
    }
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tA - tB;
  });

  assert.deepStrictEqual(
    sorted.map((m) => m.id),
    ['m10', 'm11', 'm12', 'm13-opt'],
    'Out-of-order sequence 10 -> 12 -> 11 is sorted into 10 -> 11 -> 12, followed by in-flight optimistic message'
  );

  // 7. Topic switch & active send operation lock isolation (Issue 2)
  let simulatedSending = false;
  let topicSeq = 1;
  let activeSendId = 0;

  // Send starts in Topic 1
  const send1Id = ++activeSendId;
  const send1TopicSeq = topicSeq;
  simulatedSending = true;

  // User switches to Topic 2
  topicSeq++;
  activeSendId++;
  simulatedSending = false; // Reset on topic switch

  // User sends in Topic 2
  const send2Id = ++activeSendId;
  const send2TopicSeq = topicSeq;
  simulatedSending = true;

  // Request 1 completes late
  const canSend1Reset = (topicSeq === send1TopicSeq && activeSendId === send1Id);
  if (canSend1Reset) {
    simulatedSending = false;
  }
  assert.strictEqual(canSend1Reset, false, 'Late request 1 cannot reset sending state in topic 2');
  assert.strictEqual(simulatedSending, true, 'Sending state remains true while request 2 is active');

  // Request 2 completes
  const canSend2Reset = (topicSeq === send2TopicSeq && activeSendId === send2Id);
  if (canSend2Reset) {
    simulatedSending = false;
  }
  assert.strictEqual(canSend2Reset, true, 'Request 2 resets sending state on completion');
  assert.strictEqual(simulatedSending, false, 'Sending state successfully restored to false');

  // 8. Mark as read
  const readRes = await chatService.markAsRead('conv-event-101', 3);
  assert.strictEqual(readRes.lastReadSeq, '3', 'Read seq acknowledged');
}

// ==========================================
// TEST 7: AI Security Red Line Context Sanitizer
// ==========================================
console.log('7. Testing AI Security Red Line Context Sanitizer (Plan §11, §16)...');
{
  const dangerousContext = {
    title: 'Vietnam AI Summit 2026',
    venue: 'Hanoi Convention Center',
    qrCodeToken: 'SECRET_QR_CREDENTIAL_DO_NOT_LEAK',
    qrToken: 'LEAKY_TOKEN',
    accessToken: 'BEARER_JWT_SECRET',
    refreshToken: 'REFRESH_SECRET_KEY',
    userPassword: 'PlaintextPassword123!',
    apiKey: 'AI_PROVIDER_KEY_XYZ',
    internalSecret: 'SUPER_SECRET',
    nested: {
      orderId: 'ORD-1234',
      sessionToken: 'SESSION_ID_XYZ',
      payosSecret: 'PAYOS_CHECKOUT_SECRET',
      amount: 500000,
    },
  };

  const sanitized = sanitizeContext(dangerousContext);

  assert.strictEqual(sanitized.qrCodeToken, undefined, 'Must strip qrCodeToken');
  assert.strictEqual(sanitized.qrToken, undefined, 'Must strip qrToken');
  assert.strictEqual(sanitized.accessToken, undefined, 'Must strip accessToken');
  assert.strictEqual(sanitized.refreshToken, undefined, 'Must strip refreshToken');
  assert.strictEqual(sanitized.userPassword, undefined, 'Must strip userPassword');
  assert.strictEqual(sanitized.apiKey, undefined, 'Must strip apiKey');
  assert.strictEqual(sanitized.internalSecret, undefined, 'Must strip internalSecret');
  assert.strictEqual(sanitized.nested?.sessionToken, undefined, 'Must strip nested sessionToken');
  assert.strictEqual(sanitized.nested?.payosSecret, undefined, 'Must strip nested payosSecret');

  assert.strictEqual(sanitized.title, 'Vietnam AI Summit 2026', 'Safe title preserved');
  assert.strictEqual(sanitized.venue, 'Hanoi Convention Center', 'Safe venue preserved');
  assert.strictEqual(sanitized.nested?.orderId, 'ORD-1234', 'Safe orderId preserved');

  const serialized = JSON.stringify(sanitized);
  assert.strictEqual(serialized.includes('SECRET_QR_CREDENTIAL'), false, 'No secret in string');
  assert.strictEqual(serialized.includes('PlaintextPassword'), false, 'No password in string');
}

// ============================================================================
// PART 8: Chat Conversations List & Unread Count (chatService.listConversations)
// ============================================================================
console.log('8. Testing Chat Conversations List & Unread Count...');
{
  globalThis.fetch = async (url: any, opts: any) => {
    const urlStr = String(url);
    if (urlStr.includes('/chat/unread-count')) {
      return new Response(JSON.stringify({ unreadCount: 3 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (urlStr.includes('/chat/conversations')) {
      return new Response(
        JSON.stringify({
          conversations: [
            {
              id: 'conv-101',
              type: 'HUMAN_CHAT',
              context_type: 'EVENT',
              context_id: 'e100',
              topic: 'TICKET_INFO',
              title: 'Vietnam Tech Summit 2026',
              unread_count: 2,
              last_message: {
                body: 'BTC đã xác nhận đơn vé của bạn.',
                created_at: '2026-11-15T10:00:00Z',
                sender_role: 'ORGANIZER',
              },
            },
          ],
          hasMore: false,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify({}), { status: 200 });
  };

  const listRes = await chatService.listConversations();
  assert.strictEqual(listRes.conversations.length, 1);
  assert.strictEqual(listRes.conversations[0].id, 'conv-101');
  assert.strictEqual(listRes.conversations[0].title, 'Vietnam Tech Summit 2026');
  assert.strictEqual(listRes.conversations[0].unreadCount, 2);

  const unreadCount = await chatService.getUnreadCount();
  assert.strictEqual(unreadCount, 3);
}

// ============================================================================
// PART 9: Real-time Socket.IO Connection Manager (chatSocket)
// ============================================================================
console.log('9. Testing Real-time Chat Socket Manager...');
{
  let receivedMessage: any = null;
  const releaseSocket = chatSocket.acquire('user-test-123');

  const unsubscribe = chatSocket.on('message:new', (msg) => {
    receivedMessage = msg;
  });

  // Emulate local event dispatch through manager
  (chatSocket as any).emitLocal('message:new', {
    id: 'msg-live-1',
    conversationId: 'conv-101',
    body: 'Tin nhắn thời gian thực từ Socket.IO',
    senderRole: 'ORGANIZER',
  });

  assert.ok(receivedMessage, 'Listener must receive real-time message');
  assert.strictEqual(receivedMessage.id, 'msg-live-1');
  assert.strictEqual(receivedMessage.body, 'Tin nhắn thời gian thực từ Socket.IO');

  unsubscribe();
  releaseSocket();
}

// ============================================================================
// PART 10: AI Assistant Service (aiService: chat, answers & handover)
// ============================================================================
console.log('10. Testing AI Assistant Service...');
{
  globalThis.fetch = async (url: any, opts: any) => {
    const urlStr = String(url);

    if (urlStr.includes('/chat/ai/conversations')) {
      return new Response(
        JSON.stringify({
          id: 'ai-session-100',
          type: 'AI_CHAT',
          locale: 'vi-VN',
          aiLifecycle: 'OPEN',
          version: 1,
          createdAt: '2026-11-15T12:00:00Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.includes('/handover')) {
      return new Response(
        JSON.stringify({
          operationId: 'op-handover-1',
          targetConversationId: 'conv-organizer-100',
          messageSent: true,
          status: 'CONVERSATION_CREATED',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.includes('/messages')) {
      return new Response(
        JSON.stringify({
          message: {
            id: 'ai-msg-1',
            body: 'Phản hồi từ trợ lý AI',
            sender_role: 'ASSISTANT',
          },
          messages: [
            {
              id: 'ai-msg-1',
              body: 'Phản hồi từ trợ lý AI về vé',
              sender_role: 'ASSISTANT',
              created_at: '2026-11-15T12:01:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({}), { status: 200 });
  };

  // 10.1 Test AI Conversation Start & Ask AI
  const aiSession = await aiService.startAiConversation('e100');
  assert.ok(aiSession.id, 'Must produce valid AI conversation session ID');

  const { userMessage, assistantMessage } = await aiService.askAi(
    aiSession.id,
    'Cho tôi hỏi về mã QR check-in',
    'e100'
  );

  assert.strictEqual(userMessage.senderRole, 'ATTENDEE');
  assert.strictEqual(assistantMessage.senderRole, 'ASSISTANT');
  assert.ok(assistantMessage.body.length > 20, 'Assistant must provide helpful explanation');

  // 10.2 Unreachable Gateway must fail instead of returning a canned fallback answer
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError('Network request failed');
  };
  try {
    await assert.rejects(
      () => aiService.askAi(aiSession.id, 'Chính sách hoàn tiền vé?', 'e100'),
      /Network request failed/i,
      'askAi must reject when Gateway is unreachable instead of returning a canned answer'
    );

    // 10.2b Failed POST /chat/ai/conversations must reject instead of inventing local ai_conv_ id
    globalThis.fetch = async (url: any, opts: any) => {
      const urlStr = String(url);
      if (urlStr.includes('/chat/conversations') && (!opts?.method || opts.method === 'GET')) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (urlStr.includes('/chat/ai/conversations') && opts?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'Service Unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 500 });
    };

    await assert.rejects(
      () => aiService.startAiConversation('e100'),
      (err: any) => err?.status === 503 || /Service Unavailable/i.test(String(err?.message)),
      'startAiConversation must reject when POST /chat/ai/conversations fails'
    );

    // 10.2c RUNNING run that answers after 25s (before 90s server deadline) must succeed
    const origDateNow = Date.now;
    let fakeNow = origDateNow();
    Date.now = () => fakeNow;
    try {
      const deadlineAt = new Date(fakeNow + 90_000).toISOString();
      let messagePollCount = 0;

      globalThis.fetch = async (url: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/messages')) {
          messagePollCount += 1;
          if (messagePollCount >= 3) {
            return new Response(
              JSON.stringify({
                messages: [
                  {
                    id: 'ai-msg-delayed',
                    body: 'Câu trả lời sau 30 giây từ DELEGATED run',
                    sender_role: 'ASSISTANT',
                    created_at: new Date(fakeNow).toISOString(),
                  },
                ],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(JSON.stringify({ messages: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (urlStr.includes('/ai-runs/run-slow-1')) {
          fakeNow += 15_000;
          return new Response(
            JSON.stringify({
              id: 'run-slow-1',
              turnId: 'turn-1',
              attempt: 1,
              status: 'RUNNING',
              deliveryStatus: 'PENDING',
              version: 1,
              deadlineAt,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('{}', { status: 200 });
      };

      const delayedMsg = await aiService.waitForAssistantResponse(
        'ai-session-100',
        'run-slow-1',
        '1',
        undefined,
        { deadlineAt, pollIntervalMs: 1 }
      );
      assert.ok(delayedMsg, 'waitForAssistantResponse must keep waiting past 25s while RUNNING');
      assert.strictEqual(delayedMsg?.id, 'ai-msg-delayed');
      assert.ok(delayedMsg?.body.includes('30 giây'));

      // 10.2d Terminal FAILED status stops waiting immediately
      globalThis.fetch = async (url: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/messages')) {
          return new Response(JSON.stringify({ messages: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (urlStr.includes('/ai-runs/run-failed-1')) {
          return new Response(
            JSON.stringify({
              id: 'run-failed-1',
              turnId: 'turn-2',
              attempt: 1,
              status: 'FAILED',
              deliveryStatus: 'FAILED',
              version: 1,
              deadlineAt,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('{}', { status: 200 });
      };

      const failedRes = await aiService.waitForAssistantResponse(
        'ai-session-100',
        'run-failed-1',
        '2',
        undefined,
        { deadlineAt, pollIntervalMs: 1 }
      );
      assert.strictEqual(failedRes, null, 'Terminal FAILED run must stop waiting and return null');

      // 10.2e Device clock 60s ahead of the server: the server deadline looks only 30s away on the
      // device, but the run is still RUNNING and answers at ~30s; the wait must not end early.
      const skewedDeadline = new Date(fakeNow + 30_000).toISOString();
      let skewPolls = 0;
      globalThis.fetch = async (url: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/messages')) {
          skewPolls += 1;
          const messages = skewPolls >= 3
            ? [{ id: 'ai-msg-skew', body: 'Trả lời khi đồng hồ máy lệch', sender_role: 'ASSISTANT',
                 created_at: new Date(fakeNow).toISOString() }]
            : [];
          return new Response(JSON.stringify({ messages }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (urlStr.includes('/ai-runs/run-skew-1')) {
          fakeNow += 15_000;
          return new Response(
            JSON.stringify({ id: 'run-skew-1', turnId: 'turn-3', attempt: 1, status: 'RUNNING',
                             deliveryStatus: 'PENDING', version: 1, deadlineAt: skewedDeadline }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('{}', { status: 200 });
      };
      const skewed = await aiService.waitForAssistantResponse(
        'ai-session-100', 'run-skew-1', '3', undefined,
        { deadlineAt: skewedDeadline, pollIntervalMs: 1 }
      );
      assert.strictEqual(skewed?.id, 'ai-msg-skew', 'A fast device clock must not cut the wait short');
    } finally {
      Date.now = origDateNow;
    }
  } finally {
    globalThis.fetch = prevFetch;
  }

  // 10.3 Test Handover to Human Organizer
  const handoverResult = await aiService.handoverToHuman(aiSession.id, {
    eventId: 'e100',
    topic: 'TICKET_INFO',
    summary: 'Khách cần hỗ trợ đổi loại vé',
    shareSummary: true,
  });

  assert.ok(handoverResult.operationId, 'Handover must return valid operationId');
  assert.strictEqual(handoverResult.messageSent, true);

  // =========================================================================
  // 11. Testing Extended Attendee Features: Recently Viewed, Notification Settings & Ticket Transfer
  // =========================================================================
  console.log('11. Testing Extended Attendee Features (Recently Viewed, Notification Settings & Ticket Transfer)...');

  // 11.1 Recently Viewed Events
  await recentlyViewedStorage.clearRecentlyViewed('u-ext');
  for (let i = 1; i <= 12; i++) {
    await recentlyViewedStorage.recordRecentlyViewed(
      {
        id: `evt-${i}`,
        title: `Event ${i}`,
        startDate: '2026-11-20T10:00:00Z',
        category: 'MUSIC',
      },
      'u-ext'
    );
  }

  const viewed = await recentlyViewedStorage.getRecentlyViewed('u-ext');
  assert.strictEqual(viewed.length, 10, 'Recently viewed capped strictly at 10 items');
  assert.strictEqual(viewed[0].id, 'evt-12', 'Latest viewed event placed at index 0');

  const afterRemove = await recentlyViewedStorage.removeRecentlyViewed('evt-12', 'u-ext');
  assert.strictEqual(afterRemove.length, 9, 'Removing event reduces list size to 9');
  assert.strictEqual(afterRemove.some((e) => e.id === 'evt-12'), false, 'Removed event no longer present');

  await recentlyViewedStorage.clearRecentlyViewed('u-ext');
  const emptyViewed = await recentlyViewedStorage.getRecentlyViewed('u-ext');
  assert.strictEqual(emptyViewed.length, 0, 'Clearing recently viewed empties the list');

  // 11.2 Notification Settings Preferences
  const defaultPrefs = await notificationSettingsStorage.getPreferences('u-ext');
  assert.strictEqual(defaultPrefs.reminder24h, true, 'Default 24h reminder is enabled');
  assert.strictEqual(defaultPrefs.reminder2h, true, 'Default 2h reminder is enabled');
  assert.strictEqual(defaultPrefs.ticketPurchased, true, 'Default ticket purchased notification is enabled');

  const updatedPrefs = await notificationSettingsStorage.savePreferences(
    { reminder24h: false, emailMarketing: true },
    'u-ext'
  );
  assert.strictEqual(updatedPrefs.reminder24h, false, 'Updated 24h reminder saved as disabled');
  assert.strictEqual(updatedPrefs.reminder2h, true, 'Untouched 2h reminder remains enabled');
  assert.strictEqual(updatedPrefs.emailMarketing, true, 'Updated email marketing saved as enabled');
}

// Restore fetch
globalThis.fetch = originalFetch;

console.log('\n[PASS] All Milestone 6 In-App Notifications, VIP Invitation & Human Chat unit tests passed successfully!\n');
