/**
 * Authentication Service for Attendee Mobile
 * Implements authoritative Gateway calls for login, registration, OTP, and password reset.
 */

import {
  apiRequest,
  abortAllInFlightRequests,
  incrementSessionGeneration,
  getCurrentSessionGeneration,
} from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { LoginRequest, GoogleAuthRequest, AuthResponse, RegisterRequest } from '../types/auth';
import {
  saveAuthenticatedSession,
  clearAuthenticatedSession,
} from './storage/sessionStorage';

export const authService = {
  /**
   * Logs in with Email and Password.
   * Strictly enforces that ONLY users with role: 'ATTENDEE' can log in on Mobile.
   * Organizers and Admins are rejected and no tokens/cache are stored.
   */
  async login(request: LoginRequest): Promise<AuthResponse> {
    const loginGeneration = getCurrentSessionGeneration();

    const data = await apiRequest<AuthResponse>(API_ENDPOINTS.AUTH.LOGIN, {
      method: 'POST',
      body: JSON.stringify(request),
      skipAuth: true,
      generation: loginGeneration,
    });

    // Check if logout occurred during login execution
    if (loginGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Login cancelled: session invalidated by logout');
    }

    // Enforce role boundary: Attendee Mobile exclusively serves role: ATTENDEE
    if (data.user && data.user.role !== 'ATTENDEE') {
      throw new Error(
        `Tài khoản có vai trò ${data.user.role}. Ứng dụng di động Prestige Planner chỉ dành cho Người tham dự (ATTENDEE). Ban tổ chức và Quản trị viên vui lòng đăng nhập trên hệ thống Web.`
      );
    }

    // Check session generation again right before writing tokens to SecureStore & cache!
    if (loginGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Login cancelled: session invalidated by logout');
    }

    if (data.accessToken) {
      const saved = await saveAuthenticatedSession(loginGeneration, {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });

      if (!saved) {
        throw new Error('Login cancelled: session invalidated by logout');
      }
    }

    return data;
  },

  /**
   * Logs in or registers with Google OAuth token (ID token or Access token).
   * Backend POST /api/v1/auth/google automatically creates an ATTENDEE account if new.
   * Strictly enforces role: ATTENDEE on Mobile.
   */
  async googleLogin(idToken: string): Promise<AuthResponse> {
    const loginGeneration = getCurrentSessionGeneration();
    const payload: GoogleAuthRequest = {
      idToken,
      role: 'ATTENDEE',
    };

    const data = await apiRequest<AuthResponse>(API_ENDPOINTS.AUTH.GOOGLE_LOGIN, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuth: true,
      generation: loginGeneration,
    });

    if (loginGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Login cancelled: session invalidated by logout');
    }

    if (data.user && data.user.role !== 'ATTENDEE') {
      throw new Error(
        `Tài khoản có vai trò ${data.user.role}. Ứng dụng di động Prestige Planner chỉ dành cho Người tham dự (ATTENDEE). Ban tổ chức và Quản trị viên vui lòng đăng nhập trên hệ thống Web.`
      );
    }

    if (loginGeneration !== getCurrentSessionGeneration()) {
      throw new Error('Login cancelled: session invalidated by logout');
    }

    if (data.accessToken) {
      const saved = await saveAuthenticatedSession(loginGeneration, {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });

      if (!saved) {
        throw new Error('Login cancelled: session invalidated by logout');
      }
    }

    return data;
  },

  /**
   * Registers a new account, strictly enforcing role: ATTENDEE.
   */
  async register(
    payload: Omit<RegisterRequest, 'role'> & { phone?: string }
  ): Promise<{ message: string; email: string }> {
    const body: RegisterRequest = {
      ...payload,
      role: 'ATTENDEE', // Fixed Attendee role requirement
    };

    return await apiRequest<{ message: string; email: string }>(API_ENDPOINTS.AUTH.REGISTER, {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuth: true,
    });
  },

  /**
   * Verifies the 6-digit OTP to activate the account.
   * Backend returns string message (e.g. "Email verified successfully"), not tokens.
   */
  async verifyOtp(email: string, otp: string): Promise<{ message: string }> {
    const raw = await apiRequest<string | { message: string }>(API_ENDPOINTS.AUTH.VERIFY_OTP, {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
      skipAuth: true,
    });

    const message = typeof raw === 'string' ? raw : raw?.message || 'Email verified successfully';
    return { message };
  },

  /**
   * Requests resending of account activation OTP via query param email.
   */
  async resendOtp(email: string): Promise<{ message: string }> {
    return await apiRequest<{ message: string }>(
      `${API_ENDPOINTS.AUTH.RESEND_OTP}?email=${encodeURIComponent(email)}`,
      {
        method: 'POST',
        skipAuth: true,
      }
    );
  },

  /**
   * Requests a password reset OTP for a forgotten password.
   * Backend controller accepts @RequestParam String email, not JSON body.
   */
  async forgotPassword(email: string): Promise<{ message: string }> {
    const raw = await apiRequest<string | { message: string }>(
      `${API_ENDPOINTS.AUTH.FORGOT_PASSWORD}?email=${encodeURIComponent(email)}`,
      {
        method: 'POST',
        skipAuth: true,
      }
    );

    const message = typeof raw === 'string' ? raw : raw?.message || 'Reset password email sent';
    return { message };
  },

  /**
   * Resets the password using the OTP and new password.
   */
  async resetPassword(
    email: string,
    otp: string,
    newPassword: string
  ): Promise<{ message: string }> {
    const raw = await apiRequest<string | { message: string }>(API_ENDPOINTS.AUTH.RESET_PASSWORD, {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword }),
      skipAuth: true,
    });

    const message = typeof raw === 'string' ? raw : raw?.message || 'Password reset successfully';
    return { message };
  },

  /**
   * Changes the password for the currently signed-in user.
   * Backend endpoint revokes all other sessions (or all sessions if no refresh cookie is present).
   */
  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ message: string }> {
    const raw = await apiRequest<string | { message: string }>(
      API_ENDPOINTS.AUTH.CHANGE_PASSWORD,
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }
    );

    const message = typeof raw === 'string' ? raw : raw?.message || 'Password changed successfully';
    return { message };
  },

  /**
   * Logs out the user on the server and cleans up local tokens and cache.
   * Aborts in-flight network requests and advances session generation immediately.
   */
  async logout(userId?: string): Promise<void> {
    // 1. Advance session generation & cancel active network requests immediately
    incrementSessionGeneration();
    abortAllInFlightRequests('User logged out');

    // 2. Notify backend to invalidate refresh token in Redis/Database
    try {
      await apiRequest<void>(API_ENDPOINTS.AUTH.LOGOUT, {
        method: 'POST',
      });
    } catch {
      // Clean up locally even if server call fails
    } finally {
      // 3. Purge local SecureStore and offline cache sequentially under the storage lock
      await clearAuthenticatedSession(userId);
    }
  },
};
