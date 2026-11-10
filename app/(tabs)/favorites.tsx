/**
 * Saved / Favorites Events Tab (Milestone 5)
 * Displays attendee's saved events with search, fast category filter,
 * direct booking button, and one-tap removal.
 */

import React, { useState, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  SafeAreaView,
  StatusBar,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Heart,
  Search,
  Calendar,
  MapPin,
  Ticket,
  Sparkles,
  ArrowRight,
  X,
} from 'lucide-react-native';
import { favoritesStorage } from '../../src/services/storage/favoritesStorage';
import { EventSummaryDTO } from '../../src/types/events';
import { formatPrice, formatDateWithTimezone } from '../../src/utils/eventHelpers';

export default function FavoritesTabScreen() {
  const router = useRouter();

  const [favorites, setFavorites] = useState<EventSummaryDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Load favorites on focus
  const loadFavorites = useCallback(async () => {
    try {
      const list = await favoritesStorage.getFavoriteEvents();
      setFavorites(list);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFavorites();
    }, [loadFavorites])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    loadFavorites();
  };

  const handleRemoveFavorite = async (eventId: string) => {
    await favoritesStorage.removeFavorite(eventId);
    setFavorites((prev) => prev.filter((item) => item.id !== eventId));
  };

  const handleNavigateDetail = (eventId: string) => {
    router.push({
      pathname: '/events/[id]',
      params: { id: eventId },
    });
  };

  const handleBookTicket = (eventId: string) => {
    router.push({
      pathname: '/booking/select-ticket',
      params: { eventId },
    });
  };

  // Filtered list
  const filteredEvents = useMemo(() => {
    return favorites.filter((event) => {
      const matchesSearch =
        !searchQuery.trim() ||
        event.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        event.venue.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat =
        selectedCategory === 'ALL' ||
        event.category.toUpperCase() === selectedCategory.toUpperCase();

      return matchesSearch && matchesCat;
    });
  }, [favorites, searchQuery, selectedCategory]);

  const categories = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'TECH', label: 'Công nghệ' },
    { key: 'MUSIC', label: 'Âm nhạc' },
    { key: 'BUSINESS', label: 'Kinh doanh' },
    { key: 'ART', label: 'Nghệ thuật' },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Sự kiện yêu thích</Text>
          <Text style={styles.subtitle}>
            {favorites.length} sự kiện đã lưu trong bộ sưu tập của bạn
          </Text>
        </View>
      </View>

      {/* Search Bar */}
      {favorites.length > 0 && (
        <View style={styles.searchContainer}>
          <View style={styles.searchBar}>
            <Search size={18} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Tìm trong sự kiện đã lưu..."
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <X size={16} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Category Filter Chips */}
      {favorites.length > 0 && (
        <View style={styles.chipScrollContainer}>
          <FlatList
            horizontal
            data={categories}
            keyExtractor={(item) => item.key}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipList}
            renderItem={({ item }) => {
              const active = selectedCategory === item.key;
              return (
                <TouchableOpacity
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedCategory(item.key)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {/* Main Event List */}
      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContainer,
          filteredEvents.length === 0 && styles.listEmptyContainer,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#6366F1" />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.eventCard}
            onPress={() => handleNavigateDetail(item.id)}
            activeOpacity={0.85}
          >
            {/* Banner Image */}
            <View style={styles.imageContainer}>
              {item.bannerUrl || item.thumbnailUrl ? (
                <Image
                  source={{ uri: item.bannerUrl || item.thumbnailUrl }}
                  style={styles.eventImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.placeholderImage}>
                  <Sparkles size={28} color="#6366F1" />
                </View>
              )}

              {/* Category Pill */}
              <View style={styles.catBadge}>
                <Text style={styles.catBadgeText}>{item.category || 'SỰ KIỆN'}</Text>
              </View>

              {/* Remove Favorite Button */}
              <TouchableOpacity
                style={styles.heartBtn}
                onPress={() => handleRemoveFavorite(item.id)}
                activeOpacity={0.8}
                accessibilityLabel="Bỏ lưu sự kiện"
              >
                <Heart size={18} color="#EF4444" fill="#EF4444" />
              </TouchableOpacity>
            </View>

            {/* Event Content */}
            <View style={styles.cardContent}>
              <Text style={styles.eventTitle} numberOfLines={2}>
                {item.title}
              </Text>

              {/* Meta Rows */}
              <View style={styles.metaRow}>
                <Calendar size={14} color="#818CF8" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {formatDateWithTimezone(item.startDate)}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <MapPin size={14} color="#818CF8" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {item.venue}
                </Text>
              </View>

              {/* Action Footer */}
              <View style={styles.cardFooter}>
                <View style={styles.priceBox}>
                  <Text style={styles.priceLabel}>
                    {item.minPrice !== undefined ? 'Giá từ' : 'Giá vé'}
                  </Text>
                  <Text style={[styles.priceValue, item.minPrice === undefined && styles.priceValueTba]}>
                    {item.minPrice !== undefined ? formatPrice(item.minPrice) : 'Xem chi tiết'}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.bookBtn}
                  onPress={() => handleBookTicket(item.id)}
                  activeOpacity={0.8}
                >
                  <Ticket size={16} color="#FFFFFF" />
                  <Text style={styles.bookBtnText}>Đặt vé</Text>
                  <ArrowRight size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyContainer}>
              <View style={styles.iconCircle}>
                <Heart size={40} color="#F43F5E" />
              </View>
              <Text style={styles.emptyTitle}>
                {searchQuery.length > 0
                  ? 'Không tìm thấy sự kiện phù hợp'
                  : 'Chưa có sự kiện yêu thích'}
              </Text>
              <Text style={styles.emptyDescription}>
                {searchQuery.length > 0
                  ? 'Thử thay đổi từ khóa tìm kiếm hoặc danh mục của bạn.'
                  : 'Nhấn vào biểu tượng trái tim trên các sự kiện bạn quan tâm để lưu và theo dõi ngày mở bán.'}
              </Text>
              <TouchableOpacity
                style={styles.exploreBtn}
                onPress={() => router.push('/(tabs)')}
                activeOpacity={0.8}
              >
                <Text style={styles.exploreBtnText}>Khám phá sự kiện ngay</Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
  },
  searchContainer: {
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 4,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
  },
  chipScrollContainer: {
    marginTop: 8,
    marginBottom: 4,
  },
  chipList: {
    paddingHorizontal: 20,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  chipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#6366F1',
  },
  chipText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  listContainer: {
    padding: 20,
    gap: 16,
  },
  listEmptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  eventCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#334155',
  },
  imageContainer: {
    width: '100%',
    height: 160,
    position: 'relative',
  },
  eventImage: {
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#312E81',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  catBadgeText: {
    color: '#818CF8',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  heartBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  cardContent: {
    padding: 16,
    gap: 10,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    lineHeight: 22,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    fontSize: 13,
    color: '#94A3B8',
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  priceBox: {
    gap: 2,
  },
  priceLabel: {
    fontSize: 11,
    color: '#64748B',
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#10B981',
  },
  priceValueTba: {
    fontSize: 14,
    color: '#818CF8',
  },
  bookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  bookBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 14,
    paddingVertical: 60,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
  },
  exploreBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    marginTop: 10,
  },
  exploreBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
