/**
 * Event Discovery & Catalog Service for Attendee Mobile
 * Interacts with Event Service exclusively via the API Gateway (/api/v1).
 * Strictly reads ticket types from event.ticketTypes (never calls Organizer endpoints).
 */

import { Linking, Platform } from 'react-native';
import { apiRequest } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import {
  EventDetailDTO,
  EventSummaryDTO,
  EventPageDTO,
  EventScheduleItem,
} from '../types/events';
import { resolveEventImageUrl } from '../utils/eventHelpers';

function normalizeEventSummaryImages(event: EventSummaryDTO): EventSummaryDTO {
  return {
    ...event,
    bannerUrl: resolveEventImageUrl(event.bannerUrl),
    thumbnailUrl: resolveEventImageUrl(event.thumbnailUrl),
  };
}

export interface EventFilterOptions {
  search?: string;
  category?: string;
  city?: string;
  startDateFrom?: string;
  startDateTo?: string;
  page?: number;
  size?: number;
  signal?: AbortSignal;
}

export const eventService = {
  /**
   * Fetches featured hot events for the discovery carousel.
   */
  async getFeaturedEvents(signal?: AbortSignal): Promise<EventSummaryDTO[]> {
    const list = await apiRequest<EventSummaryDTO[]>(API_ENDPOINTS.EVENTS.FEATURED, {
      method: 'GET',
      skipAuth: true,
      signal,
    });
    return (list || []).map(normalizeEventSummaryImages);
  },

  /**
   * Fetches paginated events with optional filters (search, category, city, date range).
   */
  async getEvents(options: EventFilterOptions = {}): Promise<EventPageDTO> {
    const params = new URLSearchParams();
    if (options.search) params.set('search', options.search);
    if (options.category && options.category !== 'ALL') params.set('category', options.category);
    if (options.city && options.city !== 'ALL') params.set('city', options.city);
    if (options.startDateFrom) params.set('startDateFrom', options.startDateFrom);
    if (options.startDateTo) params.set('startDateTo', options.startDateTo);
    params.set('page', String(options.page ?? 0));
    params.set('size', String(options.size ?? 20));

    const queryString = params.toString();
    const endpoint = queryString ? `${API_ENDPOINTS.EVENTS.LIST}?${queryString}` : API_ENDPOINTS.EVENTS.LIST;

    const pageRes = await apiRequest<EventPageDTO>(endpoint, {
      method: 'GET',
      skipAuth: true,
      signal: options.signal,
    });
    return {
      ...pageRes,
      content: (pageRes.content || []).map(normalizeEventSummaryImages),
    };
  },

  /**
   * Fetches detailed information for a specific event.
   * Strictly reads ticket tiers from event.ticketTypes (Attendee role constraint).
   */
  async getEventDetail(id: string): Promise<EventDetailDTO> {
    const detail = await apiRequest<EventDetailDTO>(API_ENDPOINTS.EVENTS.DETAIL(id), {
      method: 'GET',
      skipAuth: true,
    });
    return {
      ...detail,
      bannerUrl: resolveEventImageUrl(detail.bannerUrl),
      thumbnailUrl: resolveEventImageUrl(detail.thumbnailUrl),
    };
  },

  /**
   * Fetches the speaker/session schedule for an event if available.
   */
  async getEventSchedules(id: string): Promise<EventScheduleItem[]> {
    try {
      return await apiRequest<EventScheduleItem[]>(`${API_ENDPOINTS.EVENTS.DETAIL(id)}/schedules`, {
        method: 'GET',
        skipAuth: true,
      });
    } catch {
      return [];
    }
  },

  /**
   * Opens the device's native map application for navigation (Google Maps / Apple Maps).
   * Fulfills Milestone 2 DoD: "Bấm địa điểm mở đúng ứng dụng bản đồ của thiết bị."
   */
  async openMapNavigation(address: string, latitude?: number, longitude?: number): Promise<void> {
    if (!address && !latitude && !longitude) return;

    const encodedAddress = encodeURIComponent(address || 'Địa điểm sự kiện');
    let url = '';

    if (Platform.OS === 'ios') {
      if (latitude && longitude) {
        url = `maps://?ll=${latitude},${longitude}&q=${encodedAddress}`;
      } else {
        url = `maps://?q=${encodedAddress}`;
      }
    } else {
      if (latitude && longitude) {
        url = `geo:${latitude},${longitude}?q=${encodedAddress}`;
      } else {
        url = `geo:0,0?q=${encodedAddress}`;
      }
    }

    const webMapsFallback = ['https:', '//www.google.com/maps/search/?api=1&query='].join('') + encodedAddress;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Linking.openURL(webMapsFallback);
      }
    } catch {
      await Linking.openURL(webMapsFallback);
    }
  },
};
