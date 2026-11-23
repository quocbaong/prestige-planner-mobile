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

    const trimmedName = request.fullName.trim();
    if (trimmedName.length > 200) {
      throw new Error('Họ và tên không được vượt quá 200 ký tự.');
    }

    const payload: {
      fullName: string;
      phone?: string;
      address?: string;
      dob?: string | null;
      gender?: string;
      interests?: string;
      bio?: string;
    } = {
      fullName: trimmedName,
    };

    if (request.phone !== undefined) {
      const trimmedPhone = request.phone.trim();
      if (trimmedPhone.length > 20) {
        throw new Error('Số điện thoại không được vượt quá 20 ký tự.');
      }
      payload.phone = trimmedPhone;
    }
    if (request.address !== undefined) {
      const trimmedAddress = request.address.trim();
      if (trimmedAddress.length > 1000) {
        throw new Error('Địa chỉ không được vượt quá 1000 ký tự.');
      }
      payload.address = trimmedAddress;
    }
    if (request.dob !== undefined) {
      const trimmedDob = (request.dob || '').trim();
      if (trimmedDob) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDob) || Number.isNaN(Date.parse(trimmedDob))) {
          throw new Error('Ngày sinh phải đúng định dạng YYYY-MM-DD (ví dụ: 1998-05-20).');
        }
        payload.dob = trimmedDob;
      }
    }
    if (request.gender !== undefined) {
      const trimmedGender = request.gender.trim();
      if (trimmedGender.length > 20) {
        throw new Error('Giới tính không được vượt quá 20 ký tự.');
      }
      payload.gender = trimmedGender;
    }
    if (request.interests !== undefined) {
      const trimmedInterests = request.interests.trim();
      if (trimmedInterests.length > 1000) {
        throw new Error('Sở thích không được vượt quá 1000 ký tự.');
      }
      payload.interests = trimmedInterests;
    }
    if (request.bio !== undefined) {
      const trimmedBio = request.bio.trim();
      if (trimmedBio.length > 2000) {
        throw new Error('Giới thiệu bản thân không được vượt quá 2000 ký tự.');
      }
      payload.bio = trimmedBio;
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

  /**
   * Changes password for the authenticated user using POST /api/v1/auth/change-password.
   * Backend validates currentPassword (@NotBlank) and newPassword (@Size(min = 6, max = 72)).
   */
  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    if (!currentPassword || !currentPassword.trim()) {
      throw new Error('Vui lòng nhập mật khẩu hiện tại.');
    }
    if (!newPassword || newPassword.length < 6 || newPassword.length > 72) {
      throw new Error('Mật khẩu mới phải từ 6 đến 72 ký tự.');
    }

    const res = await authService.changePassword(currentPassword, newPassword);
    return { success: true, message: res.message };
  },
};

