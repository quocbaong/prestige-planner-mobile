/**
 * API Endpoints Constants for Prestige Planner Mobile (Attendee App)
 * All endpoints are routed through the API Gateway (/api/v1).
 */

export const API_ENDPOINTS = {
  // Authentication & Session
  AUTH: {
    LOGIN: '/auth/login',
    GOOGLE_LOGIN: '/auth/google',
    REFRESH: '/auth/refresh',
    LOGOUT: '/auth/logout',
    REGISTER: '/auth/register',
    VERIFY_OTP: '/auth/verify-otp',
    RESEND_OTP: '/auth/resend-otp',
    FORGOT_PASSWORD: '/auth/forgot-password',
    VERIFY_RESET_OTP: '/auth/verify-reset-otp',
    RESET_PASSWORD: '/auth/reset-password',
    CHANGE_PASSWORD: '/auth/change-password',
  },

  // Public Event Discovery & Catalog
  EVENTS: {
    LIST: '/events',
    DETAIL: (id: string) => `/events/${id}`,
    FEATURED: '/events/featured',
  },

  // Registration & Order Management (Release 1 - As-Is Backend)
  REGISTRATIONS: {
    REGISTER: (eventId: string) => `/events/${eventId}/registrations/register`,
    PAYMENT_LINK: (registrationId: string) => `/attendee/registrations/${registrationId}/payment-link`,
    MY_REGISTRATIONS: '/attendee/registrations',
    DETAIL: (registrationId: string) => `/attendee/registrations/${registrationId}`,
    CANCEL: (eventId: string, registrationId: string) => `/events/${eventId}/registrations/${registrationId}/cancel`,
  },

  // Target Orders & Dynamic QR (Release 2 - Workstream B 6B)
  TARGET_6B: {
    RESERVATIONS: '/ticket-reservations',
    CANCEL_RESERVATION: (id: string) => `/ticket-reservations/${id}`,
    ORDERS: '/orders',
    PAY: (id: string) => `/orders/${id}/pay`,
    DYNAMIC_QR: (ticketId: string) => `/tickets/${ticketId}/dynamic-qr`,
    TRANSFER: (code: string) => `/tickets/${encodeURIComponent(code)}/transfer`,
    REVOKE_TRANSFER: (code: string) => `/tickets/${encodeURIComponent(code)}/revoke-transfer`,
  },

  // Attendee Reviews
  REVIEWS: {
    SUBMIT: '/attendee/reviews',
    MY_REVIEWS: '/attendee/reviews',
    REVIEWABLE: '/attendee/reviews/reviewable',
    EVENT_REVIEWS: (eventId: string) => `/attendee/reviews/events?eventId=${eventId}`,
  },

  // User Profile & Settings
  USERS: {
    UPDATE_PROFILE: '/users/profile',
  },

  // Push Notifications
  NOTIFICATIONS: {
    LIST: '/notifications',
    MARK_READ: (id: string) => `/notifications/${id}/read`,
    READ_ALL: '/notifications/read-all',
  },

  // VIP Invitations Deep Link
  INVITATIONS: {
    PREVIEW: (token: string) => `/invitations/${token}`,
    ACCEPT: (token: string) => `/invitations/${token}/accept`,
  },

  // Organizer Check-in
  CHECKIN: {
    ORGANIZER_EVENTS: '/organizer/events',
    POLICY: '/tickets/check-in-policy',
    METRICS: (eventId: string) => `/organizer/events/${eventId}/ticket-metrics`,
    SUBMIT: '/tickets/check-in',
  },

  // Real-time Chat Service (Organizer <-> Attendee via Gateway /chat)
  CHAT: {
    CONVERSATIONS: '/chat/conversations',
    CONVERSATION_DETAIL: (id: string) => `/chat/conversations/${id}`,
    MESSAGES: (conversationId: string) => `/chat/conversations/${conversationId}/messages`,
    READ: (conversationId: string) => `/chat/conversations/${conversationId}/read`,
    UNREAD_COUNT: '/chat/unread-count',
    SOCKET_PATH: '/api/v1/chat/socket',
  },

  // AI Assistant Chatbot Service
  AI: {
    CONVERSATIONS: '/chat/ai/conversations',
    CONVERSATIONS_LIST: '/chat/conversations?type=AI_CHAT',
    ARCHIVE_CONVERSATION: (id: string) => `/chat/ai/conversations/${id}/archive`,
    RUN_STATUS: (conversationId: string, runId: string) => `/chat/conversations/${conversationId}/ai-runs/${runId}`,
    RETRY_RUN: (conversationId: string, runId: string) => `/chat/conversations/${conversationId}/ai-runs/${runId}/retry`,
    CANCEL_RUN: (conversationId: string, runId: string) => `/chat/conversations/${conversationId}/ai-runs/${runId}/cancel`,
    HANDOVER: (conversationId: string) => `/chat/conversations/${conversationId}/handover`,
    HANDOVER_DETAIL: (conversationId: string, operationId: string) =>
      `/chat/conversations/${conversationId}/handovers/${operationId}`,
    CAPABILITIES: '/ai/capabilities',
    USAGE_ME: (period: 'DAY' | 'MONTH' = 'DAY') => `/ai/usage/me?period=${period}`,
    FEEDBACK: '/ai/feedback',
  },
} as const;

