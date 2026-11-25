/**
 * Authoritative AI Assistant Service for Prestige Planner Mobile
 *
 * Implements AI assistant functionality conforming to AI_SERVICE_API_CONTRACT:
 * - Starts AI Chat conversation (POST /api/v1/chat/ai/conversations)
 * - Message interchange with AI runner status
 * - Contextual attendee assistance (VietQR payments, ticket QR, refund policies, schedules)
 * - DeepSeek / Gemini LLM inference via AI backend
 * - Real-time execution tracking (QUEUED -> RUNNING -> SUCCEEDED)
 * - Quota & usage accounting (GET /api/v1/ai/usage/me)
 * - Capabilities discovery (GET /api/v1/ai/capabilities)
 * - Attendee feedback rating (POST /api/v1/ai/feedback)
 * - Run retry & cancel (POST /api/v1/chat/conversations/{id}/ai-runs/{runId}/[retry|cancel])
 * - Seamless handover to human organizer (POST /api/v1/chat/conversations/{id}/handover)
 */

import { apiRequest, HttpError } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import {
  ChatMessage,
  AiHandoverRequest,
  AiHandoverResponse,
  AiRunProjection,
  AiUsageResponse,
  AiCapabilitiesResponse,
  AiFeedbackRequest,
  AiFeedbackResponse,
} from '../types/backendDtos';
import { chatService } from './chatService';
import { chatSocket } from './chatSocket';
import { validateCards } from './aiCards';
import { generateHandoverIdempotencyKey } from './aiHandoverState';

export class AiHandoverError extends HttpError {
  override readonly code: string;

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfterSeconds?: number,
    body?: Record<string, unknown>
  ) {
    super(status, message, retryAfterSeconds, body);
    this.name = 'AiHandoverError';
    this.code = code;
    Object.setPrototypeOf(this, AiHandoverError.prototype);
  }
}

function resolveHandoverErrorCode(err: HttpError): string {
  if (err.code) return err.code;
  if (err.status === 429) return 'PRE_SALE_DAILY_LIMIT';
  if (err.status === 422) return 'AI_INPUT_INVALID';
  if (err.status === 409) return 'HANDOVER_UNAVAILABLE';
  if (err.status === 401) return 'UNAUTHORIZED';
  return 'HANDOVER_FAILED';
}

export function toAiHandoverError(err: HttpError): AiHandoverError {
  if (err instanceof AiHandoverError) {
    return err;
  }
  return new AiHandoverError(
    err.status,
    resolveHandoverErrorCode(err),
    err.message,
    err.retryAfterSeconds,
    err.body
  );
}

export function getHandoverErrorMessage(err: unknown): string {
  const code =
    err instanceof AiHandoverError || err instanceof HttpError
      ? err.code || (err.status === 429 ? 'PRE_SALE_DAILY_LIMIT' : err.status === 401 ? 'UNAUTHORIZED' : undefined)
      : undefined;

  switch (code) {
    case 'AI_INPUT_INVALID':
      return 'Thông tin chuyển hỗ trợ chưa hợp lệ. Vui lòng kiểm tra lại sự kiện, chủ đề và nội dung tóm tắt.';
    case 'HANDOVER_UNAVAILABLE':
      return 'Sự kiện này hiện không hỗ trợ chuyển sang trò chuyện với Ban tổ chức.';
    case 'IDEMPOTENCY_CONFLICT':
      return 'Yêu cầu chuyển hỗ trợ bị xung đột phiên gửi. Vui lòng kiểm tra lại nội dung và thử lại.';
    case 'PRE_SALE_DAILY_LIMIT':
      return 'Bạn đã đạt giới hạn số lần nhắn tin trước sự kiện trong ngày hôm nay. Vui lòng thử lại sau.';
    case 'UNAUTHORIZED':
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    default:
      return 'Không thể chuyển sang Ban tổ chức lúc này. Vui lòng thử lại.';
  }
}

export const AI_ERROR_MESSAGES: Record<string, string> = {
  AI_AUTHORIZATION_UNAVAILABLE:
    'Không thể xác thực quyền truy cập trợ lý AI lúc này. Bản nháp tin nhắn của bạn vẫn được giữ nguyên, vui lòng thử gửi lại sau.',
  AI_CONTEXT_REVOKED:
    'Phiên truy cập dữ liệu cho yêu cầu này đã bị thu hồi hoặc hết hiệu lực. Vui lòng thử lại hoặc tải lại cuộc trò chuyện.',
};

