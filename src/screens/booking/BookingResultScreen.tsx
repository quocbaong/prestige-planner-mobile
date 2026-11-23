/**
 * Booking Result Screen (Milestone 3)
 * Displays booking confirmation, handles asynchronous ticket fulfillment delay (ISSUING_TICKETS §17.1),
 * pending payment resume, refund status, and navigation to My Tickets wallet.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Ticket,
  Home,
  RefreshCw,
  CreditCard,
} from 'lucide-react-native';
import { bookingService } from '../../services/bookingService';
import { mapRegistrationToUIOrder } from '../../services/adapters/orderAdapter';
import { UIOrder } from '../../types/domain';
import { formatPrice, formatDateWithTimezone } from '../../utils/eventHelpers';

export default function BookingResultScreen() {
  const router = useRouter();
  const { orderId, seatInfo, paidDetected } = useLocalSearchParams<{
    orderId: string;
    seatInfo?: string;
    paidDetected?: string;
  }>();

  const [order, setOrder] = useState<UIOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const appStateRef = useRef(AppState.currentState);
  const isMountedRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollCountRef = useRef(0);
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCheckingRef = useRef(false);

  const fetchOrderDetail = useCallback(async () => {
    if (!orderId || !isMountedRef.current) return null;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const regDetail = await bookingService.getRegistrationDetail(orderId, controller.signal);
      if (!isMountedRef.current) return null;
      const uiOrder = mapRegistrationToUIOrder(regDetail, null);
      setOrder(uiOrder);
      setError(null);
      return uiOrder;
    } catch (err: unknown) {
      if (!isMountedRef.current) return null;
      if (err instanceof Error && err.name === 'AbortError') return null;
      const msg = err instanceof Error ? err.message : 'Không thể tải thông tin đơn hàng.';
      setError(msg);
      return null;
    }
  }, [orderId]);

  useEffect(() => {
    isMountedRef.current = true;
    fetchOrderDetail().finally(() => {
      if (isMountedRef.current) setLoading(false);
    });
    return () => {
      isMountedRef.current = false;
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [fetchOrderDetail]);

  // AppState listener for background/foreground lifecycle
  const orderStatus = order?.status;
  const shouldPollFulfillment =
    orderStatus === 'ISSUING_TICKETS' ||
    (paidDetected === '1' && orderStatus === 'PENDING_PAYMENT');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      if (nextState === 'active' && shouldPollFulfillment && isMountedRef.current) {
        fetchOrderDetail();
      }
    });
    return () => subscription.remove();
  }, [shouldPollFulfillment, fetchOrderDetail]);

  // Handle ISSUING_TICKETS / post-payment Kafka sync non-overlapping asynchronous polling (§17.1)
  const scheduleNextFulfillPoll = useCallback(
    (delayMs = 2000) => {
      if (
        !isMountedRef.current ||
        !shouldPollFulfillment ||
        !orderId ||
        pollCountRef.current >= 15
      ) {
        return;
      }
      if (pollTimeoutRef.current) clearTimeout(pollTimeoutRef.current);

      pollTimeoutRef.current = setTimeout(async () => {
        if (!isMountedRef.current || !shouldPollFulfillment) return;

        if (appStateRef.current !== 'active' || isCheckingRef.current) {
          scheduleNextFulfillPoll(1000);
          return;
        }

        isCheckingRef.current = true;
        pollCountRef.current += 1;
        try {
          const updated = await fetchOrderDetail();
          if (updated?.status === 'PAID') {
            return;
          }
        } finally {
          isCheckingRef.current = false;
          // Issue 3 Fix: Strictly verify mounted & still awaiting fulfillment before rescheduling!
          if (
            isMountedRef.current &&
            shouldPollFulfillment &&
            pollCountRef.current < 15
          ) {
            scheduleNextFulfillPoll(2000);
          }
        }
      }, delayMs);
    },
    [shouldPollFulfillment, orderId, fetchOrderDetail]
  );

  useEffect(() => {
    if (shouldPollFulfillment) {
      scheduleNextFulfillPoll(2000);
    }
    return () => {
      if (pollTimeoutRef.current) clearTimeout(pollTimeoutRef.current);
    };
  }, [shouldPollFulfillment, scheduleNextFulfillPoll]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await fetchOrderDetail();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <View style={styles.centerScreen}>
        <ActivityIndicator size="large" color="#6366F1" />
        <Text style={styles.loadingText}>Đang kiểm tra trạng thái đơn hàng...</Text>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={styles.centerScreen}>
        <AlertTriangle size={42} color="#EF4444" />
        <Text style={styles.errorTitle}>Lỗi tải dữ liệu</Text>
        <Text style={styles.errorText}>{error || 'Không tìm thấy thông tin đơn hàng.'}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={handleManualRefresh}>
          <Text style={styles.retryBtnText}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isSuccess = order.status === 'PAID';
  const isIssuing =
    order.status === 'ISSUING_TICKETS' ||
    (paidDetected === '1' && order.status === 'PENDING_PAYMENT');
  const isPendingPayment = order.status === 'PENDING_PAYMENT' && paidDetected !== '1';
  const isRecon = order.status === 'AWAITING_RECONCILIATION';
  const isRefunded = order.status === 'REFUNDED';
  const isCancelledOrExpired = order.status === 'CANCELLED' || order.status === 'EXPIRED';

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Result Header Badge */}
        <View style={styles.statusHeader}>
          {isSuccess && (
            <>
              <CheckCircle2 size={56} color="#10B981" />
              <Text style={styles.statusTitle}>Đặt vé thành công!</Text>
              <Text style={styles.statusSubtitle}>
                {order.isFree
                  ? 'Vé miễn phí của bạn đã sẵn sàng trong Ví vé.'
                  : 'Giao dịch chuyển khoản VietQR PayOS đã được xác nhận.'}
              </Text>
            </>
          )}

          {isIssuing && (
            <>
              <View style={styles.pulsingIconBox}>
                <ActivityIndicator size="large" color="#6366F1" />
              </View>
              <Text style={styles.statusTitle}>Đang khởi tạo vé...</Text>
              <Text style={styles.statusSubtitle}>
                Đã nhận thanh toán thành công. Hệ thống đang tiến hành cấp mã vé và mã QR check-in bảo mật.
              </Text>
              <TouchableOpacity
                style={styles.manualRefreshPill}
                onPress={handleManualRefresh}
                disabled={refreshing}
              >
                <RefreshCw size={14} color="#818CF8" />
                <Text style={styles.manualRefreshText}>
                  {refreshing ? 'Đang cập nhật...' : 'Làm mới ngay'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {isPendingPayment && (
            <>
              <Clock size={56} color="#6366F1" />
              <Text style={styles.statusTitle}>Đơn hàng đang chờ thanh toán</Text>
              <Text style={styles.statusSubtitle}>
                Đơn đặt vé chưa hoàn tất thanh toán. Vui lòng thanh toán trước khi hết hạn giữ vé.
              </Text>
              <TouchableOpacity
                style={styles.manualRefreshPill}
                onPress={handleManualRefresh}
                disabled={refreshing}
              >
                <RefreshCw size={14} color="#818CF8" />
                <Text style={styles.manualRefreshText}>
                  {refreshing ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {isRecon && (
            <>
              <Clock size={56} color="#F59E0B" />
              <Text style={styles.statusTitle}>Đang đối soát giao dịch</Text>
              <Text style={styles.statusSubtitle}>
                Thời gian giữ vé đã hết. Nếu bạn vừa chuyển khoản, ngân hàng đang đối soát và hệ thống sẽ tự động cập nhật vé trong vài phút.
              </Text>
              <TouchableOpacity
                style={styles.manualRefreshPill}
                onPress={handleManualRefresh}
                disabled={refreshing}
              >
                <RefreshCw size={14} color="#F59E0B" />
                <Text style={[styles.manualRefreshText, { color: '#F59E0B' }]}>
                  {refreshing ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái'}
                </Text>
              </TouchableOpacity>
            </>
          )}

          {isRefunded && (
            <>
              <RefreshCw size={56} color="#38BDF8" />
              <Text style={styles.statusTitle}>Đơn hàng đã được hoàn tiền</Text>
              <Text style={styles.statusSubtitle}>
                Khoản tiền vé đã được hoàn trả lại theo quy định của ban tổ chức sự kiện.
              </Text>
            </>
          )}

          {isCancelledOrExpired && (
            <>
              <XCircle size={56} color="#EF4444" />
              <Text style={styles.statusTitle}>Đơn hàng đã hủy hoặc hết hạn</Text>
              <Text style={styles.statusSubtitle}>
                Chỗ giữ vé đã được hoàn trả về kho. Vui lòng thực hiện đặt lại vé nếu muốn tham dự.
              </Text>
            </>
          )}
        </View>

        {/* Order Details Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Chi tiết đơn hàng</Text>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Mã đơn hàng</Text>
            <Text style={styles.detailValueBold}>{order.orderNumber || order.id.slice(0, 8).toUpperCase()}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Sự kiện</Text>
            <Text style={styles.detailValue} numberOfLines={2}>
              {order.eventTitle}
            </Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Thời gian</Text>
            <Text style={styles.detailValue}>{formatDateWithTimezone(order.eventDate)}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Địa điểm</Text>
            <Text style={styles.detailValue}>{order.eventVenue}</Text>
          </View>

          {seatInfo && (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Vị trí ghế</Text>
              <Text style={styles.detailValueBold}>{seatInfo.replace(/^Ghế:\s*/, '')}</Text>
            </View>
          )}

          <View style={[styles.detailRow, styles.dividerRow]}>
            <Text style={styles.detailLabel}>Tổng thanh toán</Text>
            <Text style={styles.detailPrice}>{formatPrice(order.finalAmount)}</Text>
          </View>
        </View>

        {/* Issued Tickets Section (If available) */}
        {order.tickets && order.tickets.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Danh sách vé ({order.tickets.length})</Text>
            {order.tickets.map((t, idx) => (
              <View key={t.id || idx} style={styles.ticketItem}>
                <View style={styles.ticketIcon}>
                  <Ticket size={20} color="#818CF8" />
                </View>
                <View style={styles.ticketInfo}>
                  <Text style={styles.ticketName}>{t.typeName}</Text>
                  <Text style={styles.ticketCode}>
                    Mã vé: {t.code || (isIssuing ? 'Đang tạo mã...' : '---')}
                  </Text>
                </View>
                <View
                  style={[
                    styles.ticketBadge,
                    t.status === 'ACTIVE' ? styles.badgeActive : styles.badgePending,
                  ]}
                >
                  <Text style={styles.ticketBadgeText}>{t.status}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Sticky Bottom Actions */}
      <View style={styles.bottomBar}>
        {isSuccess ? (
          <>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => router.replace('/(tabs)/tickets')}
              activeOpacity={0.8}
            >
              <Ticket size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Xem vé trong Ví vé</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => router.replace('/(tabs)')}
              activeOpacity={0.8}
            >
              <Home size={18} color="#818CF8" />
              <Text style={styles.secondaryBtnText}>Về Trang chủ</Text>
            </TouchableOpacity>
          </>
        ) : isPendingPayment ? (
          <>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() =>
                router.replace({
                  pathname: '/booking/checkout',
                  params: { orderId: order.id, eventId: order.eventId },
                })
              }
              activeOpacity={0.8}
            >
              <CreditCard size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Tiếp tục thanh toán</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => router.replace('/(tabs)')}
              activeOpacity={0.8}
            >
              <Home size={18} color="#818CF8" />
              <Text style={styles.secondaryBtnText}>Về Trang chủ</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace('/(tabs)')}
            activeOpacity={0.8}
          >
            <Home size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Về Trang chủ</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  centerScreen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    color: '#64748B',
    fontSize: 14,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 8,
  },
  errorText: {
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 12,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 120,
    gap: 20,
  },
  statusHeader: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  pulsingIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statusTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  statusSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 16,
  },
  manualRefreshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 6,
    marginTop: 8,
  },
  manualRefreshText: {
    color: '#4F46E5',
    fontSize: 12,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 13,
    color: '#64748B',
  },
  detailValue: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500',
    maxWidth: '65%',
    textAlign: 'right',
  },
  detailValueBold: {
    fontSize: 14,
    color: '#4F46E5',
    fontWeight: '700',
  },
  dividerRow: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    marginTop: 4,
  },
  detailPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
  },
  ticketItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  ticketIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketInfo: {
    flex: 1,
    gap: 2,
  },
  ticketName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  ticketCode: {
    fontSize: 12,
    color: '#64748B',
  },
  ticketBadge: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  badgeActive: {
    backgroundColor: '#ECFDF5',
  },
  badgePending: {
    backgroundColor: '#FFFBEB',
  },
  ticketBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  primaryBtn: {
    backgroundColor: '#4F46E5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  secondaryBtnText: {
    color: '#4F46E5',
    fontWeight: '600',
    fontSize: 14,
  },
});
