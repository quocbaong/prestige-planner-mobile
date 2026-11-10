/**
 * Authoritative In-App Notification Service for Prestige Planner Mobile (Milestone 6)
 *
 * Capabilities:
 * - Querying user in-app notifications (GET /api/v1/notifications)
 * - Safe offline cache with generation validation & storage lock
 * - Accurate network error segregation: only offline network drops fall back to cache
 * - Business/server errors (401, 403, 5xx) and AbortError are propagated cleanly
 * - Synchronizing read status (POST /api/v1/notifications/{id}/read, /read-all) without swallowing errors
 * - Prevents cross-account cache corruption on logout or account switch
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, HttpError, getCurrentSessionGeneration } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { NotificationItem } from '../types/backendDtos';
import { getActiveAccountId } from './storage/cacheStorage';
import { runWithStorageLock } from './storage/sessionStorage';

const NOTIFICATIONS_CACHE_PREFIX = 'prestige_notifications_v1_';

function getCacheKey(accountId: string): string {
  return `${NOTIFICATIONS_CACHE_PREFIX}${accountId}`;
}

export const notificationService = {
  /**
   * Retrieves notification feed for the active attendee.
   * On success: Saves to local cache under storage lock with session generation validation.
   * On network drop: Falls back to offline cache.
   * On 401/403/5xx: Propagates error without falling back to stale cache.
   */
  async getNotifications(options: { accountId?: string; signal?: AbortSignal } = {}): Promise<NotificationItem[]> {
    const requestGeneration = getCurrentSessionGeneration();
    const accountId = options.accountId || (await getActiveAccountId()) || 'anonymous';

    try {
      const response = await apiRequest<NotificationItem[]>(
        API_ENDPOINTS.NOTIFICATIONS.LIST,
        { signal: options.signal, generation: requestGeneration }
      );

      // Verify session generation after response arrives
      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Notification request discarded: session invalidated by logout');
      }

      const items = Array.isArray(response) ? response : [];

      // Save to offline cache protected by storage lock & generation check
      if (accountId && accountId !== 'anonymous') {
        await runWithStorageLock(async () => {
          if (requestGeneration !== getCurrentSessionGeneration()) return;
          const currentActive = await getActiveAccountId();
          if (currentActive !== accountId) return;

          try {
            await AsyncStorage.setItem(getCacheKey(accountId), JSON.stringify(items));
          } catch {
            // Ignore storage write failure
          }
        });
      }

      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Notification response discarded: session invalidated by logout');
      }

      return items;
    } catch (err: unknown) {
      if (requestGeneration !== getCurrentSessionGeneration()) {
        throw new Error('Notification request cancelled: session invalidated by logout');
      }

      // Explicit abort: rethrow
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }

      // Any HTTP Status Error (400, 401, 403, 404, 429, 5xx): NEVER fallback to offline cache!
      if (err instanceof HttpError) {
        throw err;
      }

      // Real network drop / offline: fallback to cached notifications
      if (accountId && accountId !== 'anonymous') {
        try {
          const cached = await AsyncStorage.getItem(getCacheKey(accountId));
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              return parsed;
            }
          }
        } catch {
          // Ignore cache read error
        }
      }

      throw err;
    }
  },

  /**
   * Marks a specific notification as read on the backend and updates local cache.
   * Does NOT swallow errors: propagates failure so UI can rollback.
   */
  async markAsRead(id: string, options: { accountId?: string } = {}): Promise<boolean> {
    if (!id) return false;

    const requestGeneration = getCurrentSessionGeneration();
    const accountId = options.accountId || (await getActiveAccountId()) || 'anonymous';

    // 1. Call backend API (throws on failure)
    await apiRequest<void>(API_ENDPOINTS.NOTIFICATIONS.MARK_READ(id), {
      method: 'POST',
      generation: requestGeneration,
    });

    // 2. On success, update local cache under storage lock
    if (accountId && accountId !== 'anonymous') {
      await runWithStorageLock(async () => {
        if (requestGeneration !== getCurrentSessionGeneration()) return;
        const currentActive = await getActiveAccountId();
        if (currentActive !== accountId) return;

        try {
          const cached = await AsyncStorage.getItem(getCacheKey(accountId));
          if (cached) {
            const items: NotificationItem[] = JSON.parse(cached);
            const updated = items.map((item) =>
              item.id === id ? { ...item, unread: false, isNew: false } : item
            );
            await AsyncStorage.setItem(getCacheKey(accountId), JSON.stringify(updated));
          }
        } catch {
          // Ignore cache error
        }
      });
    }

    return true;
  },

  /**
   * Marks all notifications as read on backend and updates local cache.
   * Does NOT swallow errors: propagates failure so UI can rollback.
   */
  async markAllAsRead(options: { accountId?: string } = {}): Promise<boolean> {
    const requestGeneration = getCurrentSessionGeneration();
    const accountId = options.accountId || (await getActiveAccountId()) || 'anonymous';

    // 1. Call backend API (throws on failure)
    await apiRequest<void>(API_ENDPOINTS.NOTIFICATIONS.READ_ALL, {
      method: 'POST',
      generation: requestGeneration,
    });

    // 2. On success, update local cache under storage lock
    if (accountId && accountId !== 'anonymous') {
      await runWithStorageLock(async () => {
        if (requestGeneration !== getCurrentSessionGeneration()) return;
        const currentActive = await getActiveAccountId();
        if (currentActive !== accountId) return;

        try {
          const cached = await AsyncStorage.getItem(getCacheKey(accountId));
          if (cached) {
            const items: NotificationItem[] = JSON.parse(cached);
            const updated = items.map((item) => ({ ...item, unread: false, isNew: false }));
            await AsyncStorage.setItem(getCacheKey(accountId), JSON.stringify(updated));
          }
        } catch {
          // Ignore cache error
        }
      });
    }

    return true;
  },

  /**
   * Calculates the unread notification count safely from local cache.
   */
  async getUnreadCount(options: { accountId?: string } = {}): Promise<number> {
    const accountId = options.accountId || (await getActiveAccountId()) || 'anonymous';
    if (accountId && accountId !== 'anonymous') {
      try {
        const cached = await AsyncStorage.getItem(getCacheKey(accountId));
        if (cached) {
          const items: NotificationItem[] = JSON.parse(cached);
          return items.filter((item) => item.unread).length;
        }
      } catch {
        return 0;
      }
    }
    return 0;
  },
};
