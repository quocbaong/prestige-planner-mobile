/**
 * Offline Cache Storage Layer
 * Uses AsyncStorage with partition by accountId, schemaVersion, and lastSyncedAt.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { UserProfile } from '../../types/auth';
import { TicketStub } from '../../types/domain';

const SCHEMA_VERSION = '1';
const CACHE_PREFIX = `prestige_cache_v${SCHEMA_VERSION}`;
const ACTIVE_ACCOUNT_KEY = `${CACHE_PREFIX}_active_account_id`;

export async function setActiveAccountId(accountId: string | null): Promise<void> {
  try {
    if (accountId) {
      await AsyncStorage.setItem(ACTIVE_ACCOUNT_KEY, accountId);
    } else {
      await AsyncStorage.removeItem(ACTIVE_ACCOUNT_KEY);
    }
  } catch (error) {
    console.warn('setActiveAccountId warning:', error);
  }
}

export async function getActiveAccountId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(ACTIVE_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export interface CachedAccountData {
  accountId: string;
  profile?: UserProfile;
  ticketStubs: TicketStub[];
  lastSyncedAt: string;
}

function getAccountCacheKey(accountId: string): string {
  return `${CACHE_PREFIX}_account_${accountId}`;
}

export async function saveAccountCache(
  accountId: string,
  data: { profile?: UserProfile; ticketStubs?: TicketStub[] }
): Promise<void> {
  if (!accountId) return;
  try {
    const existing = await getAccountCache(accountId);

    // Security & Data Protection: Strip raw credentials from plaintext AsyncStorage
    // Credential tokens are stored exclusively in hardware-backed SecureStore
    const rawStubs = data.ticketStubs ?? existing?.ticketStubs ?? [];
    const sanitizedStubs = rawStubs.map(({ qrToken: _discard, ...rest }) => ({
      ...rest,
      qrToken: undefined,
    }));

    const updated: CachedAccountData = {
      accountId,
      profile: data.profile ?? existing?.profile,
      ticketStubs: sanitizedStubs,
      lastSyncedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(getAccountCacheKey(accountId), JSON.stringify(updated));
  } catch (error) {
    console.warn('saveAccountCache warning:', error);
  }
}

export async function getAccountCache(accountId: string): Promise<CachedAccountData | null> {
  if (!accountId) return null;
  try {
    const raw = await AsyncStorage.getItem(getAccountCacheKey(accountId));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function clearAccountCache(accountId: string): Promise<void> {
  if (!accountId) return;
  try {
    await AsyncStorage.removeItem(getAccountCacheKey(accountId));
    await AsyncStorage.removeItem(`prestige_notifications_v1_${accountId}`);
  } catch (error) {
    console.warn('clearAccountCache warning:', error);
  }
}

export async function clearAllAppCache(): Promise<void> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const cacheKeys = allKeys.filter((k) => k.startsWith(CACHE_PREFIX));
    if (cacheKeys.length > 0) {
      await AsyncStorage.multiRemove(cacheKeys);
    }
  } catch (error) {
    console.warn('clearAllAppCache warning:', error);
  }
}

export interface BookingAttemptRecord {
  id: string;
  accountId: string;
  eventId: string;
  payloadHash: string;
  idempotencyKey: string;
  orderId?: string;
  createdAt: number;
}

function getBookingAttemptKey(accountId: string, eventId: string, payloadHash: string): string {
  return `${CACHE_PREFIX}_booking_attempt_${accountId}_${eventId}_${payloadHash}`;
}

export async function saveBookingAttempt(attempt: BookingAttemptRecord): Promise<void> {
  try {
    const key = getBookingAttemptKey(attempt.accountId, attempt.eventId, attempt.payloadHash);
    await AsyncStorage.setItem(key, JSON.stringify(attempt));
  } catch (error) {
    console.warn('saveBookingAttempt warning:', error);
  }
}

export async function getBookingAttempt(
  accountId: string,
  eventId: string,
  payloadHash: string
): Promise<BookingAttemptRecord | null> {
  try {
    const key = getBookingAttemptKey(accountId, eventId, payloadHash);
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function updateBookingAttemptOrderId(
  accountId: string,
  eventId: string,
  payloadHash: string,
  orderId: string
): Promise<void> {
  try {
    const existing = await getBookingAttempt(accountId, eventId, payloadHash);
    if (existing) {
      existing.orderId = orderId;
      await saveBookingAttempt(existing);
    }
  } catch (error) {
    console.warn('updateBookingAttemptOrderId warning:', error);
  }
}

export async function clearBookingAttempt(
  accountId: string,
  eventId: string,
  payloadHash: string
): Promise<void> {
  try {
    const key = getBookingAttemptKey(accountId, eventId, payloadHash);
    await AsyncStorage.removeItem(key);
  } catch (error) {
    console.warn('clearBookingAttempt warning:', error);
  }
}


