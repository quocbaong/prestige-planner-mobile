/**
 * Ticket Selection Screen (Milestone 3: Ticket Booking & VietQR PayOS Payment Flow)
 * Provides ticket tier selection, quota enforcement, Idempotency-Key retention, and order creation.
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
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Ticket, ShieldCheck, Plus, Minus, AlertCircle, Armchair } from 'lucide-react-native';
import { eventService } from '../../services/eventService';
import { bookingService } from '../../services/bookingService';
import { EventDetailDTO, TicketTypeProjection } from '../../types/events';
import { TicketSelectionRequest } from '../../types/backendDtos';
import {
  isTicketTierAvailable,
  getTicketTierStatus,
  formatPrice,
  isOnlineEvent,
} from '../../utils/eventHelpers';
import {
  computeBookingPayloadHash,
  resolveIdempotencyKey,
} from '../../utils/idempotency';
import { useAuth } from '../../features/auth/useAuth';
import { mapRegistrationToUIOrder } from '../../services/adapters/orderAdapter';
import {
  saveBookingAttempt,
  getBookingAttempt,
  updateBookingAttemptOrderId,
  getActiveAccountId,
} from '../../services/storage/cacheStorage';
import SeatSelectionModal, { SelectedSeat } from '../../components/booking/SeatSelectionModal';

export default function SelectTicketScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { eventId, initialSeats } = useLocalSearchParams<{
    eventId: string;
    initialSeats?: string;
  }>();

  const [event, setEvent] = useState<EventDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<SelectedSeat[]>(() => {
    if (initialSeats) {
      try {
        const parsed = JSON.parse(initialSeats);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        return [];
      }
    }
    return [];
  });
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>(() => {
    if (initialSeats) {
      try {
        const parsed: SelectedSeat[] = JSON.parse(initialSeats);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const counts: Record<string, number> = {};
          parsed.forEach((s) => {
            counts[s.tierId] = (counts[s.tierId] || 0) + 1;
          });
          return counts;
        }
      } catch {
        return {};
      }
    }
    return {};
  });
  const [isSeatModalOpen, setIsSeatModalOpen] = useState(false);

  const handleConfirmSeats = (seats: SelectedSeat[]) => {
    setSelectedSeats(seats);
    const counts: Record<string, number> = {};
    seats.forEach((s) => {
      counts[s.tierId] = (counts[s.tierId] || 0) + 1;
    });
    setSelectedQuantities(counts);
  };

  // Idempotency tracking: retains key across retries if payload hasn't changed
  const idempotencyKeyRef = useRef<string>('');
  const lastHashRef = useRef<string>('');

  const loadDetail = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await eventService.getEventDetail(eventId);
      setEvent(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin hạng vé.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleQuantityChange = (tier: TicketTypeProjection, delta: number) => {
    if (!isTicketTierAvailable(tier)) {
      const { label } = getTicketTierStatus(tier, undefined, event?.timezone);
      Alert.alert('Không thể chọn vé', `Hạng vé "${tier.name}" hiện không thể đặt (${label}).`);
      return;
    }

    const current = selectedQuantities[tier.id] || 0;
    const next = current + delta;
    if (next < 0) return;

    const maxLimit = tier.maxPerOrder || 4;
    const availableQuota = tier.totalQuantity - tier.soldQuantity;
    const effectiveMax = Math.min(maxLimit, Math.max(0, availableQuota));

    if (next > effectiveMax) {
      Alert.alert(
        'Giới hạn đặt vé',
        `Hạng vé "${tier.name}" chỉ cho phép tối đa ${effectiveMax} vé mỗi đơn.`
      );
      return;
    }

    setSelectedQuantities((prev) => ({
      ...prev,
      [tier.id]: next,
    }));
  };

  const totalTickets = Object.values(selectedQuantities).reduce((a, b) => a + b, 0);
  const totalPrice = (event?.ticketTypes || []).reduce((sum, tier) => {
    const qty = selectedQuantities[tier.id] || 0;
    return sum + qty * (tier.price || 0);
  }, 0);

  const handleProceedToPayment = async () => {
    if (!eventId || totalTickets === 0 || submitting) return;

    const tickets: TicketSelectionRequest[] = Object.entries(selectedQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity }));

    if (tickets.length === 0) {
      Alert.alert('Chưa chọn vé', 'Vui lòng chọn ít nhất 1 vé để tiếp tục đặt vé.');
      return;
    }

    // Determine current account for persistence partition
    const accountId = user?.id || (await getActiveAccountId()) || 'guest';

    // Compute payload hash and determine Idempotency-Key with persistent storage recovery
    const currentHash = computeBookingPayloadHash(tickets);
    const existingAttempt = await getBookingAttempt(accountId, eventId, currentHash);
    const ATTEMPT_TTL_MS = 30 * 60 * 1000; // 30 minutes TTL
    const isAttemptValid =
      existingAttempt && Date.now() - existingAttempt.createdAt < ATTEMPT_TTL_MS;

    // Issue 1 Fix: If an attempt with a saved orderId already exists, check if we can resume directly
    if (isAttemptValid && existingAttempt.orderId) {
      try {
        const existingOrder = await bookingService.getRegistrationDetail(existingAttempt.orderId);
        if (existingOrder && existingOrder.status !== 'CANCELLED') {
          const uiOrder = mapRegistrationToUIOrder(existingOrder, null);
          if (uiOrder.isFree) {
            router.replace({ pathname: '/booking/result', params: { orderId: existingOrder.id } });
          } else {
            router.replace({ pathname: '/booking/checkout', params: { orderId: existingOrder.id, eventId } });
          }
          return;
        }
      } catch {
        // If order check fails (e.g. 404), fall through to proceed with booking
      }
    }

    // Issue 1 Fix: Use BOTH stored key and stored payloadHash so resolveIdempotencyKey
    // knows the payload matches and does NOT generate a new key on screen reopen!
    const previousHash = isAttemptValid ? existingAttempt.payloadHash : lastHashRef.current;
    const baseKey = isAttemptValid ? existingAttempt.idempotencyKey : idempotencyKeyRef.current;
    const { key } = resolveIdempotencyKey(
      baseKey,
      previousHash,
      currentHash
    );

    idempotencyKeyRef.current = key;
    lastHashRef.current = currentHash;

    // Persist booking attempt BEFORE POST to protect against unmount / crash drop!
    await saveBookingAttempt({
      id: existingAttempt?.id || key,
      accountId,
      eventId,
      payloadHash: currentHash,
      idempotencyKey: key,
      orderId: existingAttempt?.orderId,
      createdAt: existingAttempt?.createdAt || Date.now(),
    });

    const seatInfo =
      selectedSeats.length > 0
        ? `Ghế: ${selectedSeats.map((s) => s.id).join(', ')}`
        : undefined;

    setSubmitting(true);
    try {
      const order = await bookingService.executeBookingFlow(eventId, tickets, key, {
        notes: seatInfo,
      });

      // Persist orderId upon successful creation
      await updateBookingAttemptOrderId(accountId, eventId, currentHash, order.id);

      if (order.isFree) {
        // Free tickets: navigate directly to result page
        router.replace({
          pathname: '/booking/result',
          params: { orderId: order.id, ...(seatInfo ? { seatInfo } : {}) },
        });
      } else {
        // Paid tickets: ALWAYS navigate to VietQR checkout (handles both available and pending payment-link)
        router.replace({
          pathname: '/booking/checkout',
          params: { orderId: order.id, eventId, ...(seatInfo ? { seatInfo } : {}) },
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể hoàn tất đăng ký vé.';
      Alert.alert('Đăng ký không thành công', `${message}\n\nBạn có thể nhấn "Tiếp tục" để thử lại.`);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerScreen}>
        <ActivityIndicator size="large" color="#6366F1" />
        <Text style={styles.loadingText}>Đang tải danh sách hạng vé...</Text>
      </View>
    );
  }

  if (error || !event) {
    return (
      <View style={styles.centerScreen}>
        <AlertCircle size={40} color="#EF4444" />
        <Text style={styles.errorText}>{error || 'Không tìm thấy sự kiện'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={loadDetail}>
          <Text style={styles.retryText}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
          disabled={submitting}
        >
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>Chọn hạng vé</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {event.title}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Event Summary Card */}
        <View style={styles.eventCard}>
          <Text style={styles.eventCardTitle}>{event.title}</Text>
          <Text style={styles.eventCardMeta}>
            {isOnlineEvent(event)
              ? 'Trực tuyến (Online)'
              : [event.venue, event.city].filter(Boolean).join(' • ') || 'Đang cập nhật địa điểm'}
          </Text>
        </View>

        {/* Interactive Seat Map Trigger for In-Person Events */}
        {!isOnlineEvent(event) && (
          <TouchableOpacity
            style={styles.seatMapCard}
            onPress={() => setIsSeatModalOpen(true)}
            activeOpacity={0.8}
          >
            <View style={styles.seatMapIconBox}>
              <Armchair size={20} color="#4F46E5" />
            </View>
            <View style={styles.seatMapInfo}>
              <Text style={styles.seatMapTitle}>
                {selectedSeats.length > 0
                  ? `Đã chọn ${selectedSeats.length} chỗ ngồi`
                  : 'Chọn chỗ ngồi trên sơ đồ'}
              </Text>
              <Text style={styles.seatMapSubtitle} numberOfLines={1}>
                {selectedSeats.length > 0
                  ? `Ghế: ${selectedSeats.map((s) => s.id).join(', ')}`
                  : 'Xem trực quan khán đài và chọn vị trí ngồi mong muốn'}
              </Text>
            </View>
            <Text style={styles.seatMapActionText}>
              {selectedSeats.length > 0 ? 'Đổi ghế' : 'Mở sơ đồ'}
            </Text>
          </TouchableOpacity>
        )}

        {/* Selected Seats Badges */}
        {selectedSeats.length > 0 && (
          <View style={styles.selectedSeatsBox}>
            <View style={styles.selectedSeatsHeader}>
              <Text style={styles.selectedSeatsTitle}>
                Vị trí ghế đã giữ ({selectedSeats.length}):
              </Text>
              <TouchableOpacity onPress={() => setSelectedSeats([])} activeOpacity={0.7}>
                <Text style={styles.clearSeatsText}>Bỏ chọn tất cả</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.seatBadgeList}>
              {selectedSeats.map((s) => (
                <View key={s.id} style={styles.seatPill}>
                  <Armchair size={11} color="#FFFFFF" />
                  <Text style={styles.seatPillText}>{s.id}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Ticket Tiers List */}
        <Text style={styles.sectionHeading}>Hạng vé khả dụng</Text>

        {!event.ticketTypes || event.ticketTypes.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>Sự kiện chưa mở bán hạng vé nào.</Text>
          </View>
        ) : (
          event.ticketTypes.map((tier) => {
            const { isAvailable, label: tierStatusLabel } = getTicketTierStatus(
              tier,
              undefined,
              event.timezone
            );
            const qty = selectedQuantities[tier.id] || 0;
            const remaining = Math.max(0, tier.totalQuantity - tier.soldQuantity);

            return (
              <View key={tier.id} style={styles.tierCard}>
                <View style={styles.tierHeader}>
                  <View style={styles.tierNameRow}>
                    <Ticket size={18} color="#818CF8" />
                    <Text style={styles.tierName}>{tier.name}</Text>
                  </View>
                  <Text style={styles.tierPrice}>{formatPrice(tier.price)}</Text>
                </View>

                <View style={styles.tierMetaRow}>
                  <Text style={styles.tierQuota}>
                    Tối đa {tier.maxPerOrder || 4} vé/đơn • Còn lại {remaining} vé
                  </Text>
                  <Text style={[styles.tierStatus, isAvailable ? styles.statusAvail : styles.statusSoldOut]}>
                    {tierStatusLabel}
                  </Text>
                </View>

                {isAvailable && (
                  <View style={styles.quantityRow}>
                    <Text style={styles.qtyLabel}>Số lượng:</Text>
                    <View style={styles.qtyControl}>
                      <TouchableOpacity
                        style={[styles.qtyBtn, (qty === 0 || submitting) && styles.qtyBtnDisabled]}
                        onPress={() => handleQuantityChange(tier, -1)}
                        disabled={qty === 0 || submitting}
                      >
                        <Minus size={16} color={qty === 0 || submitting ? '#94A3B8' : '#0F172A'} />
                      </TouchableOpacity>
                      <Text style={styles.qtyValue}>{qty}</Text>
                      <TouchableOpacity
                        style={[styles.qtyBtn, submitting && styles.qtyBtnDisabled]}
                        onPress={() => handleQuantityChange(tier, 1)}
                        disabled={submitting}
                      >
                        <Plus size={16} color={submitting ? '#94A3B8' : '#0F172A'} />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}

        {/* Security & Idempotency Notice */}
        <View style={styles.milestoneNotice}>
          <ShieldCheck size={18} color="#818CF8" />
          <Text style={styles.milestoneNoticeText}>
            Hệ thống áp dụng mã định danh giao dịch an toàn (Idempotency-Key). Giữ nguyên phiên khi mất kết nối mạng để chống tạo đơn trùng lặp.
          </Text>
        </View>
      </ScrollView>

      {/* Sticky Bottom Summary Bar */}
      <View style={styles.bottomBar}>
        <View style={styles.summaryInfo}>
          <Text style={styles.summaryLabel}>Đã chọn {totalTickets} vé</Text>
          <Text style={styles.summaryPrice}>{formatPrice(totalPrice)}</Text>
        </View>
        <TouchableOpacity
          style={[styles.checkoutBtn, (totalTickets === 0 || submitting) && styles.checkoutBtnDisabled]}
          onPress={handleProceedToPayment}
          disabled={totalTickets === 0 || submitting}
          activeOpacity={0.85}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.checkoutBtnText}>
              {totalPrice === 0 ? 'Nhận vé miễn phí' : 'Tiếp tục thanh toán'}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Seat Selection Modal */}
      <SeatSelectionModal
        visible={isSeatModalOpen}
        onClose={() => setIsSeatModalOpen(false)}
        event={event}
        currentSelectedSeats={selectedSeats}
        onConfirmSeats={handleConfirmSeats}
      />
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
  errorText: {
    color: '#DC2626',
    fontSize: 16,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 12,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  backButton: {
    padding: 6,
  },
  headerTitleBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
    gap: 16,
  },
  eventCard: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  eventCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  eventCardMeta: {
    fontSize: 13,
    color: '#64748B',
  },
  seatMapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  seatMapIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#E0E7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seatMapInfo: {
    flex: 1,
    gap: 2,
  },
  seatMapTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#312E81',
  },
  seatMapSubtitle: {
    fontSize: 11,
    color: '#4338CA',
  },
  seatMapActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
    textDecorationLine: 'underline',
  },
  selectedSeatsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 10,
  },
  selectedSeatsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  selectedSeatsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  clearSeatsText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#EF4444',
  },
  seatBadgeList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  seatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F97316',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 5,
  },
  seatPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptyContainer: {
    padding: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: '#64748B',
  },
  tierCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  tierHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tierNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tierName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  tierPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#059669',
  },
  tierMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tierQuota: {
    fontSize: 12,
    color: '#64748B',
  },
  tierStatus: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusAvail: {
    color: '#059669',
  },
  statusSoldOut: {
    color: '#DC2626',
  },
  quantityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  qtyLabel: {
    fontSize: 14,
    color: '#0F172A',
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qtyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  qtyBtnDisabled: {
    opacity: 0.4,
  },
  qtyValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    minWidth: 28,
    textAlign: 'center',
  },
  milestoneNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    padding: 12,
    borderRadius: 8,
    gap: 10,
    marginTop: 8,
  },
  milestoneNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#312E81',
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  summaryInfo: {
    gap: 2,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  summaryPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: '#059669',
  },
  checkoutBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
    minWidth: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkoutBtnDisabled: {
    backgroundColor: '#CBD5E1',
    opacity: 0.6,
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