export function getAiErrorMessage(code?: string | null): string | null {
  if (!code) return null;
  return AI_ERROR_MESSAGES[code] ?? null;
}

/**
 * Normalizes an assistant/history message, validating payload.cards and
 * clearing cards/content when the message has been redacted.
 */
export function normalizeAiMessage(
  msg: any,
  conversationIdOverride?: string,
  runIdOverride?: string
): ChatMessage {
  const contentStatus = msg?.contentStatus ?? msg?.content_status;
  const isRedacted = contentStatus === 'REDACTED';
  const rawPayload = msg?.payload && typeof msg.payload === 'object' ? msg.payload : undefined;

  const payload = isRedacted
    ? undefined
    : rawPayload
      ? {
          ...rawPayload,
          cards: validateCards(rawPayload.cards),
        }
      : undefined;

  return {
    id: msg?.id,
    clientMessageId: msg?.client_message_id ?? msg?.clientMessageId,
    conversationId: conversationIdOverride ?? msg?.conversation_id ?? msg?.conversationId,
    senderId: msg?.sender_id ?? msg?.senderId,
    senderName:
      msg?.senderRole === 'ASSISTANT' ||
      msg?.senderRole === 'AI_ASSISTANT' ||
      msg?.sender_role === 'ASSISTANT' ||
      msg?.sender_role === 'AI_ASSISTANT'
        ? 'Prestige Planner AI Assistant'
        : (msg?.sender_name ?? msg?.senderName),
    senderRole: msg?.sender_role ?? msg?.senderRole,
    body: isRedacted ? '' : (msg?.body ?? ''),
    kind: msg?.kind,
    createdAt: msg?.created_at ?? msg?.createdAt ?? new Date().toISOString(),
    seq: msg?.seq,
    status: msg?.status ?? 'sent',
    contentStatus,
    errorCode: msg?.errorCode,
    runId: runIdOverride ?? msg?.runId ?? rawPayload?.runId,
    payload,
    rating: msg?.rating,
  };
}

export interface AiConversationResponse {
  id: string;
  type: 'AI_CHAT';
  locale?: string;
  context?: {
    type: 'EVENT';
    eventId: string;
  };
  aiLifecycle: 'OPEN' | 'ARCHIVED';
  version?: number;
  createdAt: string;
}

export interface AiPromptSuggestion {
  id: string;
  label: string;
  prompt: string;
  icon?: string;
}

export const AI_DEFAULT_SUGGESTIONS: AiPromptSuggestion[] = [
  {
    id: 'payos',
    label: '💳 Hướng dẫn thanh toán VietQR PayOS',
    prompt: 'Làm thế nào để thanh toán vé qua mã VietQR PayOS?',
  },
  {
    id: 'qr',
    label: '🎟️ Cách lấy mã QR check-in tại cổng',
    prompt: 'Vé của tôi hiển thị mã QR check-in như thế nào và có quét offline được không?',
  },
  {
    id: 'refund',
    label: '🔄 Chính sách hoàn hủy vé',
    prompt: 'Chính sách hoàn tiền và hủy vé của Prestige Planner quy định thế nào?',
  },
  {
    id: 'schedule',
    label: '⏰ Lịch trình sự kiện hôm nay',
    prompt: 'Làm sao để xem thời gian diễn ra và danh sách diễn giả của sự kiện?',
  },
];

/**
 * The newest-first list's first OPEN AI conversation for this Event, or the general one.
 * Only an eventId ties a conversation to an Event: a general AI conversation's context_id is its
 * own id (context_type "AI"), so context_id says nothing about Events.
 */
export function pickOpenAiConversation(items: any[], eventId?: string): any | undefined {
  return items.find((c: any) => {
    const isAi = c.type === 'AI_CHAT';
    const isOpen = !c.aiLifecycle || c.aiLifecycle === 'OPEN';
    const convEventId = c.context?.eventId ?? c.event_id ?? null;
    return isAi && isOpen && (eventId ? convEventId === eventId : !convEventId);
  });
}

