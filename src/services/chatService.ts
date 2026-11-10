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
import { ChatMessage } from '../types/backendDtos';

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
    const mapped: ChatMessage[] = rawList.map((m) => ({
      id: m.id,
      clientMessageId: m.client_message_id,
      conversationId: m.conversation_id,
      senderId: m.sender_id,
      body: m.body,
      createdAt: m.created_at || new Date().toISOString(),
      seq: m.seq,
      status: 'sent' as const,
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
};
