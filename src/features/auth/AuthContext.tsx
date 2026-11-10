/**
 * Authentication Context for Prestige Planner Mobile
 * Manages user authentication lifecycle, SecureStore tokens, offline preservation,
 * and AbortController request cancellation.
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { UserProfile, LoginRequest, RegisterRequest } from '../../types/auth';
import { authService } from '../../services/authService';
import { getAccessToken, getRefreshToken } from '../../services/storage/tokenStorage';
import {
  clearAuthenticatedSession,
  getAccountCache,
  getActiveAccountId,
} from '../../services/storage/sessionStorage';
import {
  setApiClientListeners,
  incrementSessionGeneration,
  abortAllInFlightRequests,
} from '../../services/apiClient';

export interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isOffline: boolean;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<void>;
  register: (payload: Omit<RegisterRequest, 'role'> & { phone?: string }) => Promise<{ email: string }>;
  verifyOtp: (email: string, otp: string) => Promise<{ message: string }>;
  resendOtp: (email: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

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

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isOffline,
      isLoading,
      login,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      logout,
      refreshProfile,
    }),
    [
      user,
      isOffline,
      isLoading,
      login,
      register,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      logout,
      refreshProfile,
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
