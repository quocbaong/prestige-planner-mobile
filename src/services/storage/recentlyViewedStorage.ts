/**
 * Recently Viewed Events Storage for Prestige Planner Mobile
 * Persists attendee's recently viewed events (max 10) in AsyncStorage.
 * Partitioned per account with serialized mutex lock.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getActiveAccountId } from './cacheStorage';
import { EventSummaryDTO, EventCategory } from '../../types/events';

const RECENTLY_VIEWED_PREFIX = 'prestige_recently_viewed_v1_';
const MAX_RECENTLY_VIEWED = 10;

function getStorageKey(accountId: string): string {
  return `${RECENTLY_VIEWED_PREFIX}${accountId}`;
}

const lockMap = new Map<string, Promise<unknown>>();

async function runWithLock<T>(accountId: string, task: () => Promise<T>): Promise<T> {
  const currentLock = lockMap.get(accountId) || Promise.resolve();
  let release: () => void;
  const nextLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  lockMap.set(accountId, nextLock);

  try {
    await currentLock;
    return await task();
  } finally {
    release!();
    if (lockMap.get(accountId) === nextLock) {
      lockMap.delete(accountId);
    }
  }
}

export const recentlyViewedStorage = {
  /**
   * Retrieves all recently viewed events for the active or given account.
   */
  async getRecentlyViewed(accountId?: string): Promise<EventSummaryDTO[]> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(accId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  /**
   * Records an event into recently viewed. Prepends to front and retains at most 10 items.
   */
  async recordRecentlyViewed(
    event: {
      id: string;
      title: string;
      startDate?: string;
      endDate?: string;
      venue?: string;
      city?: string;
      category?: string;
      bannerUrl?: string;
      thumbnailUrl?: string;
      minPrice?: number;
      maxPrice?: number;
      ticketTypes?: { price?: number }[];
    },
    accountId?: string
  ): Promise<EventSummaryDTO[]> {
    if (!event || !event.id) return [];
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';

    return runWithLock(accId, async () => {
      const current = await this.getRecentlyViewed(accId);
      const filtered = current.filter((item) => item.id !== event.id);

      let computedMinPrice: number | undefined = event.minPrice;
      if (computedMinPrice === undefined && Array.isArray(event.ticketTypes) && event.ticketTypes.length > 0) {
        const prices = event.ticketTypes.map((t) => Number(t.price) || 0);
        computedMinPrice = Math.min(...prices);
      }

      const itemToSave: EventSummaryDTO = {
        id: event.id,
        title: event.title,
        startDate: event.startDate || '',
        endDate: event.endDate,
        venue: event.venue || '',
        city: event.city || '',
        category: (event.category as EventCategory) || 'OTHER',
        bannerUrl: event.bannerUrl || event.thumbnailUrl,
        thumbnailUrl: event.thumbnailUrl || event.bannerUrl,
        minPrice: computedMinPrice,
        status: (event as any).status || 'PUBLISHED',
        isSalesActive: (event as any).isSalesActive !== undefined ? (event as any).isSalesActive : true,
      };

      const updated = [itemToSave, ...filtered].slice(0, MAX_RECENTLY_VIEWED);
      await AsyncStorage.setItem(getStorageKey(accId), JSON.stringify(updated));
      return updated;
    });
  },

  /**
   * Removes a single event from recently viewed.
   */
  async removeRecentlyViewed(eventId: string, accountId?: string): Promise<EventSummaryDTO[]> {
    if (!eventId) return [];
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';

    return runWithLock(accId, async () => {
      const current = await this.getRecentlyViewed(accId);
      const updated = current.filter((item) => item.id !== eventId);
      await AsyncStorage.setItem(getStorageKey(accId), JSON.stringify(updated));
      return updated;
    });
  },

  /**
   * Clears all recently viewed events.
   */
  async clearRecentlyViewed(accountId?: string): Promise<void> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    return runWithLock(accId, async () => {
      await AsyncStorage.removeItem(getStorageKey(accId));
    });
  },
};
