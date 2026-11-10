/**
 * VIP Invitations Service for Prestige Planner Mobile (Milestone 6)
 * Handles:
 * - Accepting honor/VIP invitations via Deep Link (GET /api/v1/invitations/{token}/accept)
 * - Validation of invitation tokens and status checking
 */

import { apiRequest } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import { InvitationResponse } from '../types/backendDtos';

export const invitationService = {
  /**
   * Retrieves invitation details for read-only preview without modifying status.
   * Calls authoritative backend endpoint: GET /api/v1/invitations/{token}
   */
  async getInvitation(token: string, signal?: AbortSignal): Promise<InvitationResponse> {
    const trimmedToken = token ? token.trim() : '';

    if (!trimmedToken) {
      throw new Error('Mã thư mời (token) không hợp lệ hoặc để trống.');
    }

    try {
      const response = await apiRequest<InvitationResponse>(
        API_ENDPOINTS.INVITATIONS.PREVIEW(encodeURIComponent(trimmedToken)),
        {
          method: 'GET',
          signal,
        }
      );

      return response;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể tải thông tin thư mời lúc này.';
      throw new Error(msg);
    }
  },

  /**
   * Accepts an invitation using its unique token string.
   * Calls authoritative backend endpoint: GET /api/v1/invitations/{token}/accept
   */
  async acceptInvitation(token: string, signal?: AbortSignal): Promise<InvitationResponse> {
    const trimmedToken = token ? token.trim() : '';

    if (!trimmedToken) {
      throw new Error('Mã thư mời (token) không hợp lệ hoặc để trống.');
    }

    try {
      const response = await apiRequest<InvitationResponse>(
        API_ENDPOINTS.INVITATIONS.ACCEPT(encodeURIComponent(trimmedToken)),
        {
          method: 'GET',
          signal,
        }
      );

      return response;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể tiếp nhận thư mời lúc này.';
      throw new Error(msg);
    }
  },
};