export const aiService = {
  /**
   * Discovers an existing OPEN AI conversation (matches Web FE reuse behavior).
   * Endpoint: GET /api/v1/chat/conversations?type=AI_CHAT
   */
  async findOpenAiConversation(eventId?: string): Promise<AiConversationResponse | null> {
    try {
      const res = await apiRequest<{ conversations?: any[]; items?: any[] } | any[]>(
        API_ENDPOINTS.AI.CONVERSATIONS_LIST
      );
      const items: any[] = Array.isArray(res) ? res : (res?.conversations || res?.items || []);
      const openConv = pickOpenAiConversation(items, eventId);
      if (openConv) {
        return {
          id: openConv.id,
          type: 'AI_CHAT',
          locale: openConv.locale || 'vi-VN',
          context: openConv.context,
          aiLifecycle: openConv.aiLifecycle || 'OPEN',
          version: openConv.version || 1,
          createdAt: openConv.createdAt || openConv.created_at || new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Retrieves message history for an AI conversation in chronological order.
   * Endpoint: GET /api/v1/chat/conversations/{id}/messages?limit=50
   */
  async getConversationHistory(conversationId: string, limit = 50): Promise<ChatMessage[]> {
    try {
      const res = await chatService.getMessages(conversationId, { limit });
      return res.messages.map((m) => normalizeAiMessage(m, conversationId));
    } catch {
      return [];
    }
  },

  /**
   * Starts or resumes an AI conversation.
   * Authoritative backend endpoint: POST /api/v1/chat/ai/conversations
   */
  async startAiConversation(eventId?: string): Promise<AiConversationResponse> {
    // 1. Reuse existing open conversation if present (same as Web FE)
    const existing = await this.findOpenAiConversation(eventId);
    if (existing) {
      return existing;
    }

    const payload: Record<string, any> = {
      locale: 'vi-VN',
    };
    if (eventId) {
      payload.context = {
        type: 'EVENT',
        eventId,
      };
    }

    const idempotencyKey = `conv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    return await apiRequest<AiConversationResponse>(API_ENDPOINTS.AI.CONVERSATIONS, {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
  },

  /**
   * Retrieves AI capabilities and operational limits from AI backend.
   * Endpoint: GET /api/v1/ai/capabilities
   */
  async getAiCapabilities(): Promise<AiCapabilitiesResponse | null> {
    try {
      return await apiRequest<AiCapabilitiesResponse>(API_ENDPOINTS.AI.CAPABILITIES);
    } catch {
      return null;
    }
  },

  /**
   * Retrieves user's AI quota and usage statistics.
   * Endpoint: GET /api/v1/ai/usage/me?period=DAY
   */
  async getAiUsage(period: 'DAY' | 'MONTH' = 'DAY'): Promise<AiUsageResponse | null> {
    try {
      return await apiRequest<AiUsageResponse>(API_ENDPOINTS.AI.USAGE_ME(period));
    } catch {
      return null;
    }
  },

  /**
   * Submits user feedback (helpful or not) on an AI answer.
   * Endpoint: POST /api/v1/ai/feedback
   */
  async submitFeedback(feedback: AiFeedbackRequest): Promise<AiFeedbackResponse> {
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!feedback.runId || !uuidPattern.test(feedback.runId)) {
      throw new Error('Không thể gửi đánh giá cho tin nhắn chưa có mã phiên AI hợp lệ.');
    }
    const idempotencyKey = `fb_${feedback.runId}_${Date.now()}`;
    return await apiRequest<AiFeedbackResponse>(API_ENDPOINTS.AI.FEEDBACK, {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(feedback),
    });
  },

  /**
   * Cancels an in-progress AI run.
   * Endpoint: POST /api/v1/chat/conversations/{id}/ai-runs/{runId}/cancel
   */
  async cancelAiRun(
    conversationId: string,
    runId: string,
    expectedVersion = 1
  ): Promise<AiRunProjection | null> {
    try {
      const idempotencyKey = `cancel_${runId}_${Date.now()}`;
      return await apiRequest<AiRunProjection>(
        API_ENDPOINTS.AI.CANCEL_RUN(conversationId, runId),
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({ expectedVersion }),
        }
      );
    } catch {
      return null;
    }
  },

  /**
   * Retries a failed or expired AI run.
   * Endpoint: POST /api/v1/chat/conversations/{id}/ai-runs/{runId}/retry
   */
  async retryAiRun(
    conversationId: string,
    runId: string,
    expectedVersion = 1
  ): Promise<AiRunProjection | null> {
    try {
      const idempotencyKey = `retry_${runId}_${Date.now()}`;
      return await apiRequest<AiRunProjection>(
        API_ENDPOINTS.AI.RETRY_RUN(conversationId, runId),
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({ expectedVersion }),
        }
      );
    } catch {
      return null;
    }
  },

  /**
   * Sends a user prompt to the AI conversation and retrieves the intelligent answer.
   */
  async askAi(
    conversationId: string,
    prompt: string,
    eventId?: string,
    options?: {
      onStatusChange?: (status: string) => void;
    }
  ): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage; run?: AiRunProjection }> {
    const trimmed = prompt.trim();
    if (!trimmed) {
      throw new Error('Nội dung câu hỏi không được để trống.');
    }

    const clientMsgId = `cmsg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const userMessage: ChatMessage = {
      id: clientMsgId,
      clientMessageId: clientMsgId,
      conversationId,
      body: trimmed,
      createdAt: new Date().toISOString(),
      status: 'sent',
      senderRole: 'ATTENDEE',
    };

    const sendResult = await apiRequest<{
      message: any;
      aiRun?: AiRunProjection;
    }>(API_ENDPOINTS.CHAT.MESSAGES(conversationId), {
      method: 'POST',
      body: JSON.stringify({
        clientMessageId: clientMsgId,
        kind: 'TEXT',
        body: trimmed,
      }),
    });

    const run = sendResult?.aiRun;
    const userSeq = sendResult?.message?.seq;
    if (run?.status) {
      options?.onStatusChange?.(run.status);
    }

    // Wait for real-time backend AI response (DeepSeek / Gemini inference via Socket & Smart Polling)
    const assistantMsg = await this.waitForAssistantResponse(
      conversationId,
      run?.id,
      userSeq,
      options?.onStatusChange,
      { deadlineAt: run?.deadlineAt }
    );

    if (!assistantMsg) {
      throw new Error('Không nhận được phản hồi từ trợ lý AI. Vui lòng thử lại.');
    }

    return {
      userMessage: {
        ...userMessage,
        id: sendResult?.message?.id || clientMsgId,
        seq: userSeq,
      },
      assistantMessage: assistantMsg,
      run,
    };
  },

  /**
   * Waits for the assistant message via Socket.IO real-time event with smart polling fallback (sinceSeq).
   */
  async waitForAssistantResponse(
    conversationId: string,
    runId?: string,
    userSeq?: string | number,
    onStatusChange?: (status: string) => void,
    options?: {
      deadlineAt?: string;
      pollIntervalMs?: number;
      maxWaitMs?: number;
    }
  ): Promise<ChatMessage | null> {
    const DEFAULT_RUN_DEADLINE_MS = 90_000;
    const startTime = Date.now();
    const pollIntervalMs = options?.pollIntervalMs ?? 1500;
    const parseDeadline = (iso?: string | null): number | null => {
      if (!iso) return null;
      const parsed = Date.parse(iso);
      return Number.isFinite(parsed) ? parsed : null;
    };
    // deadlineAt is in server time while Date.now() is the device clock. A device clock that runs
    // ahead would end the wait early, so always wait at least the full run window from send, and
    // let a later server deadline extend it by at most one more window (a slow clock cannot hang us).
    const floorMs = startTime + (options?.maxWaitMs ?? DEFAULT_RUN_DEADLINE_MS);
    const capMs = floorMs + DEFAULT_RUN_DEADLINE_MS;
    const localDeadline = (serverDeadline: number | null): number =>
      serverDeadline === null ? floorMs : Math.min(capMs, Math.max(floorMs, serverDeadline));
    let deadlineMs = localDeadline(parseDeadline(options?.deadlineAt));

    let socketMessage: ChatMessage | null = null;
    let lastErrorCode: string | null = null;
    let terminalStatusReached = false;
    const unsubMessage = chatSocket.on('message:new', (data: any) => {
      const msg = data?.message;
      if (
        msg &&
        (msg.conversation_id === conversationId || msg.conversationId === conversationId) &&
        (msg.sender_role === 'ASSISTANT' ||
          msg.senderRole === 'ASSISTANT' ||
          msg.sender_role === 'AI_ASSISTANT' ||
          msg.senderRole === 'AI_ASSISTANT')
      ) {
        socketMessage = normalizeAiMessage(
          {
            ...msg,
            senderRole: 'ASSISTANT',
          },
          conversationId,
          runId || msg.payload?.runId
        );
      }
    });

    const unsubStatus = chatSocket.on('ai:status', (data: any) => {
      if (
        (data?.conversationId === conversationId || data?.conversation_id === conversationId) &&
        data?.status
      ) {
        if (data?.errorCode) {
          lastErrorCode = data.errorCode;
        }
        onStatusChange?.(data.status);
        if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(data.status)) {
          terminalStatusReached = true;
        }
      }
    });

    try {
      while (Date.now() < deadlineMs) {
        if (socketMessage) {
          return socketMessage;
        }
        if (terminalStatusReached) {
          break;
        }

        // Smart polling: fetch messages created after user message using sinceSeq
        try {
          const fetchOptions: { sinceSeq?: string; limit: number } = { limit: 10 };
          if (userSeq !== undefined && userSeq !== null) {
            fetchOptions.sinceSeq = String(userSeq);
          }
          const history = await chatService.getMessages(conversationId, fetchOptions);
          const aiMsg = history.messages.find(
            (m) => m.senderRole === 'ASSISTANT' || m.senderRole === 'AI_ASSISTANT'
          );
          if (aiMsg) {
            return normalizeAiMessage(
              aiMsg,
              conversationId,
              runId || aiMsg.payload?.runId
            );
          }
        } catch {
          // Continue polling
        }

        // Check run status if runId provided
        if (runId) {
          try {
            const runStatus = await apiRequest<AiRunProjection>(
              API_ENDPOINTS.AI.RUN_STATUS(conversationId, runId)
            );
            const serverDeadline = parseDeadline(runStatus?.deadlineAt);
            if (serverDeadline !== null) {
              deadlineMs = localDeadline(serverDeadline);
            }
            if (runStatus?.status) {
              if (runStatus.errorCode) {
                lastErrorCode = runStatus.errorCode;
              }
              onStatusChange?.(runStatus.status);
              if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(runStatus.status)) {
                break;
              }
            }
          } catch {
            // Ignore run lookup errors
          }
        }

        const remainingMs = deadlineMs - Date.now();
        if (remainingMs <= 0) {
          break;
        }

        await new Promise((r) => setTimeout(r, Math.min(pollIntervalMs, remainingMs)));
      }

      if (socketMessage) {
        return socketMessage;
      }

      if (lastErrorCode) {
        const friendlyError = getAiErrorMessage(lastErrorCode);
        if (friendlyError) {
          return {
            id: `ai_err_${Date.now()}`,
            conversationId,
            body: friendlyError,
            createdAt: new Date().toISOString(),
            status: 'error',
            errorCode: lastErrorCode,
            senderRole: 'ASSISTANT',
            senderName: 'Prestige Planner AI Assistant',
            runId,
          };
        }
      }

      return null;
    } finally {
      unsubMessage();
      unsubStatus();
    }
  },

  /**
   * Hands over conversation to human event organizer.
   * Authoritative backend endpoint: POST /api/v1/chat/conversations/{id}/handover
   */
  async handoverToHuman(
    conversationId: string,
    request: AiHandoverRequest,
    idempotencyKey?: string
  ): Promise<AiHandoverResponse> {
    if (
      request.shareSummary !== true ||
      !request.eventId?.trim() ||
      !request.topic ||
      !request.summary?.trim() ||
      request.summary.length > 2000
    ) {
      throw new AiHandoverError(
        422,
        'AI_INPUT_INVALID',
        'Thông tin chuyển hỗ trợ chưa hợp lệ.'
      );
    }

    const key = idempotencyKey || generateHandoverIdempotencyKey();

    try {
      return await apiRequest<AiHandoverResponse>(
        API_ENDPOINTS.AI.HANDOVER(conversationId),
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': key,
          },
          body: JSON.stringify({
            eventId: request.eventId,
            topic: request.topic,
            summary: request.summary,
            shareSummary: true,
          }),
        }
      );
    } catch (err: unknown) {
      if (err instanceof HttpError || (err as { isHttpError?: boolean })?.isHttpError) {
        throw toAiHandoverError(err as HttpError);
      }
      throw err;
    }
  },

  /**
   * Retrieves the status of a handover operation without re-sending the message.
   * Authoritative backend endpoint: GET /api/v1/chat/conversations/{id}/handovers/{operationId}
   */
  async getHandover(
    conversationId: string,
    operationId: string
  ): Promise<AiHandoverResponse> {
    try {
      return await apiRequest<AiHandoverResponse>(
        API_ENDPOINTS.AI.HANDOVER_DETAIL(conversationId, operationId),
        {
          method: 'GET',
        }
      );
    } catch (err: unknown) {
      if (err instanceof HttpError || (err as { isHttpError?: boolean })?.isHttpError) {
        throw toAiHandoverError(err as HttpError);
      }
      throw err;
    }
  },
};
