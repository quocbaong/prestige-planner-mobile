/**
 * Authentication Context for Prestige Planner Mobile
 * Manages user authentication lifecycle, SecureStore tokens, offline preservation,
 * and AbortController request cancellation.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { UserProfile, LoginRequest, RegisterRequest } from '../../types/auth';
import { authService } from '../../services/authService';
import { getAccessToken, getRefreshToken } from '../../services/storage/tokenStorage';
import {
  clearAuthenticatedSession,
  getAccountCache,
  getActiveAccountId,
  updateAuthenticatedProfile,
} from '../../services/storage/sessionStorage';
import {
  setApiClientListeners,
  incrementSessionGeneration,
  abortAllInFlightRequests,
  getCurrentSessionGeneration,
} from '../../services/apiClient';

export interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isOffline: boolean;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<void>;
  googleLogin: (idToken: string) => Promise<void>;
  register: (payload: Omit<RegisterRequest, 'role'> & { phone?: string }) => Promise<{ email: string }>;
  verifyOtp: (email: string, otp: string) => Promise<{ message: string }>;
  resendOtp: (email: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateUser: (updatedFields: Partial<UserProfile>, expectedGeneration?: number) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Bootstrap user session on app launch (Cold Start & Safe Offline Pass)
  const bootstrapSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const accessToken = await getAccessToken();
      const refreshToken = await getRefreshToken();
      const activeAccountId = await getActiveAccountId();

      if (!accessToken && !refreshToken) {
        setUser(null);
        setIsLoading(false);
        return;
      }

      // Safe Offline Pass: Restore cached user profile immediately from local AsyncStorage
      if (activeAccountId) {
        const cached = await getAccountCache(activeAccountId);
        if (cached?.profile) {
          setUser(cached.profile);
        }
      }

      setIsOffline(false);
    } catch (error) {
      console.warn('Bootstrap session error:', error);
      setIsOffline(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Handle session expiration emitted by apiClient
  const handleSessionExpired = useCallback(async () => {
    setUser(null);
    await clearAuthenticatedSession();
  }, []);

  // Handle network offline emitted by apiClient
  const handleNetworkOffline = useCallback((_err: Error) => {
    setIsOffline(true);
  }, []);

  useEffect(() => {
    setApiClientListeners({
      onSessionExpired: handleSessionExpired,
      onNetworkOffline: handleNetworkOffline,
    });

    bootstrapSession();
  }, [bootstrapSession, handleSessionExpired, handleNetworkOffline]);

  const login = useCallback(async (credentials: LoginRequest) => {
    setIsLoading(true);
    try {
      const auth = await authService.login(credentials);
      if (auth.user) {
        setUser(auth.user);
      }
      setIsOffline(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const googleLogin = useCallback(async (idToken: string) => {
    setIsLoading(true);
    try {
      const auth = await authService.googleLogin(idToken);
      if (auth.user) {
        setUser(auth.user);
      }
      setIsOffline(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(
    async (payload: Omit<RegisterRequest, 'role'> & { phone?: string }) => {
      setIsLoading(true);
      try {
        const res = await authService.register(payload);
        return { email: res.email || payload.email };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const verifyOtp = useCallback(async (email: string, otp: string) => {
    setIsLoading(true);
    try {
      return await authService.verifyOtp(email, otp);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resendOtp = useCallback(async (email: string) => {
    await authService.resendOtp(email);
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await authService.forgotPassword(email);
  }, []);

  const resetPassword = useCallback(
    async (email: string, otp: string, newPassword: string) => {
      await authService.resetPassword(email, otp, newPassword);
    },
    []
  );

  const logout = useCallback(async () => {
    // 1. Advance session generation & cancel active network requests
    incrementSessionGeneration();
    abortAllInFlightRequests('User logged out');

    const currentUserId = user?.id;
    setUser(null);

    // 2. Clear tokens and cache sequentially under storage lock
    await authService.logout(currentUserId);
  }, [user?.id]);

  const refreshProfile = useCallback(async () => {
    if (!user?.id) return;
    try {
      const cached = await getAccountCache(user.id);
      if (cached?.profile) {
        setUser(cached.profile);
      }
    } catch {}
  }, [user?.id]);

  const updateUser = useCallback(
    async (
      updatedFields: Partial<UserProfile>,
      expectedGeneration?: number
    ): Promise<boolean> => {
      const gen = expectedGeneration ?? getCurrentSessionGeneration();
      if (gen !== getCurrentSessionGeneration()) {
        return false;
      }

      const activeId = await getActiveAccountId();
      if (!activeId) {
        return false;
      }

      // Compute updated user independently of React state setter:
      // Try from userRef.current or fallback to offline account cache
      let baseUser = userRef.current;
      if (!baseUser || baseUser.id !== activeId) {
        const cached = await getAccountCache(activeId);
        if (cached?.profile && cached.profile.id === activeId) {
          baseUser = cached.profile;
        }
      }

      if (!baseUser || baseUser.id !== activeId || gen !== getCurrentSessionGeneration()) {
        return false;
      }

      const targetUpdated: UserProfile = { ...baseUser, ...updatedFields };

      // Save cache under storage lock with session generation validation
      const saved = await updateAuthenticatedProfile(gen, activeId, targetUpdated);
      if (!saved) {
        if (getCurrentSessionGeneration() !== gen) {
          userRef.current = null;
          setUser(null);
        }
        return false;
      }

      // Final check: if session generation is still valid, update React state & ref
      if (getCurrentSessionGeneration() === gen) {
        userRef.current = targetUpdated;
        setUser((prev) =>
          prev?.id === activeId && getCurrentSessionGeneration() === gen
            ? targetUpdated
            : prev
        );
        return true;
      }

      return false;
    },
    []
  );

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isOffline,
      isLoading,
      login,
      googleLogin,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      logout,
      refreshProfile,
      updateUser,
    }),
    [
      user,
      isOffline,
      isLoading,
      login,
      googleLogin,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      logout,
      refreshProfile,
      updateUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
