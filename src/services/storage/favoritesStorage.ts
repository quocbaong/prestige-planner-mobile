/**
 * Favorites Storage for Prestige Planner Mobile (Milestone 5)
 * Persists attendee's bookmarked / favorited events partitioned by accountId in AsyncStorage.
 * Protected by per-account mutex lock to prevent concurrent write data loss.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getActiveAccountId } from './cacheStorage';
import { EventSummaryDTO } from '../../types/events';

const FAVORITES_PREFIX = 'prestige_favorites_v1_';

function getFavoritesKey(accountId: string): string {
  return `${FAVORITES_PREFIX}${accountId}`;
}

// Per-account sequential mutex lock
const favoritesLockMap = new Map<string, Promise<unknown>>();

async function runWithFavoritesLock<T>(accountId: string, task: () => Promise<T>): Promise<T> {
  const currentLock = favoritesLockMap.get(accountId) || Promise.resolve();
  let release: () => void;
  const nextLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  favoritesLockMap.set(accountId, nextLock);

  try {
    await currentLock;
    return await task();
  } finally {
    release!();
    if (favoritesLockMap.get(accountId) === nextLock) {
      favoritesLockMap.delete(accountId);
    }
  }
}

export const favoritesStorage = {
  /**
   * Retrieves all favorited events for the given or active account.
   */
  async getFavoriteEvents(accountId?: string): Promise<EventSummaryDTO[]> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    try {
      const raw = await AsyncStorage.getItem(getFavoritesKey(accId));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  /**
   * Checks whether a specific event is favorited by the user.
   */
  async isFavorite(eventId: string, accountId?: string): Promise<boolean> {
    const favorites = await this.getFavoriteEvents(accountId);
    return favorites.some((fav) => fav.id === eventId);
  },

  /**
   * Toggles favorite status for an event under account lock. Returns true if newly added, false if removed.
   */
  async toggleFavorite(
    event: EventSummaryDTO | {
      id: string;
      title: string;
      category?: string;
      bannerUrl?: string;
      thumbnailUrl?: string;
      startDate?: string;
      venue?: string;
      city?: string;
      startingPrice?: number;
      minPrice?: number;
      lowestPrice?: number;
    },
    accountId?: string
  ): Promise<boolean> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';

    return await runWithFavoritesLock(accId, async () => {
      const current = await this.getFavoriteEvents(accId);
      const existingIndex = current.findIndex((item) => item.id === event.id);

      if (existingIndex >= 0) {
        // Remove from favorites
        current.splice(existingIndex, 1);
        await AsyncStorage.setItem(getFavoritesKey(accId), JSON.stringify(current));
        return false;
      } else {
        // Compute valid minPrice: strictly preserve undefined if absent (never default to 0!)
        const rawPrice = (event as any).minPrice ?? (event as any).startingPrice ?? (event as any).lowestPrice;
        const minPrice = typeof rawPrice === 'number' && !isNaN(rawPrice) && rawPrice >= 0 ? rawPrice : undefined;

        const summary: EventSummaryDTO = {
          id: event.id,
          title: event.title,
          category: (event.category as any) || 'OTHER',
          bannerUrl: event.bannerUrl || (event as any).thumbnailUrl,
          thumbnailUrl: (event as any).thumbnailUrl || event.bannerUrl,
          startDate: event.startDate || new Date().toISOString(),
          venue: event.venue || 'Đang cập nhật địa điểm',
          city: (event as any).city || 'Toàn quốc',
          minPrice,
          status: (event as any).status || 'PUBLISHED',
          isSalesActive: (event as any).isSalesActive ?? true,
        };

        current.unshift(summary);
        await AsyncStorage.setItem(getFavoritesKey(accId), JSON.stringify(current));
        return true;
      }
    });
  },

  /**
   * Explicitly removes an event from favorites under account lock.
   */
  async removeFavorite(eventId: string, accountId?: string): Promise<void> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    await runWithFavoritesLock(accId, async () => {
      const current = await this.getFavoriteEvents(accId);
      const updated = current.filter((item) => item.id !== eventId);
      await AsyncStorage.setItem(getFavoritesKey(accId), JSON.stringify(updated));
    });
  },

  /**
   * Clears favorites for an account (e.g. during account deletion).
   */
  async clearFavorites(accountId?: string): Promise<void> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    await runWithFavoritesLock(accId, async () => {
      await AsyncStorage.removeItem(getFavoritesKey(accId));
    });
  },
};
