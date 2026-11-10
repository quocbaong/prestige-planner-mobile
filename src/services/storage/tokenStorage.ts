/**
 * Secure Token Storage Layer
 * Manages JWT Access and Refresh Tokens using expo-secure-store.
 * Falls back to in-memory/AsyncStorage on web platforms.
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ACCESS_TOKEN_KEY = 'prestige_auth_access_token';
const REFRESH_TOKEN_KEY = 'prestige_auth_refresh_token';
const DEVICE_KEY = 'prestige_auth_device_key';

// Web memory fallback
let memoryStore: Record<string, string> = {};

async function isSecureStoreAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return await SecureStore.isAvailableAsync();
}

export async function getAccessToken(): Promise<string | null> {
  try {
    if (await isSecureStoreAvailable()) {
      return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
    }
    return memoryStore[ACCESS_TOKEN_KEY] || null;
  } catch {
    return memoryStore[ACCESS_TOKEN_KEY] || null;
  }
}

export async function getRefreshToken(): Promise<string | null> {
  try {
    if (await isSecureStoreAvailable()) {
      return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    }
    return memoryStore[REFRESH_TOKEN_KEY] || null;
  } catch {
    return memoryStore[REFRESH_TOKEN_KEY] || null;
  }
}

export async function saveTokens(accessToken: string, refreshToken?: string | null): Promise<void> {
  memoryStore[ACCESS_TOKEN_KEY] = accessToken;
  if (refreshToken) {
    memoryStore[REFRESH_TOKEN_KEY] = refreshToken;
  }

  try {
    if (await isSecureStoreAvailable()) {
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
      if (refreshToken) {
        await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
      }
    }
  } catch (error) {
    // Keep in memoryStore if SecureStore write fails
    console.warn('SecureStore saveTokens warning:', error);
  }
}

export async function clearTokens(): Promise<void> {
  memoryStore = {};
  try {
    if (await isSecureStoreAvailable()) {
      await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    }
  } catch (error) {
    console.warn('SecureStore clearTokens warning:', error);
  }
}

export async function getDeviceKey(): Promise<string> {
  try {
    if (await isSecureStoreAvailable()) {
      let key = await SecureStore.getItemAsync(DEVICE_KEY);
      if (!key) {
        key = `dev_key_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
        await SecureStore.setItemAsync(DEVICE_KEY, key);
      }
      return key;
    }
  } catch {}

  if (!memoryStore[DEVICE_KEY]) {
    memoryStore[DEVICE_KEY] = `dev_key_mem_${Date.now()}`;
  }
  return memoryStore[DEVICE_KEY];
}

