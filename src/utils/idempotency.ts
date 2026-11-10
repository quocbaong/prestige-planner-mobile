/**
 * Idempotency & Utility Helpers for Booking & Payments
 * Provides UUID v4 generation, payload hashing, idempotency key caching, and clipboard support.
 */

import { TicketSelectionRequest } from '../types/backendDtos';
import { Clipboard } from 'react-native';

/**
 * Generates an RFC4122 version 4 UUID.
 * Works in Node.js, Expo, React Native, and Web environments.
 */
export function generateUUID(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Computes a deterministic canonical string representation of ticket selections.
 * Sorts tickets by ticketTypeId to ensure stable comparison regardless of order.
 */
export function computeBookingPayloadHash(
  tickets: TicketSelectionRequest[],
  notes?: string,
  couponCode?: string
): string {
  const sorted = [...tickets]
    .map((t) => ({ ticketTypeId: t.ticketTypeId, quantity: t.quantity }))
    .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));

  return JSON.stringify({
    tickets: sorted,
    notes: (notes || '').trim(),
    couponCode: (couponCode || '').trim().toUpperCase(),
  });
}

/**
 * Evaluates whether to retain the existing Idempotency-Key or generate a new one.
 * Rule:
 * - If payload matches last attempt AND existing key is present -> RETAIN existing key (retry retention).
 * - If payload changed OR no key -> GENERATE new UUID v4.
 */
export function resolveIdempotencyKey(
  currentKey: string | null | undefined,
  lastHash: string | null | undefined,
  newHash: string
): { key: string; isNew: boolean } {
  if (currentKey && lastHash && lastHash === newHash) {
    return { key: currentKey, isNew: false };
  }
  return { key: generateUUID(), isNew: true };
}

/**
 * Safely copies text to the device clipboard with cross-platform fallback.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (Clipboard && typeof Clipboard.setString === 'function') {
      Clipboard.setString(text);
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

