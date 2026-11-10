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
    const updated: CachedAccountData = {
      accountId,
      profile: data.profile ?? existing?.profile,
      ticketStubs: data.ticketStubs ?? existing?.ticketStubs ?? [],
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

