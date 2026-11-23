/**
 * Session Storage Coordinator
 * Serializes all storage mutations (tokens, active account, and cache) through a unified lock,
 * protecting against asynchronous race conditions where a late or pending write
 * revives tokens after a logout.
 */

import { saveTokens, clearTokens } from './tokenStorage';
import { clearSecureTicketTokens } from './secureTicketStorage';
import {
  saveAccountCache,
  clearAccountCache,
  setActiveAccountId,
  getActiveAccountId,
  getAccountCache,
  CachedAccountData,
} from './cacheStorage';
import { UserProfile } from '../../types/auth';
import { getCurrentSessionGeneration } from './sessionGeneration';

let storageLock = Promise.resolve();

/**
 * Serializes asynchronous storage operations sequentially.
 */
export function runWithStorageLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = storageLock.then(fn, fn);
  storageLock = next.then(() => {}, () => {});
  return next;
}

/**
 * Saves authenticated session credentials sequentially under the storage lock.
 * Aborts and rolls back if session generation is invalidated before or during the write.
 */
export async function saveAuthenticatedSession(
  generation: number,
  session: { accessToken: string; refreshToken?: string | null; user?: UserProfile }
): Promise<boolean> {
  return await runWithStorageLock(async () => {
    // 1. Initial generation check before writing tokens
    if (generation !== getCurrentSessionGeneration()) {
      return false;
    }

    // 2. Write tokens to SecureStore
    await saveTokens(session.accessToken, session.refreshToken);

    // 3. Verify generation immediately after token write
    if (generation !== getCurrentSessionGeneration()) {
      await clearTokens();
      return false;
    }

    // 4. Write active account ID & cached profile
    if (session.user?.id) {
      await setActiveAccountId(session.user.id);
      await saveAccountCache(session.user.id, { profile: session.user });
    }

    // 5. Final verification after all writes complete
    if (generation !== getCurrentSessionGeneration()) {
      await clearTokens();
      await setActiveAccountId(null);
      if (session.user?.id) {
        await clearAccountCache(session.user.id);
      }
      return false;
    }

    return true;
  });
}

/**
 * Updates authenticated session profile cache sequentially under the storage lock.
 * Aborts if session generation is invalidated before or during the write.
 */
export async function updateAuthenticatedProfile(
  generation: number,
  userId: string,
  updatedProfile: UserProfile
): Promise<boolean> {
  return await runWithStorageLock(async () => {
    if (generation !== getCurrentSessionGeneration()) {
      return false;
    }

    const activeId = await getActiveAccountId();
    if (!activeId || activeId !== userId) {
      return false;
    }

    await saveAccountCache(userId, { profile: updatedProfile });

    if (generation !== getCurrentSessionGeneration()) {
      return false;
    }

    return true;
  });
}

/**
 * Clears authenticated session credentials sequentially under the storage lock.
 */
export async function clearAuthenticatedSession(userId?: string): Promise<void> {
  return await runWithStorageLock(async () => {
    await clearTokens();
    await setActiveAccountId(null);
    if (userId) {
      await clearAccountCache(userId);
      await clearSecureTicketTokens(userId);
    }
  });
}

export { getActiveAccountId, getAccountCache };
export type { CachedAccountData };

