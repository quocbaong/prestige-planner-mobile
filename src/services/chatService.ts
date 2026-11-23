/**
 * Authoritative Chat Service for Prestige Planner Mobile (Milestone 6)
 *
 * Connects directly to backend chat service via Gateway (/api/v1/chat):
 * - Real human attendee <-> organizer messaging per event
 * - Conversation creation with topic (TICKET_INFO, EVENT_PROGRAM, REFUND_SUPPORT, OTHER)
 * - Message retrieval with sequence-based pagination (sinceSeq, beforeSeq)
 * - Idempotent message sending with clientMessageId
 * - Security Red Line (Plan §11, §16): Sanitizes context before serialization
 */

import { apiRequest } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { GATEWAY_BASE_URL } from '../config/gateway';
import { ChatMessage, ChatConversation } from '../types/backendDtos';

// Forbidden sensitive keys that MUST NEVER be forwarded to chat/context
const SENSITIVE_KEY_PATTERNS = [
  /qr.*token/i,
  /token/i,
  /secret/i,
  /password/i,
  /credential/i,
  /auth/i,
  /api.*key/i,
  /session/i,
];

/**
 * Sanitizes an object before it can be processed into chat context,
 * stripping all credentials, tokens, and secrets (Security Red Line Plan §11, §16).
 */
export function sanitizeContext<T extends Record<string, any>>(input: T): Partial<T> {
  if (!input || typeof input !== 'object') return {};

  const clean: Record<string, any> = {};

  for (const [key, value] of Object.entries(input)) {
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
    if (isSensitive) {
      continue;
    }

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeContext(value);
    } else {
      clean[key] = value;
    }
  }

  return clean as Partial<T>;
}

export interface MessagesResult {
  messages: ChatMessage[];
  hasMore: boolean;
  nextBeforeSeq?: string;
  nextSinceSeq?: string;
}

