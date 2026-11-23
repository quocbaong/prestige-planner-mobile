/**
 * Review Service for Prestige Planner Mobile (Milestone 5)
 * Handles:
 * - Fetching attendee's reviewable events (GET /api/v1/attendee/reviews/reviewable) with fallback to past attended registrations
 * - Submitting star ratings and feedback comments (POST /api/v1/attendee/reviews)
 * - Fetching reviews submitted by the attendee (GET /api/v1/attendee/reviews)
 * - Fetching public reviews for an event (GET /api/v1/attendee/reviews/events?eventId=...)
 */

import { apiRequest, HttpError } from './apiClient';
import { API_ENDPOINTS } from '../constants/apiEndpoints';
import {
  ReviewRequest,
  ReviewResponse,
  ReviewableEvent,
} from '../types/backendDtos';
import { ticketService } from './ticketService';

export const reviewService = {
  /**
   * Submits a new or updated review for an event.
   * Rating must be between 1.0 and 5.0.
   */
  async submitReview(request: ReviewRequest, signal?: AbortSignal): Promise<ReviewResponse> {
    if (!request.eventId) {
      throw new Error('Mã sự kiện không được để trống.');
    }
    if (typeof request.rating !== 'number' || request.rating < 1.0 || request.rating > 5.0) {
      throw new Error('Đánh giá phải từ 1.0 đến 5.0 sao.');
    }

    return await apiRequest<ReviewResponse>(
      API_ENDPOINTS.REVIEWS.SUBMIT,
      {
        method: 'POST',
        body: JSON.stringify({
          eventId: request.eventId,
          rating: Number(request.rating.toFixed(1)),
          comment: request.comment?.trim() || undefined,
        }),
        signal,
      }
    );
  },

  /**
   * Retrieves all reviews written by the authenticated attendee.
   */
  async getMyReviews(signal?: AbortSignal): Promise<ReviewResponse[]> {
    try {
      const response = await apiRequest<ReviewResponse[]>(
        API_ENDPOINTS.REVIEWS.MY_REVIEWS,
        { signal }
      );
      return Array.isArray(response) ? response : [];
    } catch {
      return [];
    }
  },

  /**
   * Retrieves public reviews for a specific event.
   */
  async getEventReviews(eventId: string, signal?: AbortSignal): Promise<ReviewResponse[]> {
    try {
      const response = await apiRequest<ReviewResponse[]>(
        API_ENDPOINTS.REVIEWS.EVENT_REVIEWS(eventId),
        { signal }
      );
      return Array.isArray(response) ? response : [];
    } catch {
      return [];
    }
  },

  /**
   * Retrieves events eligible for attendee review.
   * - First queries GET /attendee/reviews/reviewable.
   * - If the endpoint returns an array (including an empty array []), returns it directly.
   * - If an auth/permission error occurs (401/403), does NOT fallback — rethrows.
   * - Fallback occurs when endpoint is not deployed (404, or 500 EVENT_INTERNAL_ERROR from Spring NoResourceFoundException).
   * - In fallback, strictly filters for events that have already occurred or where tickets were USED.
   *   Future events (e.g., year 2099) without used tickets are never reviewable.
   */
  async getReviewableEvents(signal?: AbortSignal): Promise<ReviewableEvent[]> {
    // 1. Try dedicated reviewable endpoint
    try {
      const result = await apiRequest<ReviewableEvent[]>(
        API_ENDPOINTS.REVIEWS.REVIEWABLE,
        { signal }
      );
      if (Array.isArray(result)) {
        return result;
      }
    } catch (err: unknown) {
      if (err instanceof HttpError) {
        if (err.status !== 404 && err.status !== 500) {
          throw err;
        }
      } else {
        throw err;
      }
    }

    // 2. Fallback: derive from attendee registrations ONLY when endpoint does not exist (404)
    const ticketsResult = await ticketService.getMyTickets({ signal });
    if (ticketsResult.error) {
      throw new Error(ticketsResult.error);
    }
    const myReviews = await this.getMyReviews(signal);
    const reviewedEventIds = new Set(myReviews.map((r) => r.eventId));

    const eventMap = new Map<string, ReviewableEvent>();
    const now = Date.now();

    for (const order of ticketsResult.orders) {
      if (order.status !== 'PAID' && order.status !== 'ISSUING_TICKETS') {
        continue;
      }

      const eventTimestamp = order.eventDate ? Date.parse(order.eventDate) : NaN;
      const isPastEvent = !Number.isNaN(eventTimestamp) && eventTimestamp <= now;
      const hasUsedTicket = order.tickets?.some((t) => t.status === 'USED') ?? false;

      // Attendee can only review an event if it already happened or ticket was checked in
      if (isPastEvent || hasUsedTicket) {
        if (!eventMap.has(order.eventId)) {
          const hasReviewed = reviewedEventIds.has(order.eventId);
          eventMap.set(order.eventId, {
            eventId: order.eventId,
            eventTitle: order.eventTitle,
            eventDate: order.eventDate,
            eventVenue: order.eventVenue,
            orderId: order.id,
            hasReviewed,
          });
        }
      }
    }

    return Array.from(eventMap.values());
  },
};
