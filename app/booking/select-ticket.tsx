/**
 * Ticket Selection Screen (Booking Modal Anchor for Milestone 2 / Milestone 3)
 * Provides ticket tier selection, quota enforcement, and order preparation.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Ticket, ShieldCheck, Plus, Minus, AlertCircle } from 'lucide-react-native';
import { eventService } from '../../src/services/eventService';
import { EventDetailDTO, TicketTypeProjection } from '../../src/types/events';
import {
  isTicketTierAvailable,
  getTicketTierStatus,
  formatPrice,
} from '../../src/utils/eventHelpers';

export default function SelectTicketScreen() {
  const router = useRouter();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();

  const [event, setEvent] = useState<EventDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});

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

  const handleProceedToPayment = () => {
    if (totalTickets === 0) {
      Alert.alert('Chưa chọn vé', 'Vui lòng chọn ít nhất 1 vé để tiếp tục đặt vé.');
      return;
    }

    Alert.alert(
      'Xác nhận đặt vé',
      `Bạn đã chọn ${totalTickets} vé với tổng tiền ${formatPrice(totalPrice)}. Luồng thanh toán VietQR PayOS thật sẽ kết nối ở Chặng 3.`,
      [{ text: 'Đồng ý' }]
    );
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
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
          <ArrowLeft size={22} color="#F8FAFC" />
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
            {event.venue} • {event.city}
          </Text>
        </View>

        {/* Ticket Tiers List */}
        <Text style={styles.sectionHeading}>Hạng vé khả dụng</Text>

        {(!event.ticketTypes || event.ticketTypes.length === 0) ? (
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
                        style={[styles.qtyBtn, qty === 0 && styles.qtyBtnDisabled]}
                        onPress={() => handleQuantityChange(tier, -1)}
                        disabled={qty === 0}
                      >
                        <Minus size={16} color={qty === 0 ? '#64748B' : '#FFFFFF'} />
                      </TouchableOpacity>
                      <Text style={styles.qtyValue}>{qty}</Text>
                      <TouchableOpacity
                        style={styles.qtyBtn}
                        onPress={() => handleQuantityChange(tier, 1)}
                      >
                        <Plus size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            );
          })
        )}

        {/* Milestone Note */}
        <View style={styles.milestoneNotice}>
          <ShieldCheck size={18} color="#818CF8" />
          <Text style={styles.milestoneNoticeText}>
            Chặng 2: Neo chọn vé & ràng buộc số lượng. Chặng 3: Tạo đơn có Idempotency-Key và thanh toán VietQR PayOS.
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
          style={[styles.checkoutBtn, totalTickets === 0 && styles.checkoutBtnDisabled]}
          onPress={handleProceedToPayment}
          disabled={totalTickets === 0}
          activeOpacity={0.85}
        >
          <Text style={styles.checkoutBtnText}>Tiếp tục</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  centerScreen: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 14,
  },
  errorText: {
    color: '#EF4444',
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
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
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
    color: '#F8FAFC',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
    gap: 16,
  },
  eventCard: {
    backgroundColor: '#1E293B',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  eventCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 4,
  },
  eventCardMeta: {
    fontSize: 13,
    color: '#94A3B8',
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  emptyContainer: {
    padding: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: '#94A3B8',
  },
  tierCard: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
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
    color: '#F8FAFC',
  },
  tierPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#818CF8',
  },
  tierMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tierQuota: {
    fontSize: 12,
    color: '#94A3B8',
  },
  tierStatus: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusAvail: {
    color: '#10B981',
  },
  statusSoldOut: {
    color: '#EF4444',
  },
  quantityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  qtyLabel: {
    fontSize: 14,
    color: '#F8FAFC',
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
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
    color: '#F8FAFC',
    minWidth: 28,
    textAlign: 'center',
  },
  milestoneNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1B4B',
    padding: 12,
    borderRadius: 8,
    gap: 10,
    marginTop: 8,
  },
  milestoneNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#C7D2FE',
    lineHeight: 18,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  summaryInfo: {
    gap: 2,
  },
  summaryLabel: {
    fontSize: 12,
    color: '#94A3B8',
  },
  summaryPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  checkoutBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  checkoutBtnDisabled: {
    backgroundColor: '#334155',
    opacity: 0.6,
  },
  checkoutBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});