export const chatService = {
  /**
   * Derives Socket.IO gateway URL for real-time messaging.
   */
  getSocketUrl(): { url: string; path: string } {
    const wsBase = GATEWAY_BASE_URL.replace(/\/api\/v1$/, '');
    return {
      url: wsBase,
      path: API_ENDPOINTS.CHAT.SOCKET_PATH,
    };
  },

  /**
   * Retrieves or opens an event conversation with the event organizer.
   * Authoritative backend endpoint: POST /api/v1/chat/conversations
   */
  async getOrCreateEventConversation(
    eventId: string,
    topic: 'TICKET_INFO' | 'EVENT_PROGRAM' | 'REFUND_SUPPORT' | 'OTHER' = 'TICKET_INFO',
    initialMessageText?: string
  ): Promise<{ id: string; warningCode?: string }> {
    if (!eventId) {
      throw new Error('Mã sự kiện không được để trống.');
    }

    const payload: Record<string, any> = {
      contextType: 'EVENT',
      contextId: eventId,
      topic,
    };

    if (initialMessageText && initialMessageText.trim().length > 0) {
      const clientMessageId = `cmsg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      payload.initialMessage = {
        clientMessageId,
        kind: 'TEXT',
        body: initialMessageText.trim(),
      };
    }

    return await apiRequest<{ id: string; warningCode?: string }>(
      API_ENDPOINTS.CHAT.CONVERSATIONS,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  /**
   * Fetches messages from an active conversation.
   * Authoritative backend endpoint: GET /api/v1/chat/conversations/{id}/messages
   *
   * Ordering guarantee:
   * - When sinceSeq is absent (initial fetch, beforeSeq): backend returns newest-first.
   *   We reverse it so messages are strictly chronological (oldest-first, newest at bottom).
   * - When sinceSeq is used (polling / reconnect sync): backend already returns oldest-first.
   */
  async getMessages(
    conversationId: string,
    options: { limit?: number; beforeSeq?: string; sinceSeq?: string; signal?: AbortSignal } = {}
  ): Promise<MessagesResult> {
    if (!conversationId) {
      return { messages: [], hasMore: false };
    }

    const queryParts: string[] = [];
    if (options.limit) queryParts.push(`limit=${options.limit}`);
    if (options.beforeSeq) queryParts.push(`beforeSeq=${options.beforeSeq}`);
    if (options.sinceSeq) queryParts.push(`sinceSeq=${options.sinceSeq}`);

    const queryStr = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const endpoint = `${API_ENDPOINTS.CHAT.MESSAGES(conversationId)}${queryStr}`;

    const res = await apiRequest<{
      messages?: {
        id: string;
        client_message_id?: string;
        conversation_id?: string;
        sender_id?: string;
        sender_name?: string;
        sender_role?: string;
        body: string;
        kind?: string;
        seq?: string;
        created_at?: string;
      }[];
      hasMore?: boolean;
      nextBeforeSeq?: string;
      nextSinceSeq?: string;
    }>(endpoint, {
      method: 'GET',
      signal: options.signal,
    });

    const rawList = res?.messages || [];
    const mapped: ChatMessage[] = rawList.map((m: any) => ({
      id: m.id,
      clientMessageId: m.client_message_id || m.clientMessageId,
      conversationId: m.conversation_id || m.conversationId,
      senderId: m.sender_id || m.senderId,
      senderName: m.sender_name || m.senderName,
      senderRole: m.sender_role || m.senderRole,
      body: m.body,
      kind: m.kind,
      createdAt: m.created_at || m.createdAt || new Date().toISOString(),
      seq: m.seq,
      status: 'sent' as const,
      payload: m.payload,
      runId: m.payload?.runId,
    }));

    // When sinceSeq is NOT used (initial fetch or beforeSeq), backend returns newest first.
    // For chronological chat display (oldest at top, newest at bottom), we reverse the batch.
    // When sinceSeq IS used, backend already returns oldest first.
    const messages = options.sinceSeq ? mapped : [...mapped].reverse();

    return {
      messages,
      hasMore: Boolean(res?.hasMore),
      nextBeforeSeq: res?.nextBeforeSeq,
      nextSinceSeq: res?.nextSinceSeq,
    };
  },

  /**
   * Sends a text message to a conversation.
   * Authoritative backend endpoint: POST /api/v1/chat/conversations/{id}/messages
   */
  async sendMessage(
    conversationId: string,
    text: string,
    clientMessageId?: string
  ): Promise<ChatMessage> {
    if (!conversationId) {
      throw new Error('Conversation ID is required.');
    }
    const trimmed = (text || '').trim();
    if (!trimmed) {
      throw new Error('Nội dung tin nhắn không được để trống.');
    }

    const cmsgId = clientMessageId || `cmsg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const response = await apiRequest<{
      message: {
        id: string;
        client_message_id?: string;
        conversation_id?: string;
        sender_id?: string;
        body: string;
        seq?: string;
        created_at?: string;
      };
      warningCode?: string;
    }>(API_ENDPOINTS.CHAT.MESSAGES(conversationId), {
      method: 'POST',
      body: JSON.stringify({
        clientMessageId: cmsgId,
        kind: 'TEXT',
        body: trimmed,
      }),
    });

    const m = response.message;
    return {
      id: m?.id || cmsgId,
      clientMessageId: m?.client_message_id || cmsgId,
      conversationId: m?.conversation_id || conversationId,
      senderId: m?.sender_id,
      body: m?.body || trimmed,
      createdAt: m?.created_at || new Date().toISOString(),
      seq: m?.seq,
      status: 'sent',
    };
  },

  /**
   * Fetches conversation detail and resolves the partner/organizer user ID for presence tracking.
   * Authoritative backend endpoint: GET /api/v1/chat/conversations/{id}
   */
  async getConversationDetail(conversationId: string): Promise<{ organizerId?: string }> {
    if (!conversationId) return {};
    try {
      const res = await apiRequest<{
        conversation?: { organizer_id?: string; organizerId?: string };
        participants?: { user_id?: string; userId?: string; role?: string }[];
      }>(API_ENDPOINTS.CHAT.CONVERSATION_DETAIL(conversationId), { method: 'GET' });

      const organizerParticipant = res?.participants?.find((p) => p.role === 'ORGANIZER');
      const organizerId =
        res?.conversation?.organizer_id ||
        res?.conversation?.organizerId ||
        organizerParticipant?.user_id ||
        organizerParticipant?.userId;

      return { organizerId };
    } catch {
      return {};
    }
  },

  /**
   * Marks messages in a conversation as read up to sequence `seq`.
   * Authoritative backend endpoint: POST /api/v1/chat/conversations/{id}/read
   */
  async markAsRead(conversationId: string, seq: number): Promise<{ lastReadSeq: string }> {
    if (!conversationId) return { lastReadSeq: '0' };

    return await apiRequest<{ lastReadSeq: string }>(API_ENDPOINTS.CHAT.READ(conversationId), {
      method: 'POST',
      body: JSON.stringify({ seq }),
    });
  },

  /**
   * Lists conversations for the authenticated attendee.
   * Authoritative backend endpoint: GET /api/v1/chat/conversations
   */
  async listConversations(options: { filter?: 'all' | 'unread'; limit?: number; cursor?: string } = {}): Promise<{
    conversations: ChatConversation[];
    hasMore: boolean;
    nextCursor?: string;
  }> {
    const queryParts: string[] = [];
    if (options.filter) queryParts.push(`filter=${options.filter}`);
    if (options.limit) queryParts.push(`limit=${options.limit}`);
    if (options.cursor) queryParts.push(`cursor=${options.cursor}`);

    const queryStr = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    const endpoint = `${API_ENDPOINTS.CHAT.CONVERSATIONS}${queryStr}`;

    try {
      const res = await apiRequest<{
        conversations?: any[];
        items?: any[];
        hasMore?: boolean;
        nextCursor?: string;
      }>(endpoint, { method: 'GET' });

      const rawList = res?.conversations || res?.items || [];
      const mapped: ChatConversation[] = rawList.map((c) => ({
        id: c.id || c.conversation_id,
        type: c.type || (c.is_ai ? 'AI_CHAT' : 'HUMAN_CHAT'),
        contextType: c.context_type || c.contextType || 'EVENT',
        contextId: c.context_id || c.contextId || '',
        topic: c.topic || 'TICKET_INFO',
        title: c.title || c.event_title || c.eventTitle || 'Trao đổi sự kiện',
        organizerId: c.organizer_id || c.organizerId,
        unreadCount: typeof c.unread_count === 'number' ? c.unread_count : typeof c.unreadCount === 'number' ? c.unreadCount : 0,
        lastReadSeq: c.last_read_seq || c.lastReadSeq,
        lastMessage: c.last_message || c.lastMessage ? {
          body: c.last_message?.body || c.lastMessage?.body || '',
          createdAt: c.last_message?.created_at || c.lastMessage?.createdAt || new Date().toISOString(),
          senderRole: c.last_message?.sender_role || c.lastMessage?.senderRole,
          senderName: c.last_message?.sender_name || c.lastMessage?.senderName,
        } : undefined,
        updatedAt: c.updated_at || c.updatedAt,
      }));

      return {
        conversations: mapped,
        hasMore: Boolean(res?.hasMore),
        nextCursor: res?.nextCursor,
      };
    } catch {
      return {
        conversations: [],
        hasMore: false,
      };
    }
  },

  /**
   * Gets total unread message count across all conversations.
   * Authoritative backend endpoint: GET /api/v1/chat/unread-count
   */
  async getUnreadCount(): Promise<number> {
    try {
      const res = await apiRequest<{ unreadCount?: number; count?: number }>(
        API_ENDPOINTS.CHAT.UNREAD_COUNT,
        { method: 'GET' }
      );
      return res?.unreadCount ?? res?.count ?? 0;
    } catch {
      return 0;
    }
  },
};
