/**
 * Notifications Screen (Milestone 6)
 * Displays attendee in-app notifications, event reminders, ticket issuances,
 * and venue updates with read/unread filtering and mark-all-read action.
 * Protected by session sequence guard & optimistic rollback on sync error.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Clock,
  Ticket,
  MapPin,
  Sparkles,
  CheckCheck,
  ChevronRight,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { useAuth } from '../src/features/auth/useAuth';
import { notificationService } from '../src/services/notificationService';
import { NotificationItem } from '../src/types/backendDtos';
import { eventService } from '../src/services/eventService';

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | 'UNREAD'>('ALL');

  // Sequence guard tracking active request to prevent stale response overwrite
  const fetchSeqRef = useRef<number>(0);
  const activeUserRef = useRef<string | undefined>(user?.id);

  const loadNotifications = useCallback(async () => {
    const currentSeq = ++fetchSeqRef.current;
    const requestAccountId = activeUserRef.current;
    if (!requestAccountId) {
      setNotifications([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setErrorMsg(null);

    try {
      const list = await notificationService.getNotifications({
        accountId: requestAccountId,
      });

      // Ignore if session changed or another fetch was triggered
      if (fetchSeqRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }

      setNotifications(list);
    } catch (err: unknown) {
      if (fetchSeqRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Không thể tải danh sách thông báo.';
      setErrorMsg(msg);
    } finally {
      if (fetchSeqRef.current === currentSeq) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    activeUserRef.current = user?.id;
    setNotifications([]);
    setErrorMsg(null);
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    loadNotifications();
  }, [user?.id, loadNotifications]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadNotifications();
  };

  const handleMarkAsRead = async (item: NotificationItem) => {
    const actionAccountId = user?.id;
    if (item.unread) {
      // Target-specific optimistic update
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, unread: false, isNew: false } : n))
      );

      try {
        await notificationService.markAsRead(item.id, { accountId: actionAccountId });
      } catch {
        // Target-specific rollback: only revert item.id if session account hasn't changed
        if (activeUserRef.current === actionAccountId) {
          setNotifications((current) =>
            current.map((n) => (n.id === item.id ? { ...n, unread: true, isNew: item.isNew } : n))
          );
          Alert.alert('Lỗi đồng bộ', 'Không thể cập nhật trạng thái đã đọc trên máy chủ.');
        }
      }
    }

    // Strict contextual navigation: do not guess from display type, rely on authoritative actionLabel
    if (item.actionLabel === 'CHI TIẾT VÉ') {
      router.push('/(tabs)/tickets');
    } else if (item.actionLabel === 'XEM BẢN ĐỒ' && item.location) {
      eventService.openMapNavigation(item.location);
    }
  };

  const handleMarkAllRead = async () => {
    const actionAccountId = user?.id;
    const unreadItemIds = new Set(notifications.filter((n) => n.unread).map((n) => n.id));
    if (unreadItemIds.size === 0) return;

    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false, isNew: false })));

    try {
      await notificationService.markAllAsRead({ accountId: actionAccountId });
    } catch {
      // Target-specific rollback: restore only those that were unread before
      if (activeUserRef.current === actionAccountId) {
        setNotifications((current) =>
          current.map((n) => (unreadItemIds.has(n.id) ? { ...n, unread: true } : n))
        );
        Alert.alert('Lỗi đồng bộ', 'Không thể đánh dấu đã đọc tất cả thông báo.');
      }
    }
  };

  const filteredList = notifications.filter((item) => {
    if (selectedFilter === 'UNREAD') return item.unread;
    return true;
  });

  const unreadCount = notifications.filter((n) => n.unread).length;

  const renderIcon = (type: string) => {
    switch (type) {
      case 'approval':
        return (
          <View style={[styles.iconCircle, { backgroundColor: '#064E3B' }]}>
            <Ticket size={18} color="#34D399" />
          </View>
        );
      case 'location':
        return (
          <View style={[styles.iconCircle, { backgroundColor: '#78350F' }]}>
            <MapPin size={18} color="#F59E0B" />
          </View>
        );
      case 'reminder':
        return (
          <View style={[styles.iconCircle, { backgroundColor: '#312E81' }]}>
            <Clock size={18} color="#818CF8" />
          </View>
        );
      case 'update':
        return (
          <View style={[styles.iconCircle, { backgroundColor: '#1E3A8A' }]}>
            <Sparkles size={18} color="#60A5FA" />
          </View>
        );
      default:
        return (
          <View style={[styles.iconCircle, { backgroundColor: '#1E293B' }]}>
            <Bell size={18} color="#94A3B8" />
          </View>
        );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thông báo</Text>
        {unreadCount > 0 ? (
          <TouchableOpacity
            style={styles.markAllBtn}
            onPress={handleMarkAllRead}
            activeOpacity={0.7}
          >
            <CheckCheck size={18} color="#818CF8" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterChip, selectedFilter === 'ALL' && styles.filterChipActive]}
          onPress={() => setSelectedFilter('ALL')}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.filterChipText, selectedFilter === 'ALL' && styles.filterChipTextActive]}
          >
            Tất cả ({notifications.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, selectedFilter === 'UNREAD' && styles.filterChipActive]}
          onPress={() => setSelectedFilter('UNREAD')}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.filterChipText,
              selectedFilter === 'UNREAD' && styles.filterChipTextActive,
            ]}
          >
            Chưa đọc ({unreadCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#6366F1" />
          <Text style={styles.centerText}>Đang tải thông báo...</Text>
        </View>
      ) : errorMsg && notifications.length === 0 ? (
        <View style={styles.centerBox}>
          <AlertCircle size={44} color="#EF4444" />
          <Text style={styles.errorTitle}>Không thể tải thông báo</Text>
          <Text style={styles.centerText}>{errorMsg}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadNotifications} activeOpacity={0.8}>
            <RefreshCw size={16} color="#FFFFFF" />
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredList}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#6366F1" />
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.card, item.unread && styles.cardUnread]}
              onPress={() => handleMarkAsRead(item)}
              activeOpacity={0.7}
            >
              {renderIcon(item.type)}

              <View style={styles.cardContent}>
                <View style={styles.cardTopRow}>
                  <Text style={[styles.cardTitle, item.unread && styles.cardTitleUnread]}>
                    {item.title}
                  </Text>
                  {item.unread && <View style={styles.unreadDot} />}
                </View>

                <Text style={styles.cardDesc} numberOfLines={3}>
                  {item.description}
                </Text>

                <View style={styles.cardFooter}>
                  <Text style={styles.cardTime}>
                    {item.time || item.date || 'Vừa xong'}
                  </Text>
                  {item.location ? (
                    <Text style={styles.cardLocation} numberOfLines={1}>
                      • {item.location}
                    </Text>
                  ) : null}
                  {item.actionLabel ? (
                    <View style={styles.actionBadge}>
                      <Text style={styles.actionBadgeText}>{item.actionLabel}</Text>
                    </View>
                  ) : null}
                </View>
              </View>

              <ChevronRight size={16} color="#475569" style={{ alignSelf: 'center' }} />
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <BellOff size={44} color="#475569" />
              <Text style={styles.emptyTitle}>
                {selectedFilter === 'UNREAD' ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
              </Text>
              <Text style={styles.centerText}>
                Các cập nhật sự kiện và vé điện tử sẽ xuất hiện tại đây.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markAllBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 10,
    backgroundColor: '#0F172A',
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#6366F1',
  },
  filterChipText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 20,
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 12,
  },
  cardUnread: {
    backgroundColor: '#182338',
    borderColor: '#4338CA',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContent: {
    flex: 1,
    gap: 4,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#CBD5E1',
    flex: 1,
    paddingRight: 6,
  },
  cardTitleUnread: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6366F1',
  },
  cardDesc: {
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 18,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
    flexWrap: 'wrap',
  },
  cardTime: {
    fontSize: 11,
    color: '#64748B',
  },
  cardLocation: {
    fontSize: 11,
    color: '#F59E0B',
  },
  actionBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
  },
  actionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#818CF8',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 12,
  },
  centerText: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F87171',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
    marginTop: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
});
