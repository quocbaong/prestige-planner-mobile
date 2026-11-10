/**
 * User & Profile Service for Prestige Planner Mobile (Milestone 5)
 * Handles:
 * - Updating attendee personal details (PUT /api/v1/users/profile)
 * - Safe clearing of optional profile fields (phone, address) via empty string payload
 * - Password reset verification via OTP with backend auth contract
 */

import { apiRequest } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import {
  UpdateProfileRequest,
  UserProfileResponse,
} from '../types/backendDtos';
import { authService } from './authService';

export const userService = {
  /**
   * Updates attendee profile information (full name, phone, address).
   * Note: AttendeeProfile does not have a website column (Organizer only).
   * When phone or address is cleared to empty string, sending "" clears the database field via coalesce.
   */
  async updateProfile(
    request: UpdateProfileRequest,
    signal?: AbortSignal
  ): Promise<UserProfileResponse> {
    if (!request.fullName || request.fullName.trim().length === 0) {
      throw new Error('Họ và tên không được để trống.');
    }

    const payload: { fullName: string; phone?: string; address?: string } = {
      fullName: request.fullName.trim(),
    };

    if (request.phone !== undefined) {
      payload.phone = request.phone.trim();
    }
    if (request.address !== undefined) {
      payload.address = request.address.trim();
    }

    return await apiRequest<UserProfileResponse>(
      API_ENDPOINTS.USERS.UPDATE_PROFILE,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
        signal,
      }
    );
  },

  /**
   * Sends password reset OTP to user email using authoritative backend endpoint.
   */
  async requestPasswordResetOtp(email: string): Promise<{ message: string }> {
    if (!email || !email.includes('@')) {
      throw new Error('Email không hợp lệ.');
    }
    return await authService.forgotPassword(email);
  },

  /**
   * Completes password reset with 6-digit OTP using authoritative backend contract.
   */
  async resetPasswordWithOtp(
    email: string,
    otp: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    if (!email) {
      throw new Error('Email không được để trống.');
    }
    if (!otp || otp.trim().length !== 6) {
      throw new Error('Mã OTP phải bao gồm 6 chữ số.');
    }
    if (!newPassword || newPassword.length < 8) {
      throw new Error('Mật khẩu mới phải có ít nhất 8 ký tự.');
    }
    if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      throw new Error('Mật khẩu mới phải bao gồm chữ hoa, chữ thường và chữ số.');
    }

    const res = await authService.resetPassword(email, otp.trim(), newPassword);
    return { success: true, message: res.message };
  },
};

