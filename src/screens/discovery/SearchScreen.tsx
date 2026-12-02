/**
 * Advanced Event Search Screen
 * Filters events by keyword, city, category, and date range.
 * Includes race-condition guard, pagination, and error segregation.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Search,
  X,
  MapPin,
  Calendar,
  Layers,
  AlertCircle,
  RefreshCw,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react-native';
import { eventService } from '../../services/eventService';
import { EventSummaryDTO } from '../../types/events';
import {
  formatPrice,
  formatDateWithTimezone,
  shouldAcceptPaginationResponse,
  mergePaginationItems,
  resolveEventImageUrl,
  formatEventLocation,
} from '../../utils/eventHelpers';

const CITIES = ['ALL', 'Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng'];
const CATEGORIES = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'MUSIC', label: 'Âm nhạc' },
  { key: 'TECH', label: 'Công nghệ' },
  { key: 'SPORTS', label: 'Thể thao' },
  { key: 'FOOD', label: 'Ẩm thực' },
  { key: 'BUSINESS', label: 'Kinh doanh' },
];

const DATE_FILTERS = [
  { key: 'ALL', label: 'Tất cả ngày' },
  { key: 'TODAY', label: 'Hôm nay' },
  { key: 'WEEK', label: '7 ngày tới' },
  { key: 'MONTH', label: '30 ngày tới' },
];

export default function SearchScreen() {
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedDateFilter, setSelectedDateFilter] = useState('ALL');
  const [showFilters, setShowFilters] = useState(true);

  const [results, setResults] = useState<EventSummaryDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const paginationControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Compute date range from selected filter
  const getDateRange = useCallback(() => {
    const now = new Date();
    let startDateFrom: string | undefined;
    let startDateTo: string | undefined;

    if (selectedDateFilter === 'TODAY') {
      startDateFrom = now.toISOString();
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      startDateTo = endOfToday.toISOString();
    } else if (selectedDateFilter === 'WEEK') {
      startDateFrom = now.toISOString();
      const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      startDateTo = in7Days.toISOString();
    } else if (selectedDateFilter === 'MONTH') {
      startDateFrom = now.toISOString();
      const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      startDateTo = in30Days.toISOString();
    }

    return { startDateFrom, startDateTo };
  }, [selectedDateFilter]);

  // Perform search with abort & race condition handling
  const performSearch = useCallback(
    async (text: string, city: string, category: string) => {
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

      const { startDateFrom, startDateTo } = getDateRange();

      try {
        const pageRes = await eventService.getEvents({
          search: text.trim() || undefined,
          city: city !== 'ALL' ? city : undefined,
          category: category !== 'ALL' ? category : undefined,
          startDateFrom,
          startDateTo,
          page: 0,
          size: 20,
          signal: controller.signal,
        });

        if (currentReqId !== requestIdRef.current) return;

        setResults(pageRes.content || []);
        setPage(0);
        setTotalPages(pageRes.totalPages || 1);
        setError(null);
      } catch (err: unknown) {
        if (currentReqId !== requestIdRef.current) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Không thể tải kết quả tìm kiếm.';
        setError(msg);
      } finally {
        if (currentReqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [getDateRange]
  );

  useEffect(() => {
    performSearch(debouncedQuery, selectedCity, selectedCategory);
  }, [performSearch, debouncedQuery, selectedCity, selectedCategory, selectedDateFilter]);

  // Pagination handler for search results with sequence & filter guard
  const handleLoadMore = async () => {
    if (loading || loadingMore || page >= totalPages - 1) return;

    if (paginationControllerRef.current) {
      paginationControllerRef.current.abort();
    }
    const pagController = new AbortController();
    paginationControllerRef.current = pagController;

    const currentReqId = requestIdRef.current;
    const queryAtStart = debouncedQuery;
    const cityAtStart = selectedCity;
    const categoryAtStart = selectedCategory;
    const dateFilterAtStart = selectedDateFilter;

    setLoadingMore(true);
    const { startDateFrom, startDateTo } = getDateRange();

    try {
      const nextPage = page + 1;
      const pageRes = await eventService.getEvents({
        search: queryAtStart.trim() || undefined,
        city: cityAtStart !== 'ALL' ? cityAtStart : undefined,
        category: categoryAtStart !== 'ALL' ? categoryAtStart : undefined,
        startDateFrom,
        startDateTo,
        page: nextPage,
        size: 20,
        signal: pagController.signal,
      });

      // Guard: Discard pagination results if query or filter changed
      const isAccepted =
        shouldAcceptPaginationResponse(
          requestIdRef.current,
          currentReqId,
          selectedCategory,
          categoryAtStart,
          debouncedQuery,
          queryAtStart
        ) &&
        cityAtStart === selectedCity &&
        dateFilterAtStart === selectedDateFilter;

      if (!isAccepted) {
        return;
      }

      setResults((prev) => mergePaginationItems(prev, pageRes.content || []));
      setPage(nextPage);
      setTotalPages(pageRes.totalPages || 1);
    } catch {
      // Keep existing results intact
    } finally {
      if (currentReqId === requestIdRef.current) {
        setLoadingMore(false);
      }
    }
  };

  const handleQueryChange = (text: string) => {
    setQuery(text);
  };

  const formatDate = (isoString?: string) => {
    return formatDateWithTimezone(isoString);
  };

  const activeFilterCount =
    (selectedCity !== 'ALL' ? 1 : 0) +
    (selectedDateFilter !== 'ALL' ? 1 : 0) +
    (selectedCategory !== 'ALL' ? 1 : 0);

  const handleResetFilters = () => {
    setSelectedCity('ALL');
    setSelectedDateFilter('ALL');
    setSelectedCategory('ALL');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <View style={styles.container}>
        {/* Header: Back Button + Screen Title */}
        <View style={styles.headerContainer}>
          <View style={styles.topBar}>
            <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
              <ArrowLeft size={20} color="#0F172A" />
            </TouchableOpacity>
            <Text style={styles.screenTitle}>Tìm kiếm</Text>
            <View style={styles.topBarSpacer} />
          </View>
        </View>

        {/* Search Input & Filter Toggle Row */}
        <View style={styles.searchHeader}>
          <View style={styles.searchInputContainer}>
            <Search size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              placeholder="Tìm kiếm sự kiện, địa điểm..."
              placeholderTextColor="#94A3B8"
              value={query}
              onChangeText={handleQueryChange}
              autoFocus
              returnKeyType="search"
            />
            {query.length > 0 && (
              <TouchableOpacity
                style={styles.clearInputBtn}
                onPress={() => handleQueryChange('')}
                hitSlop={6}
              >
                <X size={14} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.filterToggleBtn,
              (showFilters || activeFilterCount > 0) && styles.filterToggleBtnActive,
            ]}
            onPress={() => setShowFilters((prev) => !prev)}
            activeOpacity={0.8}
            accessibilityLabel="Bật/tắt bộ lọc"
          >
            <SlidersHorizontal
              size={18}
              color={showFilters || activeFilterCount > 0 ? '#FFFFFF' : '#475569'}
            />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Collapsible Filter Panel */}
        {showFilters && (
          <View style={styles.filterCard}>
            <View style={styles.filterCardHeader}>
              <Text style={styles.filterCardTitle}>Bộ lọc tìm kiếm</Text>
              {activeFilterCount > 0 && (
                <TouchableOpacity
                  style={styles.resetBtn}
                  onPress={handleResetFilters}
                  activeOpacity={0.7}
                >
                  <RotateCcw size={12} color="#4F46E5" />
                  <Text style={styles.resetBtnText}>Đặt lại</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* City Filter */}
            <View style={styles.filterGroup}>
              <View style={styles.filterLabelRow}>
                <MapPin size={13} color="#6366F1" />
                <Text style={styles.filterTitle}>Thành phố</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {CITIES.map((city) => {
                  const active = selectedCity === city;
                  return (
                    <TouchableOpacity
                      key={city}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setSelectedCity(city)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {city === 'ALL' ? 'Tất cả' : city}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Date Filter */}
            <View style={styles.filterGroup}>
              <View style={styles.filterLabelRow}>
                <Calendar size={13} color="#6366F1" />
                <Text style={styles.filterTitle}>Thời gian</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {DATE_FILTERS.map((df) => {
                  const active = selectedDateFilter === df.key;
                  return (
                    <TouchableOpacity
                      key={df.key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setSelectedDateFilter(df.key)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {df.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Category Filter */}
            <View style={styles.filterGroup}>
              <View style={styles.filterLabelRow}>
                <Layers size={13} color="#6366F1" />
                <Text style={styles.filterTitle}>Thể loại</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat.key;
                  return (
                    <TouchableOpacity
                      key={cat.key}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                      onPress={() => setSelectedCategory(cat.key)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {cat.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        )}

        {/* Results List */}
        <ScrollView contentContainerStyle={styles.resultsContainer} showsVerticalScrollIndicator={false}>
          {!loading && !error && (
            <View style={styles.resultsSummaryRow}>
              <Text style={styles.resultsSummaryText}>
                {results.length > 0 ? `Tìm thấy ${results.length} sự kiện` : 'Kết quả tìm kiếm'}
              </Text>
              {activeFilterCount > 0 && (
                <Text style={styles.resultsSummarySub}>{activeFilterCount} bộ lọc đang bật</Text>
              )}
            </View>
          )}
          {/* Error Banner when results exist but latest query failed */}
          {error && results.length > 0 && (
            <View style={styles.errorBanner}>
              <AlertCircle size={16} color="#B45309" />
              <Text style={styles.errorBannerText}>{error}</Text>
              <TouchableOpacity onPress={() => performSearch(debouncedQuery, selectedCity, selectedCategory)}>
                <RefreshCw size={14} color="#B45309" />
              </TouchableOpacity>
            </View>
          )}

          {loading && results.length === 0 ? (
            <View style={styles.centerContainer}>
              <ActivityIndicator size="large" color="#4F46E5" />
            </View>
          ) : error && results.length === 0 ? (
            <View style={styles.centerContainer}>
              <AlertCircle size={40} color="#EF4444" />
              <Text style={styles.errorTitle}>Lỗi tìm kiếm sự kiện</Text>
              <Text style={styles.errorSubtitle}>{error}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => performSearch(debouncedQuery, selectedCity, selectedCategory)}
                activeOpacity={0.8}
              >
                <Text style={styles.retryBtnText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : results.length === 0 ? (
            <View style={styles.centerContainer}>
              <Layers size={40} color="#94A3B8" />
              <Text style={styles.noResultTitle}>Không tìm thấy kết quả nào</Text>
              <Text style={styles.noResultSubtitle}>Thử tìm kiếm với từ khóa hoặc bộ lọc khác</Text>
            </View>
          ) : (
            <View style={styles.resultsList}>
              {results.map((event) => (
                <TouchableOpacity
                  key={event.id}
                  style={styles.resultCard}
                  onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
                  activeOpacity={0.85}
                >
                  {resolveEventImageUrl(event.thumbnailUrl || event.bannerUrl) ? (
                    <Image
                      source={{ uri: resolveEventImageUrl(event.thumbnailUrl || event.bannerUrl) }}
                      style={styles.cardImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.cardPlaceholder}>
                      <Calendar size={24} color="#94A3B8" />
                    </View>
                  )}

                  <View style={styles.cardDetails}>
                    <View style={styles.cardHeader}>
                      <View style={styles.categoryPill}>
                        <Text style={styles.categoryBadge}>{event.category || 'EVENT'}</Text>
                      </View>
                      <Text style={styles.priceBadge}>{formatPrice(event.minPrice)}</Text>
                    </View>

                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {event.title}
                    </Text>

                    <View style={styles.cardMeta}>
                      <View style={styles.metaRow}>
                        <Calendar size={13} color="#64748B" />
                        <Text style={styles.metaText}>{formatDate(event.startDate)}</Text>
                      </View>
                      <View style={styles.metaRow}>
                        <MapPin size={13} color="#64748B" />
                        <Text style={styles.metaText} numberOfLines={1}>
                          {formatEventLocation(event)}
                        </Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}

              {/* Load More Button for Search Results */}
              {page < totalPages - 1 ? (
                <TouchableOpacity
                  style={styles.loadMoreButton}
                  onPress={handleLoadMore}
                  disabled={loadingMore}
                  activeOpacity={0.8}
                >
                  {loadingMore ? (
                    <ActivityIndicator size="small" color="#4F46E5" />
                  ) : (
                    <Text style={styles.loadMoreButtonText}>Xem thêm kết quả</Text>
                  )}
                </TouchableOpacity>
              ) : results.length >= 10 ? (
                <Text style={styles.endOfResultsText}>Đã hiển thị toàn bộ kết quả tìm kiếm</Text>
              ) : null}
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  container: {
    flex: 1,
  },
  headerContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  topBarSpacer: {
    width: 40,
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  input: {
    flex: 1,
    color: '#0F172A',
    fontSize: 14,
  },
  clearInputBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterToggleBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterToggleBtnActive: {
    backgroundColor: '#4F46E5',
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  filterCard: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  filterCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
  },
  resetBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  filterGroup: {
    gap: 6,
  },
  filterLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  filterRow: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  filterTitle: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  filterChipText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '500',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  resultsContainer: {
    padding: 16,
    paddingBottom: 40,
  },
  resultsSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  resultsSummaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  resultsSummarySub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  resultsList: {
    gap: 12,
  },
  centerContainer: {
    paddingTop: 80,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  noResultTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  noResultSubtitle: {
    color: '#64748B',
    fontSize: 13,
  },
  errorTitle: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '700',
  },
  errorSubtitle: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  errorBanner: {
    marginBottom: 12,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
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
    color: '#92400E',
    fontSize: 12,
    fontWeight: '500',
  },
  resultCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 10,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardImage: {
    width: 96,
    height: 104,
    borderRadius: 12,
  },
  cardPlaceholder: {
    width: 96,
    height: 104,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardDetails: {
    flex: 1,
    paddingVertical: 2,
    justifyContent: 'space-between',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  categoryPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryBadge: {
    fontSize: 10,
    color: '#4F46E5',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  priceBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 20,
    marginVertical: 2,
  },
  cardMeta: {
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
  },
  loadMoreButton: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreButtonText: {
    color: '#4F46E5',
    fontSize: 13,
    fontWeight: '600',
  },
  endOfResultsText: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 12,
    marginTop: 12,
  },
});
