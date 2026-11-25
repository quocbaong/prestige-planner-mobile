import { AiHandoverResponse, AiHandoverTopic } from '../types/backendDtos';

export const HANDOVER_SUMMARY_MIN_CHARS = 1;
export const HANDOVER_SUMMARY_MAX_CHARS = 2000;
export const HANDOVER_PARTIAL_MESSAGE = 'Đã tạo cuộc trò chuyện nhưng chưa gửi được tin — Thử lại';

export const HANDOVER_TOPIC_OPTIONS: { value: AiHandoverTopic; label: string }[] = [
  { value: 'TICKET_INFO', label: 'Thông tin vé' },
  { value: 'EVENT_PROGRAM', label: 'Lịch trình sự kiện' },
  { value: 'REFUND_SUPPORT', label: 'Hỗ trợ hoàn tiền' },
  { value: 'OTHER', label: 'Khác' },
];

export interface HandoverEventOption {
  eventId: string;
  title: string;
}

export interface HandoverDialogState {
  isOpen: boolean;
  eventId: string;
  topic: AiHandoverTopic;
  summary: string;
  consent: boolean;
  idempotencyKey: string;
  submitting: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  lastOperation: AiHandoverResponse | null;
  canRetrySameKey: boolean;
}

export function generateHandoverIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ho_${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 8);
  return `ho_${Date.now()}_${rand}${rand2}`.slice(0, 64);
}

export function prefillHandoverSummary(lastUserQuestion?: string | null): string {
  const trimmed = (lastUserQuestion ?? '').trim();
  if (!trimmed) return '';
  return trimmed.slice(0, HANDOVER_SUMMARY_MAX_CHARS);
}

export function createInitialHandoverState(params?: {
  eventId?: string;
  lastUserQuestion?: string | null;
}): HandoverDialogState {
  return {
    isOpen: false,
    eventId: params?.eventId ?? '',
    topic: 'TICKET_INFO',
    summary: prefillHandoverSummary(params?.lastUserQuestion),
    consent: false,
    idempotencyKey: generateHandoverIdempotencyKey(),
    submitting: false,
    errorMessage: null,
    errorCode: null,
    lastOperation: null,
    canRetrySameKey: false,
  };
}

/**
 * Whether an AI answer offers "send this question to the organizer": only when the AI said it could
 * not answer (outcome INSUFFICIENT_EVIDENCE) in an Event-context chat. Same rule as web.
 */
export function offersHandover(
  message: { contentStatus?: string; payload?: { outcome?: string } } | null | undefined,
  isEventContext: boolean
): boolean {
  return Boolean(
    isEventContext &&
      message &&
      message.contentStatus !== 'REDACTED' &&
      message.payload?.outcome === 'INSUFFICIENT_EVIDENCE'
  );
}

/** The attendee question an answer replied to: the nearest attendee message before it. */
export function questionBefore(
  messages: { id?: string; senderRole?: string; body?: string }[],
  answerId: string | undefined
): string {
  const at = messages.findIndex((m) => m.id === answerId);
  for (let i = at - 1; i >= 0; i -= 1) {
    if (messages[i].senderRole === 'ATTENDEE' && messages[i].body?.trim()) {
      return messages[i].body!.trim();
    }
  }
  return '';
}

/** Idempotency key for forwarding one AI answer; same rule as web, so any device replays the first. */
export function handoverKeyFor(answerId: string): string {
  return `handover-${answerId}`;
}

export function openHandoverDialog(
  _prev: HandoverDialogState,
  params: {
    eventId?: string;
    lastUserQuestion?: string | null;
  }
): HandoverDialogState {
  return {
    isOpen: true,
    eventId: params.eventId ?? '',
    topic: 'TICKET_INFO',
    summary: prefillHandoverSummary(params.lastUserQuestion),
    consent: false,
    idempotencyKey: generateHandoverIdempotencyKey(),
    submitting: false,
    errorMessage: null,
    errorCode: null,
    lastOperation: null,
    canRetrySameKey: false,
  };
}

export function closeHandoverDialog(prev: HandoverDialogState): HandoverDialogState {
  return {
    ...prev,
    isOpen: false,
    consent: false,
    idempotencyKey: generateHandoverIdempotencyKey(),
    submitting: false,
    errorMessage: null,
    errorCode: null,
    lastOperation: null,
    canRetrySameKey: false,
  };
}

export function updateHandoverContent(
  prev: HandoverDialogState,
  patch: {
    eventId?: string;
    topic?: AiHandoverTopic;
    summary?: string;
  }
): HandoverDialogState {
  const nextEventId = patch.eventId !== undefined ? patch.eventId : prev.eventId;
  const nextTopic = patch.topic !== undefined ? patch.topic : prev.topic;
  const nextSummary =
    patch.summary !== undefined
      ? patch.summary.slice(0, HANDOVER_SUMMARY_MAX_CHARS)
      : prev.summary;

  const contentChanged =
    nextEventId !== prev.eventId ||
    nextTopic !== prev.topic ||
    nextSummary !== prev.summary;

  if (!contentChanged) {
    return prev;
  }

  return {
    ...prev,
    eventId: nextEventId,
    topic: nextTopic,
    summary: nextSummary,
    consent: false,
    idempotencyKey: generateHandoverIdempotencyKey(),
    errorMessage: null,
    errorCode: null,
    lastOperation: null,
    canRetrySameKey: false,
  };
}

export function setHandoverConsent(
  prev: HandoverDialogState,
  consent: boolean
): HandoverDialogState {
  if (prev.consent === consent) {
    return prev;
  }
  return {
    ...prev,
    consent,
  };
}

export function canSubmitHandover(state: HandoverDialogState): boolean {
  if (state.submitting) return false;
  if (!state.consent) return false;
  if (!state.eventId.trim()) return false;
  const trimmedSummaryLen = state.summary.trim().length;
  if (trimmedSummaryLen < HANDOVER_SUMMARY_MIN_CHARS) return false;
  if (state.summary.length > HANDOVER_SUMMARY_MAX_CHARS) return false;
  return true;
}

export function beginHandoverSubmit(prev: HandoverDialogState): HandoverDialogState {
  return {
    ...prev,
    submitting: true,
    errorMessage: null,
    errorCode: null,
  };
}

export function applyHandoverResult(
  prev: HandoverDialogState,
  result: AiHandoverResponse
): { state: HandoverDialogState; completed: boolean } {
  if (result.messageSent === true) {
    return {
      completed: true,
      state: {
        ...prev,
        isOpen: false,
        consent: false,
        idempotencyKey: generateHandoverIdempotencyKey(),
        submitting: false,
        errorMessage: null,
        errorCode: null,
        lastOperation: result,
        canRetrySameKey: false,
      },
    };
  }

  return {
    completed: false,
    state: {
      ...prev,
      submitting: false,
      idempotencyKey: prev.idempotencyKey,
      lastOperation: result,
      canRetrySameKey: true,
      errorCode: result.errorCode ?? null,
      errorMessage: HANDOVER_PARTIAL_MESSAGE,
    },
  };
}

export function applyHandoverFailure(
  prev: HandoverDialogState,
  error: { message: string; code?: string | null }
): HandoverDialogState {
  return {
    ...prev,
    submitting: false,
    idempotencyKey: prev.idempotencyKey,
    canRetrySameKey: true,
    errorCode: error.code ?? null,
    errorMessage: error.message,
  };
}
