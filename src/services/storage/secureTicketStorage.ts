/**
 * Secure Ticket Credential Storage Layer
 * Stores static QR tokens encrypted in hardware-backed SecureStore (or memoryStore on web).
 * NEVER stores raw QR credentials in plaintext AsyncStorage.
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const QR_STORAGE_PREFIX = 'prestige_qr_v1';
let memoryStore: Record<string, string> = {};

async function isSecureStoreAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

function getSecureQrKey(accountId: string): string {
  return `${QR_STORAGE_PREFIX}_${accountId}`;
}

/**
 * Saves a dictionary of ticketId -> qrToken securely.
 */
export async function saveSecureTicketTokens(
  accountId: string,
  tokens: Record<string, string>
): Promise<void> {
  if (!accountId || Object.keys(tokens).length === 0) return;
  const key = getSecureQrKey(accountId);
  const jsonStr = JSON.stringify(tokens);
  memoryStore[key] = jsonStr;

  try {
    if (await isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(key, jsonStr);
    }
  } catch (error) {
    console.warn('SecureStore saveSecureTicketTokens warning:', error);
  }
}

/**
 * Retrieves all encrypted QR credentials for an account.
 */
export async function getSecureTicketTokens(
  accountId: string
): Promise<Record<string, string>> {
  if (!accountId) return {};
  const key = getSecureQrKey(accountId);

  try {
    let raw: string | null = null;
    if (await isSecureStoreAvailable()) {
      raw = await SecureStore.getItemAsync(key);
    }
    if (!raw) {
      raw = memoryStore[key] || null;
    }
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/**
 * Retrieves a single ticket's secure QR credential.
 */
export async function getSecureTicketToken(
  accountId: string,
  ticketId: string
): Promise<string | null> {
  if (!accountId || !ticketId) return null;
  const tokens = await getSecureTicketTokens(accountId);
  return tokens[ticketId] || null;
}

/**
 * Purges encrypted ticket credentials for an account (e.g. upon logout).
 */
export async function clearSecureTicketTokens(accountId: string): Promise<void> {
  if (!accountId) return;
  const key = getSecureQrKey(accountId);
  delete memoryStore[key];

  try {
    if (await isSecureStoreAvailable()) {
      await SecureStore.deleteItemAsync(key);
    }
  } catch (error) {
    console.warn('SecureStore clearSecureTicketTokens warning:', error);
  }
}

/**
 * Purges in-memory fallback store (for unit tests).
 */
export function resetSecureTicketMemoryStore(): void {
  memoryStore = {};
}

