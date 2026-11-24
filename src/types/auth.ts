/**
 * Auth & User Profile Type Definitions
 */

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  avatarUrl?: string;
  role: 'ATTENDEE' | 'ORGANIZER';
  isVerified?: boolean;
  address?: string;
  website?: string;
  dob?: string;
  gender?: string;
  interests?: string;
  bio?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface GoogleAuthRequest {
  idToken: string;
  role?: 'ATTENDEE';
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: 'ATTENDEE';
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export interface ResetPasswordRequest {
  email: string;
  otp: string;
  newPassword: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
}

/**
 * Token Refresh Response DTO
 * Backend AuthApplicationService deliberately returns user: null on refresh to avoid
 * an extra remote call to the user service on the high-frequency 401 hot path.
 */
export interface TokenRefreshResponse {
  accessToken: string;
  refreshToken: string;
  user?: UserProfile | null;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

