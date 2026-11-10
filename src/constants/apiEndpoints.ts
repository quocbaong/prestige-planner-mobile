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
  },

  // VIP Invitations Deep Link
  INVITATIONS: {
    ACCEPT: (token: string) => `/invitations/${token}/accept`,
  },

  // Real-time WebSocket
  WEBSOCKET: {
    CHAT: '/ws/chat',
  },
} as const;

