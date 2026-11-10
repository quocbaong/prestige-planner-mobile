/**
 * Attendee Discovery Home Feed Screen (Tab 1: Khám phá)
 * 
 * Features:
 * - Top Bar with location selector & notification bell
 * - Instant debounced search bar leading to advanced search
 * - Horizontal carousel of hot/featured events (GET /api/v1/events/featured)
 * - Category filter pills (MUSIC, TECH, SPORTS, FOOD, BUSINESS)
 * - Quick Ticket Widget (reminds attendee of upcoming event within 3 days)
 * - Paginated events feed with pull-to-refresh
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  FlatList,
  ScrollView,
  RefreshControl,
  Image,
  ActivityIndicator,
  Dimensions,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  MapPin,
  Bell,
  Search,
  Filter,
  Calendar,
  Ticket,
  ChevronRight,
  Sparkles,
  Music,
  Cpu,
  Trophy,
  Utensils,
  Briefcase,
  Layers,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { eventService } from '../../src/services/eventService';
import { EventSummaryDTO } from '../../src/types/events';
import { useAuth } from '../../src/features/auth/useAuth';
import { getAccountCache } from '../../src/services/storage/sessionStorage';
import { TicketStub } from '../../src/types/domain';
import {
  formatPrice,
  findUpcomingTicketStub,
  formatDateWithTimezone,
  shouldAcceptPaginationResponse,
  mergePaginationItems,
} from '../../src/utils/eventHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_CARD_WIDTH = Math.min(SCREEN_WIDTH - 48, 320);

const CATEGORIES = [
  { key: 'ALL', label: 'Tất cả', icon: Layers },
  { key: 'MUSIC', label: 'Âm nhạc', icon: Music },
  { key: 'TECH', label: 'Công nghệ', icon: Cpu },
  { key: 'SPORTS', label: 'Thể thao', icon: Trophy },
  { key: 'FOOD', label: 'Ẩm thực', icon: Utensils },
  { key: 'BUSINESS', label: 'Kinh doanh', icon: Briefcase },
];

export default function DiscoveryHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [featuredEvents, setFeaturedEvents] = useState<EventSummaryDTO[]>([]);
  const [events, setEvents] = useState<EventSummaryDTO[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [page, setPage] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [featuredError, setFeaturedError] = useState<string | null>(null);
  const [upcomingTicket, setUpcomingTicket] = useState<TicketStub | null>(null);

  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const paginationControllerRef = useRef<AbortController | null>(null);

  // Debounce search query by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load upcoming ticket stub for Quick Ticket Widget (strictly within next 3 days)
  const loadQuickTicket = useCallback(async () => {
    if (!user?.id) {
      setUpcomingTicket(null);
      return;
    }
    try {
      const cached = await getAccountCache(user.id);
      const upcoming = findUpcomingTicketStub(cached?.ticketStubs);
      setUpcomingTicket(upcoming);
    } catch {
      setUpcomingTicket(null);
    }
  }, [user?.id]);

  // Load feed data with race-condition guard, banner preservation & error segregation
  const loadData = useCallback(async (cat: string, search: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    if (paginationControllerRef.current) {
      paginationControllerRef.current.abort();
      paginationControllerRef.current = null;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const currentReqId = ++requestIdRef.current;

    setLoading(true);
    setLoadingMore(false);
    setPage(0);
    setError(null);
    setFeaturedError(null);

    try {
      let newFeatured: EventSummaryDTO[] | null = null;

      const [pageRes] = await Promise.all([
        eventService.getEvents({
          category: cat !== 'ALL' ? cat : undefined,
          search: search.trim() || undefined,
          page: 0,
          size: 20,
          signal: controller.signal,
        }),
        // Fetch featured events but preserve previous banner if failed
        eventService
          .getFeaturedEvents(controller.signal)
          .then((res) => {
            newFeatured = res;
            setFeaturedError(null);
          })
          .catch((fErr: unknown) => {
            if (fErr instanceof Error && fErr.name === 'AbortError') return;
            setFeaturedError('Không thể tải sự kiện nổi bật.');
          }),
      ]);

      if (currentReqId !== requestIdRef.current) return;

      if (newFeatured !== null) {
        setFeaturedEvents(newFeatured);
      }
      setEvents(pageRes.content || []);
      setPage(0);
      setTotalPages(pageRes.totalPages || 1);
      setError(null);
    } catch (err: unknown) {
      if (currentReqId !== requestIdRef.current) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Không thể kết nối đến máy chủ sự kiện.';
      setError(msg);
      // Keep existing data on error instead of clearing it!
    } finally {
      if (currentReqId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Handle pagination load more with sequence & filter guard
  const handleLoadMore = async () => {
    if (loading || loadingMore || page >= totalPages - 1) return;

    if (paginationControllerRef.current) {
      paginationControllerRef.current.abort();
    }
    const pagController = new AbortController();
    paginationControllerRef.current = pagController;

    const currentReqId = requestIdRef.current;
    const categoryAtStart = selectedCategory;
    const searchAtStart = debouncedSearch;

    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const pageRes = await eventService.getEvents({
        category: categoryAtStart !== 'ALL' ? categoryAtStart : undefined,
        search: searchAtStart.trim() || undefined,
        page: nextPage,
        size: 20,
        signal: pagController.signal,
      });

      // Guard: Discard pagination response if filter or search changed in the meantime!
      if (
        !shouldAcceptPaginationResponse(
          requestIdRef.current,
          currentReqId,
          selectedCategory,
          categoryAtStart,
          debouncedSearch,
          searchAtStart
        )
      ) {
        return;
      }

      setEvents((prev) => mergePaginationItems(prev, pageRes.content || []));
      setPage(nextPage);
      setTotalPages(pageRes.totalPages || 1);
    } catch {
      // Preserve current items on pagination failure
    } finally {
      if (currentReqId === requestIdRef.current) {
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    loadData(selectedCategory, debouncedSearch);
  }, [loadData, selectedCategory, debouncedSearch]);

  useEffect(() => {
    loadQuickTicket();
  }, [loadQuickTicket]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadData(selectedCategory, debouncedSearch), loadQuickTicket()]);
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
  };

  const formatDate = (isoString?: string) => {
    return formatDateWithTimezone(isoString);
  };

  const handleNotificationPress = () => {
    Alert.alert(
      'Thông báo',
      'Hệ thống thông báo đẩy (Push Notification) sẽ khả dụng tại Chặng 6 theo kế hoạch.'
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <View style={styles.container}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.locationContainer}>
            <MapPin size={18} color="#818CF8" />
            <Text style={styles.locationText}>Hồ Chí Minh, VN</Text>
          </View>
          <TouchableOpacity
            style={styles.bellButton}
            onPress={handleNotificationPress}
            activeOpacity={0.7}
          >
            <Bell size={20} color="#F8FAFC" />
          </TouchableOpacity>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#6366F1" />}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Greeting */}
          <View style={styles.greetingSection}>
            <Text style={styles.greetingTitle}>Khám phá sự kiện</Text>
            <Text style={styles.greetingSubtitle}>Hàng trăm sự kiện âm nhạc, công nghệ và lễ hội đặc sắc</Text>
          </View>

          {/* Search Bar & Advanced Filter Button */}
          <View style={styles.searchRow}>
            <View style={styles.searchInputContainer}>
              <Search size={18} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Tìm tên sự kiện, ca sĩ, địa điểm..."
                placeholderTextColor="#64748B"
                value={searchQuery}
                onChangeText={handleSearchChange}
                returnKeyType="search"
              />
            </View>
            <TouchableOpacity
              style={styles.filterButton}
              onPress={() => router.push('/search')}
              activeOpacity={0.8}
            >
              <Filter size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Quick Ticket Widget (If upcoming ticket exists) */}
          {upcomingTicket && (
            <TouchableOpacity
              style={styles.quickTicketWidget}
              onPress={() => router.push('/(tabs)/tickets')}
              activeOpacity={0.85}
            >
              <View style={styles.quickTicketIconContainer}>
                <Ticket size={24} color="#6366F1" />
              </View>
              <View style={styles.quickTicketInfo}>
                <Text style={styles.quickTicketBadge}>Vé sắp diễn ra</Text>
                <Text style={styles.quickTicketTitle} numberOfLines={1}>
                  {upcomingTicket.eventTitle}
                </Text>
                <Text style={styles.quickTicketMeta}>
                  {upcomingTicket.ticketTypeName} • {upcomingTicket.eventVenue}
                </Text>
              </View>
              <ChevronRight size={20} color="#94A3B8" />
            </TouchableOpacity>
          )}

          {/* Featured Events Horizontal Carousel */}
          {featuredEvents.length > 0 ? (
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <Sparkles size={18} color="#F59E0B" />
                  <Text style={styles.sectionTitle}>Sự kiện Nổi bật</Text>
                </View>
                {featuredError && (
                  <TouchableOpacity
                    style={styles.featuredWarningPill}
                    onPress={() => loadData(selectedCategory, debouncedSearch)}
                    activeOpacity={0.8}
                  >
                    <AlertCircle size={12} color="#F59E0B" />
                    <Text style={styles.featuredWarningText}>Chưa cập nhật mới • Thử lại</Text>
                  </TouchableOpacity>
                )}
              </View>

              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={featuredEvents}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.featuredList}
                snapToInterval={BANNER_CARD_WIDTH + 16}
                decelerationRate="fast"
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.featuredCard, { width: BANNER_CARD_WIDTH }]}
                    onPress={() => router.push({ pathname: '/events/[id]', params: { id: item.id } })}
                    activeOpacity={0.85}
                  >
                    {item.bannerUrl ? (
                      <Image source={{ uri: item.bannerUrl }} style={styles.featuredImage} resizeMode="cover" />
                    ) : (
                      <View style={styles.featuredImagePlaceholder}>
                        <Sparkles size={36} color="#818CF8" />
                      </View>
                    )}
                    <View style={styles.featuredOverlay}>
                      <View style={styles.featuredCategoryBadge}>
                        <Text style={styles.featuredCategoryText}>{item.category || 'SỰ KIỆN'}</Text>
                      </View>
                      <Text style={styles.featuredCardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <View style={styles.featuredMetaRow}>
                        <Calendar size={14} color="#CBD5E1" />
                        <Text style={styles.featuredMetaText}>{formatDate(item.startDate)}</Text>
                        <MapPin size={14} color="#CBD5E1" style={{ marginLeft: 8 }} />
                        <Text style={styles.featuredMetaText} numberOfLines={1}>
                          {item.city || item.venue}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                )}
              />
            </View>
          ) : featuredError ? (
            <View style={styles.sectionContainer}>
              <View style={styles.featuredErrorCard}>
                <AlertCircle size={18} color="#F59E0B" />
                <Text style={styles.featuredErrorText}>{featuredError}</Text>
                <TouchableOpacity
                  style={styles.featuredRetryBtn}
                  onPress={() => loadData(selectedCategory, debouncedSearch)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.featuredRetryBtnText}>Tải lại</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* Categories Filter Strip */}
          <View style={styles.sectionContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
              {CATEGORIES.map((cat) => {
                const IconComponent = cat.icon;
                const isSelected = selectedCategory === cat.key;
                return (
                  <TouchableOpacity
                    key={cat.key}
                    style={[styles.categoryPill, isSelected && styles.categoryPillActive]}
                    onPress={() => setSelectedCategory(cat.key)}
                    activeOpacity={0.8}
                  >
                    <IconComponent size={16} color={isSelected ? '#FFFFFF' : '#94A3B8'} />
                    <Text style={[styles.categoryText, isSelected && styles.categoryTextActive]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Main Events Feed */}
          <View style={styles.sectionContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Tất cả sự kiện</Text>
              <Text style={styles.feedCount}>{events.length} sự kiện</Text>
            </View>

            {/* Error banner when refreshing existing data failed */}
            {error && events.length > 0 && (
              <View style={styles.errorBanner}>
                <AlertCircle size={16} color="#F59E0B" />
                <Text style={styles.errorBannerText}>{error}</Text>
                <TouchableOpacity onPress={() => loadData(selectedCategory, debouncedSearch)}>
                  <RefreshCw size={14} color="#818CF8" />
                </TouchableOpacity>
              </View>
            )}

            {loading && events.length === 0 ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#6366F1" />
              </View>
            ) : error && events.length === 0 ? (
              <View style={styles.errorContainer}>
                <AlertCircle size={40} color="#EF4444" />
                <Text style={styles.errorTitle}>Lỗi tải dữ liệu</Text>
                <Text style={styles.errorDescription}>{error}</Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => loadData(selectedCategory, debouncedSearch)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.retryButtonText}>Thử lại</Text>
                </TouchableOpacity>
              </View>
            ) : events.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Text style={styles.emptyFeedText}>Không tìm thấy sự kiện phù hợp.</Text>
              </View>
            ) : (
              <View>
                <View style={styles.eventsGrid}>
                  {events.map((event) => (
                    <TouchableOpacity
                      key={event.id}
                      style={styles.eventCard}
                      onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
                      activeOpacity={0.85}
                    >
                      {event.bannerUrl || event.thumbnailUrl ? (
                        <Image
                          source={{ uri: event.thumbnailUrl || event.bannerUrl }}
                          style={styles.eventThumbnail}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.eventThumbnailPlaceholder}>
                          <Calendar size={28} color="#64748B" />
                        </View>
                      )}

                      <View style={styles.eventCardBody}>
                        <View style={styles.eventCardHeader}>
                          <Text style={styles.eventCategoryTag}>{event.category || 'EVENT'}</Text>
                          <Text style={styles.eventPriceTag}>{formatPrice(event.minPrice)}</Text>
                        </View>

                        <Text style={styles.eventTitle} numberOfLines={2}>
                          {event.title}
                        </Text>

                        <View style={styles.eventMeta}>
                          <View style={styles.metaItem}>
                            <Calendar size={13} color="#94A3B8" />
                            <Text style={styles.metaItemText}>{formatDate(event.startDate)}</Text>
                          </View>
                          <View style={styles.metaItem}>
                            <MapPin size={13} color="#94A3B8" />
                            <Text style={styles.metaItemText} numberOfLines={1}>
                              {event.venue || event.city}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Pagination Controls */}
                {page < totalPages - 1 ? (
                  <TouchableOpacity
                    style={styles.loadMoreButton}
                    onPress={handleLoadMore}
                    disabled={loadingMore}
                    activeOpacity={0.8}
                  >
                    {loadingMore ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.loadMoreButtonText}>Xem thêm sự kiện</Text>
                    )}
                  </TouchableOpacity>
                ) : events.length >= 10 ? (
                  <Text style={styles.endOfListText}>Đã hiển thị toàn bộ sự kiện</Text>
                ) : null}
              </View>
            )}
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  locationText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  bellButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  scrollContent: {
    paddingBottom: 32,
    gap: 20,
  },
  greetingSection: {
    paddingHorizontal: 20,
    gap: 4,
  },
  greetingTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  greetingSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
  },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 12,
  },
  searchInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
    height: 48,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
  },
  filterButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTicketWidget: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1B4B',
    marginHorizontal: 20,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#4338CA',
    gap: 12,
  },
  quickTicketIconContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#312E81',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTicketInfo: {
    flex: 1,
    gap: 2,
  },
  quickTicketBadge: {
    fontSize: 11,
    color: '#A5B4FC',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  quickTicketTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  quickTicketMeta: {
    fontSize: 12,
    color: '#CBD5E1',
  },
  sectionContainer: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  feedCount: {
    fontSize: 13,
    color: '#94A3B8',
  },
  featuredList: {
    paddingHorizontal: 20,
    gap: 16,
  },
  featuredCard: {
    height: 180,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
  },
  featuredImage: {
    width: '100%',
    height: '100%',
  },
  featuredImagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    gap: 4,
  },
  featuredCategoryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#4F46E5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  featuredCategoryText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  featuredCardTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  featuredMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  featuredMetaText: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  categoryScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    gap: 6,
  },
  categoryPillActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#6366F1',
  },
  categoryText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  categoryTextActive: {
    color: '#FFFFFF',
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyFeed: {
    padding: 40,
    alignItems: 'center',
  },
  emptyFeedText: {
    color: '#64748B',
    fontSize: 14,
  },
  eventsGrid: {
    paddingHorizontal: 20,
    gap: 16,
  },
  eventCard: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#334155',
  },
  eventThumbnail: {
    width: 100,
    height: 110,
  },
  eventThumbnailPlaceholder: {
    width: 100,
    height: 110,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventCardBody: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  eventCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventCategoryTag: {
    fontSize: 11,
    color: '#818CF8',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  eventPriceTag: {
    fontSize: 13,
    fontWeight: '700',
    color: '#10B981',
  },
  eventTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F8FAFC',
    marginVertical: 4,
  },
  eventMeta: {
    gap: 2,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaItemText: {
    fontSize: 12,
    color: '#94A3B8',
  },
  errorBanner: {
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: '#78350F',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    color: '#FEF3C7',
    fontSize: 12,
  },
  errorContainer: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  errorDescription: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  loadMoreButton: {
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreButtonText: {
    color: '#818CF8',
    fontSize: 14,
    fontWeight: '600',
  },
  endOfListText: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 12,
    marginTop: 16,
  },
  featuredErrorCard: {
    marginHorizontal: 20,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  featuredErrorText: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 13,
  },
  featuredRetryBtn: {
    backgroundColor: '#334155',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  featuredRetryBtnText: {
    color: '#818CF8',
    fontSize: 12,
    fontWeight: '600',
  },
  featuredWarningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#78350F',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    gap: 4,
  },
  featuredWarningText: {
    color: '#FEF3C7',
    fontSize: 11,
    fontWeight: '600',
  },
});
