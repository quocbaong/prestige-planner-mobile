/**
 * Notification Settings Storage for Prestige Planner Mobile
 * Persists attendee notification & reminder preferences in AsyncStorage.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getActiveAccountId } from './cacheStorage';

export interface NotificationPreferences {
  reminder24h: boolean;
  reminder2h: boolean;
  ticketPurchased: boolean;
  eventRecommendations: boolean;
  earlyBirdPromo: boolean;
  emailMarketing: boolean;
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  reminder24h: true,
  reminder2h: true,
  ticketPurchased: true,
  eventRecommendations: true,
  earlyBirdPromo: true,
  emailMarketing: false,
};

const SETTINGS_PREFIX = 'prestige_notif_settings_v1_';

function getStorageKey(accountId: string): string {
  return `${SETTINGS_PREFIX}${accountId}`;
}

export const notificationSettingsStorage = {
  /**
   * Retrieves notification preferences for the active or given account.
   */
  async getPreferences(accountId?: string): Promise<NotificationPreferences> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(accId));
      if (!raw) return { ...DEFAULT_PREFERENCES };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PREFERENCES, ...parsed };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  },

  /**
   * Saves updated notification preferences.
   */
  async savePreferences(
    prefs: Partial<NotificationPreferences>,
    accountId?: string
  ): Promise<NotificationPreferences> {
    const accId = accountId || (await getActiveAccountId()) || 'anonymous';
    const current = await this.getPreferences(accId);
    const updated: NotificationPreferences = { ...current, ...prefs };
    try {
      await AsyncStorage.setItem(getStorageKey(accId), JSON.stringify(updated));
    } catch {
      // ignore
    }
    return updated;
  },
};

