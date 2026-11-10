/**
 * Event Detail Screen (Milestone 2 Flagship)
 * 
 * Features:
 * - Large Event Banner with Back & Bookmark buttons
 * - Event Meta: title, category, dates, venue, city
 * - One-tap Map Navigation button: opens device's native Google Maps / Apple Maps
 * - Interactive Tabs:
 *   1. Giới thiệu (Description & About)
 *   2. Lịch trình (Timeline / Schedules & Speakers)
 *   3. Hạng vé (Ticket Tiers: strictly read from event.ticketTypes, no Organizer calls)
 * - Sticky Bottom Bar with starting price and "Mua vé ngay" action button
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
  Image,
  ActivityIndicator,
  Dimensions,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Heart,
  Share2,
  Calendar,
  Clock,
  MapPin,
  ExternalLink,
  Ticket,
  User,
  ShieldCheck,
  Sparkles,
  MessageSquare,
} from 'lucide-react-native';
import { eventService } from '../../src/services/eventService';
import { favoritesStorage } from '../../src/services/storage/favoritesStorage';
import { EventDetailDTO, EventScheduleItem } from '../../src/types/events';
import {
  getTicketTierStatus,
  checkEventBookingFeasibility,
  formatPrice,
  getLowestPrice,
  formatTimeWithTimezone,
  formatDateRangeWithTimezone,
} from '../../src/utils/eventHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type ActiveTab = 'DESCRIPTION' | 'SCHEDULE' | 'TICKETS';

export default function EventDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [event, setEvent] = useState<EventDetailDTO | null>(null);
  const [schedules, setSchedules] = useState<EventScheduleItem[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('TICKETS');
  const [loading, setLoading] = useState<boolean>(true);
  const [isFavorited, setIsFavorited] = useState<boolean>(false);

  const loadEventDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detailData, schedulesData] = await Promise.all([
        eventService.getEventDetail(id),
        eventService.getEventSchedules(id).catch(() => []),
      ]);

      setEvent(detailData);
      setSchedules(schedulesData.length > 0 ? schedulesData : detailData.schedules || []);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Không thể tải thông tin sự kiện.';
      Alert.alert('Lỗi tải dữ liệu', msg, [
        { text: 'Quay lại', onPress: () => router.back() },
      ]);
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    loadEventDetail();
    if (id) {
      favoritesStorage.isFavorite(id).then(setIsFavorited);
    }
  }, [id, loadEventDetail]);

  const handleToggleFavorite = async () => {
    if (!event) return;
    const newState = await favoritesStorage.toggleFavorite(event);
    setIsFavorited(newState);
  };

  const handleOpenMap = () => {
    if (!event) return;
    const targetAddress = event.address ? `${event.venue}, ${event.address}, ${event.city}` : `${event.venue}, ${event.city}`;
    eventService.openMapNavigation(targetAddress, event.latitude, event.longitude);
  };

  const { canBuy: canBuyTickets, label: buyButtonLabel } = event
    ? checkEventBookingFeasibility(event)
    : { canBuy: false, label: 'Đang tải...' };

  const handleBuyTicket = () => {
    if (!canBuyTickets || !event) {
      Alert.alert('Thông báo', buyButtonLabel);
      return;
    }
    router.push({
      pathname: '/booking/select-ticket',
      params: { eventId: event.id },
    });
  };

  const formatDateRange = (start?: string, end?: string, timeZone?: string) => {
    return formatDateRangeWithTimezone(start, end, timeZone);
  };

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#6366F1" />
        <Text style={styles.loadingText}>Đang tải chi tiết sự kiện...</Text>
      </View>
    );
  }

  if (!event) {
    return (
      <View style={styles.loadingScreen}>
        <Text style={styles.errorText}>Không tìm thấy thông tin sự kiện.</Text>
        <TouchableOpacity style={styles.backHomeBtn} onPress={() => router.back()}>
          <Text style={styles.backHomeBtnText}>Quay lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Floating Top Action Bar */}
      <View style={styles.floatingTopBar}>
        <TouchableOpacity style={styles.iconButton} onPress={() => router.back()} activeOpacity={0.8}>
          <ArrowLeft size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.rightActions}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={handleToggleFavorite}
            activeOpacity={0.8}
            accessibilityLabel={isFavorited ? 'Bỏ lưu sự kiện' : 'Lưu sự kiện'}
          >
            <Heart size={20} color={isFavorited ? '#EF4444' : '#FFFFFF'} fill={isFavorited ? '#EF4444' : 'transparent'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => router.push({ pathname: '/chat/[eventId]', params: { eventId: id } })}
            activeOpacity={0.8}
            accessibilityLabel="Nhắn tin với Ban tổ chức"
          >
            <MessageSquare size={20} color="#818CF8" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} activeOpacity={0.8}>
            <Share2 size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Large Banner Image */}
        <View style={styles.bannerContainer}>
          {event.bannerUrl || event.thumbnailUrl ? (
            <Image
              source={{ uri: event.bannerUrl || event.thumbnailUrl }}
              style={styles.bannerImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.bannerPlaceholder}>
              <Sparkles size={48} color="#6366F1" />
            </View>
          )}
        </View>

        {/* Main Content Container */}
        <View style={styles.bodyContainer}>
          {/* Category Tag & Sales Status */}
          <View style={styles.badgeRow}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>{event.category || 'SỰ KIỆN'}</Text>
            </View>
            <View style={[styles.statusBadge, event.isSalesActive ? styles.statusActive : styles.statusClosed]}>
              <Text style={styles.statusBadgeText}>
                {event.isSalesActive ? 'Đang mở bán vé' : 'Đã dừng bán vé'}
              </Text>
            </View>
          </View>

          {/* Event Title */}
          <Text style={styles.eventTitle}>{event.title}</Text>

          {/* Key Meta Details */}
          <View style={styles.metaCard}>
            {/* Date & Time */}
            <View style={styles.metaRow}>
              <View style={styles.metaIconBox}>
                <Calendar size={18} color="#818CF8" />
              </View>
              <View style={styles.metaTextBox}>
                <Text style={styles.metaPrimary}>
                  {formatDateRange(event.startDate, event.endDate, event.timezone)}
                </Text>
                <Text style={styles.metaSecondary}>Thời gian diễn ra</Text>
              </View>
            </View>

            <View style={styles.metaDivider} />

            {/* Venue & Open Map Button */}
            <View style={styles.metaRow}>
              <View style={styles.metaIconBox}>
                <MapPin size={18} color="#818CF8" />
              </View>
              <View style={styles.metaTextBox}>
                <Text style={styles.metaPrimary}>{event.venue}</Text>
                <Text style={styles.metaSecondary} numberOfLines={1}>
                  {event.address ? `${event.address}, ${event.city}` : event.city}
                </Text>
              </View>
              <TouchableOpacity style={styles.mapButton} onPress={handleOpenMap} activeOpacity={0.8}>
                <ExternalLink size={14} color="#6366F1" />
                <Text style={styles.mapButtonText}>Bản đồ</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Interactive Navigation Tabs */}
          <View style={styles.tabBar}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'TICKETS' && styles.tabButtonActive]}
              onPress={() => setActiveTab('TICKETS')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabButtonText, activeTab === 'TICKETS' && styles.tabButtonTextActive]}>
                Hạng vé ({event.ticketTypes?.length || 0})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'DESCRIPTION' && styles.tabButtonActive]}
              onPress={() => setActiveTab('DESCRIPTION')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabButtonText, activeTab === 'DESCRIPTION' && styles.tabButtonTextActive]}>
                Giới thiệu
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'SCHEDULE' && styles.tabButtonActive]}
              onPress={() => setActiveTab('SCHEDULE')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabButtonText, activeTab === 'SCHEDULE' && styles.tabButtonTextActive]}>
                Lịch trình
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab Content 1: Ticket Tiers (Read directly from event.ticketTypes) */}
          {activeTab === 'TICKETS' && (
            <View style={styles.tabContentContainer}>
              {!event.ticketTypes || event.ticketTypes.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Ticket size={32} color="#64748B" />
                  <Text style={styles.emptyTabText}>Chưa có hạng vé nào được cấu hình cho sự kiện này.</Text>
                </View>
              ) : (
                event.ticketTypes.map((tier) => {
                  const { isAvailable, label: tierStatusLabel } = getTicketTierStatus(
                    tier,
                    undefined,
                    event.timezone
                  );
                  return (
                    <View key={tier.id} style={styles.ticketTierCard}>
                      <View style={styles.tierHeader}>
                        <View style={styles.tierNameRow}>
                          <Ticket size={18} color="#818CF8" />
                          <Text style={styles.tierName}>{tier.name}</Text>
                        </View>
                        <Text style={styles.tierPrice}>{formatPrice(tier.price)}</Text>
                      </View>

                      <View style={styles.tierFooter}>
                        <View style={styles.quotaBadge}>
                          <Text style={styles.quotaText}>
                            Tối đa {tier.maxPerOrder || 4} vé/đơn
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.availabilityText,
                            isAvailable ? styles.textAvailable : styles.textSoldOut,
                          ]}
                        >
                          {tierStatusLabel}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* Tab Content 2: Description */}
          {activeTab === 'DESCRIPTION' && (
            <View style={styles.tabContentContainer}>
              <View style={styles.descriptionCard}>
                <Text style={styles.descriptionText}>
                  {event.description || 'Chưa có thông tin mô tả chi tiết cho sự kiện này.'}
                </Text>

                {event.organizerName && (
                  <View style={styles.organizerRow}>
                    <ShieldCheck size={16} color="#818CF8" />
                    <Text style={styles.organizerText}>
                      Tổ chức bởi: <Text style={styles.organizerName}>{event.organizerName}</Text>
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Tab Content 3: Schedule / Timeline */}
          {activeTab === 'SCHEDULE' && (
            <View style={styles.tabContentContainer}>
              {schedules.length === 0 ? (
                <View style={styles.emptyTab}>
                  <Clock size={32} color="#64748B" />
                  <Text style={styles.emptyTabText}>Lịch trình chi tiết sự kiện đang được cập nhật.</Text>
                </View>
              ) : (
                schedules.map((item, index) => (
                  <View key={item.id || index} style={styles.scheduleItem}>
                    <View style={styles.scheduleTimeBox}>
                      <Text style={styles.scheduleTimeText}>
                        {formatTimeWithTimezone(item.startTime, event.timezone)}
                      </Text>
                      {item.endTime && (
                        <Text style={styles.scheduleEndTimeText}>
                          - {formatTimeWithTimezone(item.endTime, event.timezone)}
                        </Text>
                      )}
                    </View>
                    <View style={styles.scheduleDot} />
                    <View style={styles.scheduleContent}>
                      <Text style={styles.scheduleTitle}>{item.title}</Text>
                      {item.speaker && (
                        <View style={styles.speakerRow}>
                          <User size={13} color="#94A3B8" />
                          <Text style={styles.speakerText}>{item.speaker}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                ))
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom Purchase Bar */}
      <View style={styles.stickyBottomBar}>
        <View style={styles.bottomPriceContainer}>
          <Text style={styles.bottomPriceLabel}>Giá vé</Text>
          <Text style={styles.bottomPriceValue}>{getLowestPrice(event.ticketTypes)}</Text>
        </View>

        <TouchableOpacity
          style={[styles.buyButton, !canBuyTickets && styles.buyButtonDisabled]}
          onPress={handleBuyTicket}
          disabled={!canBuyTickets}
          activeOpacity={0.85}
        >
          <Text style={styles.buyButtonText}>{buyButtonLabel}</Text>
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
  loadingScreen: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 14,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '600',
  },
  backHomeBtn: {
    marginTop: 12,
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  backHomeBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  floatingTopBar: {
    position: 'absolute',
    top: 10,
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightActions: {
    flexDirection: 'row',
    gap: 10,
  },
  scrollContent: {
    paddingBottom: 90,
  },
  bannerContainer: {
    width: SCREEN_WIDTH,
    height: 240,
    backgroundColor: '#1E293B',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  bannerPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  bodyContainer: {
    padding: 20,
    gap: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  categoryBadge: {
    backgroundColor: '#312E81',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  categoryBadgeText: {
    color: '#C7D2FE',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  statusActive: {
    backgroundColor: '#064E3B',
  },
  statusClosed: {
    backgroundColor: '#7F1D1D',
  },
  statusBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  eventTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 30,
  },
  metaCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  metaIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaTextBox: {
    flex: 1,
    gap: 2,
  },
  metaPrimary: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  metaSecondary: {
    fontSize: 12,
    color: '#94A3B8',
  },
  metaDivider: {
    height: 1,
    backgroundColor: '#334155',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#312E81',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    gap: 4,
  },
  mapButtonText: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 4,
    marginTop: 8,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabButtonActive: {
    backgroundColor: '#4F46E5',
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
  },
  tabButtonTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  tabContentContainer: {
    gap: 12,
    marginTop: 4,
  },
  emptyTab: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E293B',
    borderRadius: 12,
  },
  emptyTabText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
  },
  ticketTierCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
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
    fontWeight: '800',
    color: '#10B981',
  },
  tierFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quotaBadge: {
    backgroundColor: '#0F172A',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  quotaText: {
    color: '#94A3B8',
    fontSize: 11,
  },
  availabilityText: {
    fontSize: 12,
    fontWeight: '600',
  },
  textAvailable: {
    color: '#34D399',
  },
  textSoldOut: {
    color: '#EF4444',
  },
  descriptionCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 14,
  },
  descriptionText: {
    fontSize: 14,
    color: '#CBD5E1',
    lineHeight: 22,
  },
  organizerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 12,
  },
  organizerText: {
    fontSize: 13,
    color: '#94A3B8',
  },
  organizerName: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  scheduleItem: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    gap: 12,
  },
  scheduleTimeBox: {
    width: 60,
    alignItems: 'center',
  },
  scheduleTimeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#818CF8',
  },
  scheduleEndTimeText: {
    fontSize: 11,
    color: '#64748B',
  },
  scheduleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6366F1',
  },
  scheduleContent: {
    flex: 1,
    gap: 3,
  },
  scheduleTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  speakerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  speakerText: {
    fontSize: 12,
    color: '#94A3B8',
  },
  stickyBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomPriceContainer: {
    gap: 2,
  },
  bottomPriceLabel: {
    fontSize: 11,
    color: '#94A3B8',
    textTransform: 'uppercase',
  },
  bottomPriceValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#10B981',
  },
  buyButton: {
    backgroundColor: '#4F46E5',
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 12,
  },
  buyButtonDisabled: {
    backgroundColor: '#475569',
  },
  buyButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});

