import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Receipt,
  RefreshCw,
  Send,
  Ticket,
} from 'lucide-react-native';
import { Colors } from '../../constants/theme';
import { ORDER_NOT_FOUND_MESSAGE, orderDetailService } from './orderDetailService';
import {
  formatOrderAmount,
  formatOrderDateTime,
  OrderDetailViewModel,
} from './orderDetailViewModel';

export interface OrderDetailScreenProps {
  orderId: string;
}

function getStatusBadgeStyle(status: string) {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
    case 'ACTIVE':
      return {
        container: styles.badgeSuccess,
        text: styles.badgeTextSuccess,
      };
    case 'PENDING':
      return {
        container: styles.badgeWarning,
        text: styles.badgeTextWarning,
      };
    case 'CANCELLED':
    case 'REFUNDED':
      return {
        container: styles.badgeDanger,
        text: styles.badgeTextDanger,
      };
    case 'USED':
    default:
      return {
        container: styles.badgeNeutral,
        text: styles.badgeTextNeutral,
      };
  }
}

export default function OrderDetailScreen({ orderId }: OrderDetailScreenProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<boolean>(true);
  const [order, setOrder] = useState<OrderDetailViewModel | null>(null);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOrder = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setNotFoundMessage(null);
      setErrorMessage(null);

      try {
        const result = await orderDetailService.getOrderDetail(orderId, signal);
        if (signal?.aborted) return;

        if (result.status === 'FOUND') {
          setOrder(result.order);
        } else if (result.status === 'NOT_FOUND') {
          setOrder(null);
          setNotFoundMessage(result.message);
        } else {
          setOrder(null);
          setErrorMessage(result.message);
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setOrder(null);
        setErrorMessage('Không thể tải thông tin đơn hàng. Vui lòng thử lại.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [orderId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadOrder(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadOrder]);

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/tickets');
    }
  };

  const handleOpenEvent = (eventId: string) => {
    router.push({
      pathname: '/events/[id]',
      params: { id: eventId },
    });
  };

  const handleOpenTicket = (ticketId: string) => {
    router.push({
      pathname: '/tickets/[id]',
      params: { id: ticketId },
    });
  };

  const orderStatusStyle = getStatusBadgeStyle(order?.status ?? '');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.card} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleGoBack}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chi tiết đơn hàng</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.stateBody}>Đang tải thông tin đơn hàng...</Text>
        </View>
      ) : notFoundMessage ? (
        <View style={styles.centerState}>
          <View style={styles.stateIconWrap}>
            <Receipt size={32} color={Colors.textMuted} />
          </View>
          <Text style={styles.stateTitle}>{notFoundMessage || ORDER_NOT_FOUND_MESSAGE}</Text>
          <Text style={styles.stateBody}>
            Đơn hàng không tồn tại hoặc bạn không có quyền xem đơn hàng này.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleGoBack}>
            <Text style={styles.primaryBtnText}>Quay lại</Text>
          </TouchableOpacity>
        </View>
      ) : errorMessage ? (
        <View style={styles.centerState}>
          <Text style={styles.stateTitle}>Đã xảy ra lỗi</Text>
          <Text style={styles.stateBody}>{errorMessage}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => loadOrder()}>
            <RefreshCw size={16} color={Colors.textInverse} />
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : order ? (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Order Summary Card */}
          <View style={styles.card}>
            <View style={styles.orderHeaderRow}>
              <View style={styles.orderNumberBlock}>
                <Text style={styles.fieldLabel}>Mã đơn hàng</Text>
                <Text style={styles.orderNumberText}>{order.orderNumber}</Text>
              </View>
              <View style={[styles.badge, orderStatusStyle.container]}>
                <Text style={[styles.badgeText, orderStatusStyle.text]}>{order.status}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Event Link */}
            <TouchableOpacity
              style={styles.eventLinkCard}
              onPress={() => handleOpenEvent(order.eventId)}
              accessibilityRole="button"
              accessibilityLabel={`Xem sự kiện ${order.eventTitle}`}
            >
              <View style={styles.eventLinkContent}>
                <Text style={styles.fieldLabel}>Sự kiện</Text>
                <Text style={styles.eventTitle}>{order.eventTitle}</Text>
                <View style={styles.metaRow}>
                  <MapPin size={13} color={Colors.textSecondary} />
                  <Text style={styles.metaText}>{order.eventVenue}</Text>
                </View>
                {order.eventStartDate ? (
                  <View style={styles.metaRow}>
                    <Calendar size={13} color={Colors.textSecondary} />
                    <Text style={styles.metaText}>
                      {formatOrderDateTime(order.eventStartDate)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <ArrowRight size={18} color={Colors.primary} />
            </TouchableOpacity>
          </View>

          {/* Amounts Card */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Thanh toán</Text>
            <View style={styles.amountRow}>
              <Text style={styles.amountLabel}>Tạm tính</Text>
              <Text style={styles.amountValue}>
                {formatOrderAmount(order.totalAmount, order.currency)}
              </Text>
            </View>
            {order.discountAmount > 0 ? (
              <View style={styles.amountRow}>
                <Text style={styles.amountLabel}>Giảm giá</Text>
                <Text style={styles.discountValue}>
                  -{formatOrderAmount(order.discountAmount, order.currency)}
                </Text>
              </View>
            ) : null}
            <View style={styles.divider} />
            <View style={styles.amountRow}>
              <Text style={styles.totalLabel}>Tổng thanh toán</Text>
              <Text style={styles.totalValue}>
                {formatOrderAmount(order.finalAmount, order.currency)}
              </Text>
            </View>
          </View>

          {/* Timestamps Card */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Thời gian</Text>
            {order.createdAt ? (
              <View style={styles.timeRow}>
                <View style={styles.metaRow}>
                  <Clock size={14} color={Colors.textSecondary} />
                  <Text style={styles.timeLabel}>Ngày tạo</Text>
                </View>
                <Text style={styles.timeValue}>{formatOrderDateTime(order.createdAt)}</Text>
              </View>
            ) : null}
            {order.confirmedAt ? (
              <View style={styles.timeRow}>
                <View style={styles.metaRow}>
                  <Clock size={14} color={Colors.success} />
                  <Text style={styles.timeLabel}>Xác nhận</Text>
                </View>
                <Text style={styles.timeValue}>{formatOrderDateTime(order.confirmedAt)}</Text>
              </View>
            ) : null}
            {order.cancelledAt ? (
              <View style={styles.timeRow}>
                <View style={styles.metaRow}>
                  <Clock size={14} color={Colors.error} />
                  <Text style={styles.timeLabel}>Đã hủy</Text>
                </View>
                <Text style={styles.timeValue}>{formatOrderDateTime(order.cancelledAt)}</Text>
              </View>
            ) : null}
          </View>

          {/* Tickets List */}
          <View style={styles.ticketsSection}>
            <Text style={styles.sectionTitle}>Vé trong đơn ({order.tickets.length})</Text>
            {order.tickets.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.stateBody}>Chưa có vé nào được phát hành cho đơn hàng này.</Text>
              </View>
            ) : (
              order.tickets.map((ticket) => {
                const ticketStatusStyle = getStatusBadgeStyle(ticket.status);
                return (
                  <View key={ticket.id} style={styles.ticketCard}>
                    <View style={styles.ticketTopRow}>
                      <View style={styles.ticketTitleRow}>
                        <Ticket size={16} color={Colors.primary} />
                        <Text style={styles.ticketTypeName}>{ticket.ticketTypeName}</Text>
                      </View>
                      <View style={[styles.badge, ticketStatusStyle.container]}>
                        <Text style={[styles.badgeText, ticketStatusStyle.text]}>
                          {ticket.status}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.ticketMetaGrid}>
                      <View style={styles.ticketMetaItem}>
                        <Text style={styles.fieldLabel}>Giá vé</Text>
                        <Text style={styles.ticketMetaValue}>
                          {formatOrderAmount(ticket.ticketPrice, order.currency)}
                        </Text>
                      </View>

                      <View style={styles.ticketMetaItem}>
                        <Text style={styles.fieldLabel}>Chuyển nhượng</Text>
                        <View style={styles.transferRow}>
                          {ticket.transfer.isTransferred ? (
                            <Send size={12} color={Colors.primary} />
                          ) : null}
                          <Text
                            style={[
                              styles.ticketMetaValue,
                              ticket.transfer.isTransferred && styles.transferActiveText,
                            ]}
                          >
                            {ticket.transfer.label}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {ticket.transfer.isTransferred &&
                    (ticket.transfer.recipientDisplay || ticket.transfer.transferredAt) ? (
                      <View style={styles.transferDetailsBox}>
                        {ticket.transfer.recipientDisplay ? (
                          <Text style={styles.transferDetailText}>
                            Người nhận: {ticket.transfer.recipientDisplay}
                          </Text>
                        ) : null}
                        {ticket.transfer.transferredAt ? (
                          <Text style={styles.transferDetailText}>
                            Thời gian: {formatOrderDateTime(ticket.transfer.transferredAt)}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    {ticket.checkedInAt ? (
                      <Text style={styles.checkedInText}>
                        Đã check-in: {formatOrderDateTime(ticket.checkedInAt)}
                      </Text>
                    ) : null}

                    <TouchableOpacity
                      style={styles.viewTicketBtn}
                      onPress={() => handleOpenTicket(ticket.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Xem vé ${ticket.ticketTypeName}`}
                    >
                      <Text style={styles.viewTicketBtnText}>Xem vé</Text>
                      <ArrowRight size={15} color={Colors.textInverse} />
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
  headerSpacer: {
    width: 36,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 32,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  stateIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textInverse,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  orderHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  orderNumberBlock: {
    flex: 1,
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  orderNumberText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeSuccess: {
    backgroundColor: Colors.successBg,
    borderWidth: 1,
    borderColor: Colors.successBorder,
  },
  badgeTextSuccess: {
    color: Colors.success,
  },
  badgeWarning: {
    backgroundColor: Colors.warningBg,
    borderWidth: 1,
    borderColor: Colors.vipGoldBorder,
  },
  badgeTextWarning: {
    color: Colors.vipGold,
  },
  badgeDanger: {
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
  },
  badgeTextDanger: {
    color: Colors.error,
  },
  badgeNeutral: {
    backgroundColor: Colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badgeTextNeutral: {
    color: Colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderLight,
  },
  eventLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  eventLinkContent: {
    flex: 1,
    gap: 4,
  },
  eventTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 12,
    color: Colors.textSecondary,
    flex: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  amountLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  amountValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text,
  },
  discountValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.success,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.primary,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timeLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  timeValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  ticketsSection: {
    gap: 10,
  },
  ticketCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  ticketTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  ticketTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  ticketTypeName: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    flex: 1,
  },
  ticketMetaGrid: {
    flexDirection: 'row',
    gap: 16,
  },
  ticketMetaItem: {
    flex: 1,
    gap: 3,
  },
  ticketMetaValue: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  transferActiveText: {
    color: Colors.primary,
  },
  transferDetailsBox: {
    backgroundColor: Colors.primaryLight,
    borderRadius: 10,
    padding: 10,
    gap: 2,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  transferDetailText: {
    fontSize: 12,
    color: Colors.text,
  },
  checkedInText: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  viewTicketBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
  },
  viewTicketBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textInverse,
  },
});
