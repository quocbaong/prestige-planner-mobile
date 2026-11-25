import { HttpError } from '../../services/apiClient';
import { bookingService } from '../../services/bookingService';
import { buildOrderDetailViewModel, OrderDetailViewModel } from './orderDetailViewModel';

export const ORDER_NOT_FOUND_MESSAGE = 'Không tìm thấy đơn hàng';

export type OrderDetailResult =
  | { status: 'FOUND'; order: OrderDetailViewModel }
  | { status: 'NOT_FOUND'; message: string }
  | { status: 'ERROR'; message: string };

export const orderDetailService = {
  /**
   * Loads attendee registration detail from the existing owner-checked endpoint
   * GET /api/v1/attendee/registrations/{registrationId}.
   * Maps 403 and 404 to one generic not-found state without leaking existence.
   */
  async getOrderDetail(orderId: string, signal?: AbortSignal): Promise<OrderDetailResult> {
    const trimmedId = orderId.trim();
    if (!trimmedId) {
      return { status: 'NOT_FOUND', message: ORDER_NOT_FOUND_MESSAGE };
    }

    try {
      const dto = await bookingService.getRegistrationDetail(trimmedId, signal);
      return {
        status: 'FOUND',
        order: buildOrderDetailViewModel(dto),
      };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }

      if (err instanceof HttpError || (err as { isHttpError?: boolean })?.isHttpError) {
        const httpErr = err as HttpError;
        if (httpErr.status === 401) {
          throw err;
        }
        if (httpErr.status === 403 || httpErr.status === 404) {
          return {
            status: 'NOT_FOUND',
            message: ORDER_NOT_FOUND_MESSAGE,
          };
        }
      }

      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Không thể tải thông tin đơn hàng. Vui lòng thử lại.';
      return {
        status: 'ERROR',
        message,
      };
    }
  },
};
