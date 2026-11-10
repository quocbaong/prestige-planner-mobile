/**
 * HTTP Headers Constants for Prestige Planner Mobile
 * Enforces mandatory platform, correlation, and idempotency headers.
 */

export const HTTP_HEADERS = {
  CLIENT_PLATFORM: 'X-Client-Platform',
  CLIENT_PLATFORM_MOBILE: 'mobile',
  CORRELATION_ID: 'X-Correlation-Id',
  IDEMPOTENCY_KEY: 'Idempotency-Key',
  AUTHORIZATION: 'Authorization',
  BEARER_PREFIX: 'Bearer ',
  CONTENT_TYPE: 'Content-Type',
  APPLICATION_JSON: 'application/json',
} as const;

