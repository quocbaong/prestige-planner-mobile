/**
 * Organizer Event Selection Screen (M4 - Chọn sự kiện)
 * Lists the organizer's non-online, non-cancelled events whose check-in has not closed yet,
 * with server-policy check-in labels.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  ChevronRight,
  MapPin,
  RefreshCw,
  WifiOff,
} from 'lucide-react-native';
import { checkinService, isNetworkFailure } from '../../src/features/checkin/checkinService';
import {
  filterEvents,
  isSelectable,
  label as getWindowLabel,
  windowFor,
} from '../../src/features/checkin/checkinWindow';
import type { CheckInPolicy, OrganizerEvent } from '../../src/features/checkin/types';
import { formatDateWithTimezone, formatTimeWithTimezone } from '../../src/utils/eventHelpers';

export default function OrganizerEventsScreen() {
  const router = useRouter();
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [policy, setPolicy] = useState<CheckInPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOfflineError, setIsOfflineError] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);
    setIsOfflineError(false);

    try {
      const [rawEvents, policyData] = await Promise.all([
        checkinService.getOrganizerEvents(),
        checkinService.getCheckInPolicy(),
      ]);
      setEvents(filterEvents(rawEvents, policyData));
      setPolicy(policyData);
    } catch (error: unknown) {
      if (isNetworkFailure(error)) {
        setIsOfflineError(true);
        setErrorMsg('Mất kết nối – không thể soát vé');
      } else {
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Không thể tải danh sách sự kiện.';
        setErrorMsg(message);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleSelectEvent = (event: OrganizerEvent) => {
    router.push(`/(organizer)/scan/${event.id}` as Href);
  };

  const renderEventItem = ({ item }: { item: OrganizerEvent }) => {
    if (!policy) return null;

    const nowMs = Date.now();
    const win = windowFor(item, policy, nowMs);
    const windowLabel = getWindowLabel(item, policy, nowMs);
    const selectable = isSelectable(item, policy, nowMs);
    const tz = item.timezone || 'Asia/Ho_Chi_Minh';
    const dateStr = formatDateWithTimezone(item.startDate, tz);
    const timeStr = formatTimeWithTimezone(item.startDate, tz);

    const badgeStyle =
      win.status === 'OPEN'
        ? styles.badgeOpen
        : win.status === 'NOT_OPEN'
          ? styles.badgePending
          : styles.badgeClosed;

    const badgeTextStyle =
      win.status === 'OPEN'
        ? styles.badgeTextOpen
        : win.status === 'NOT_OPEN'
          ? styles.badgeTextPending
          : styles.badgeTextClosed;

    return (
      <TouchableOpacity
        style={[styles.card, !selectable && styles.cardDisabled]}
        onPress={() => handleSelectEvent(item)}
        disabled={!selectable}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityState={{ disabled: !selectable }}
        accessibilityLabel={`${item.title}, ${windowLabel}`}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.badge, badgeStyle]}>
            <Text style={[styles.badgeText, badgeTextStyle]}>{windowLabel}</Text>
          </View>
          {selectable && <ChevronRight size={18} color="#4F46E5" />}
        </View>

        <Text style={styles.eventTitle} numberOfLines={2}>
          {item.title}
        </Text>

        <View style={styles.metaRow}>
          <Calendar size={14} color="#64748B" />
          <Text style={styles.metaText}>
            {dateStr} • {timeStr}
          </Text>
        </View>

        {item.venue ? (
          <View style={styles.metaRow}>
            <MapPin size={14} color="#64748B" />
            <Text style={styles.metaText} numberOfLines={1}>
              {item.venue}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Chọn sự kiện</Text>
          <Text style={styles.headerSubtitle}>Chọn sự kiện đang mở check-in để soát vé</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Đang tải danh sách sự kiện...</Text>
        </View>
      ) : errorMsg ? (
        <View style={styles.centerContainer}>
          {isOfflineError ? (
            <WifiOff size={40} color="#DC2626" />
          ) : (
            <AlertCircle size={40} color="#DC2626" />
          )}
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => loadData(false)}
            accessibilityRole="button"
            accessibilityLabel="Thử lại"
          >
            <RefreshCw size={16} color="#FFFFFF" />
            <Text style={styles.retryText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={events}
          keyExtractor={(item) => item.id}
          renderItem={renderEventItem}
          contentContainerStyle={
            events.length === 0 ? styles.emptyListContent : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              colors={['#4F46E5']}
              tintColor="#4F46E5"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Calendar size={40} color="#94A3B8" />
              <Text style={styles.emptyTitle}>Chưa có sự kiện nào</Text>
              <Text style={styles.emptySubtitle}>
                Các sự kiện trực tiếp của bạn sẽ hiển thị tại đây khi sẵn sàng soát vé.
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
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  emptyListContent: {
    flexGrow: 1,
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  cardDisabled: {
    opacity: 0.65,
    backgroundColor: '#F8FAFC',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeOpen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  badgePending: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  badgeClosed: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  badgeTextOpen: {
    color: '#059669',
  },
  badgeTextPending: {
    color: '#4F46E5',
  },
  badgeTextClosed: {
    color: '#64748B',
  },
  eventTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  metaText: {
    fontSize: 13,
    color: '#475569',
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
  },
  errorText: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySubtitle: {
    marginTop: 6,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
});
