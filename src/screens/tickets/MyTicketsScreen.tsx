/**
 * My Tickets Wallet Screen (Milestone 4)
 * Authoritative Attendee Ticket Wallet with:
 * - 2-Tab Navigation: "Sắp tới" (Upcoming) vs "Lịch sử" (History)
 * - Auto-refresh on Tab Focus & AppState Resume with race-condition prevention
 * - Safe Offline Pass mode with mandatory yellow banner (Workstream B §5.5)
 * - Multi-ticket Carousel support for multi-attendee orders with horizontal paging & indicators
 * - Artistic Ticket Stub rendering (perforated notches, badges, timezone date)
 * - Navigation to Check-in QR (/tickets/[id]/qr) with verified security gates
 * - "Tiếp tục thanh toán" & "Hủy đơn" for PENDING_PAYMENT orders
 * - Clear error state with Retry button (never disguises server/permission errors as empty wallet)
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StatusBar,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Alert,
  AppState,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  Ticket as TicketIcon,
  QrCode,
  Calendar,
  MapPin,
  Clock,
  AlertTriangle,
  CreditCard,
  XCircle,
  Sparkles,
  Layers,
  RefreshCw,
  Search,
  X,
} from 'lucide-react-native';
import { ticketService, MyTicketsResult } from '../../services/ticketService';
import { bookingService } from '../../services/bookingService';
import { UIOrder, TicketStub, UITicketStatus } from '../../types/domain';
import { formatDateWithTimezone, formatPrice } from '../../utils/eventHelpers';
import { useAuth } from '../../features/auth/useAuth';

type TabType = 'UPCOMING' | 'HISTORY';

interface OrderGroup {
  orderId: string;
  orderNumber?: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  stubs: TicketStub[];
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CAROUSEL_CARD_WIDTH = Math.min(340, SCREEN_WIDTH - 48);

export default function MyTicketsTabScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const accountId = user?.id;

  const [activeTab, setActiveTab] = useState<TabType>('UPCOMING');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [orders, setOrders] = useState<UIOrder[]>([]);
  const [ticketStubs, setTicketStubs] = useState<TicketStub[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | undefined>(undefined);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Race condition protection
  const requestIdRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  // Fetch Tickets with sequence validation and error differentiation
  const fetchTickets = useCallback(
    async (options: { isManual?: boolean; isFocus?: boolean } = {}) => {
      const currentReqId = ++requestIdRef.current;

      if (options.isManual) {
        setRefreshing(true);
      } else if (!options.isFocus) {
        setLoading(true);
      }
      setFetchError(null);

      try {
        const result: MyTicketsResult = await ticketService.getMyTickets({ accountId });

        // Discard response if request is stale
        if (currentReqId !== requestIdRef.current || !isMountedRef.current) return;

        if (result.error && !result.isOffline) {
          // Server / permission error
          setFetchError(result.error);
        } else if (result.error && result.isOffline && result.ticketStubs.length === 0) {
          // Network drop with no offline cache
          setFetchError(result.error);
        } else {
          setOrders(result.orders);
          setTicketStubs(result.ticketStubs);
          setIsOffline(result.isOffline);
          if (result.lastSyncedAt) {
            setLastSyncedAt(result.lastSyncedAt);
          }
        }
      } catch (err: unknown) {
        if (currentReqId !== requestIdRef.current || !isMountedRef.current) return;
        setFetchError(err instanceof Error ? err.message : 'Lỗi tải danh sách vé.');
      } finally {
        if (currentReqId === requestIdRef.current && isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [accountId]
  );

  // Auto-refresh when tab is focused (Defect 5 Fix)
  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      fetchTickets({ isFocus: true });
      return () => {
        isMountedRef.current = false;
      };
    }, [fetchTickets])
  );

  // Auto-refresh when app resumes from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isMountedRef.current) {
        fetchTickets({ isFocus: true });
      }
    });
    return () => sub.remove();
  }, [fetchTickets]);

  // Cancel pending order
  const handleCancelOrder = (order: UIOrder) => {
    Alert.alert(
      'Hủy đơn hàng',
      `Bạn có chắc chắn muốn hủy đơn hàng #${order.orderNumber || order.id.slice(0, 8)} không?`,
      [
        { text: 'Không', style: 'cancel' },
        {
          text: 'Xác nhận hủy',
          style: 'destructive',
          onPress: async () => {
            setCancellingOrderId(order.id);
            try {
              await bookingService.cancelRegistration(order.eventId, order.id);
              await fetchTickets({ isManual: true });
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Không thể hủy đơn hàng.';
              Alert.alert('Lỗi', msg);
            } finally {
              setCancellingOrderId(null);
            }
          },
        },
      ]
    );
  };

  // Continue payment for PENDING_PAYMENT order
  const handleContinuePayment = (order: UIOrder) => {
    router.push({
      pathname: '/booking/checkout',
      params: { orderId: order.id, eventId: order.eventId },
    });
  };

  // Open QR check-in screen
  const handleOpenCheckinQr = (stub: TicketStub) => {
    router.push({
      pathname: '/tickets/[id]/qr',
      params: {
        id: stub.ticketId,
        ticketCode: stub.ticketCode,
        ticketTypeName: stub.ticketTypeName,
        eventTitle: stub.eventTitle,
        eventDate: stub.eventDate,
        eventVenue: stub.eventVenue,
        attendeeName: stub.attendeeName,
        qrToken: stub.qrToken,
        status: stub.status,
        isDynamic: stub.isDynamic ? 'true' : 'false',
        isOffline: isOffline ? 'true' : 'false',
        lastSyncedAt,
      },
    });
  };

  // Open ticket detail screen (with sibling stubs for multi-ticket swipe)
  const handleOpenTicketDetail = (stub: TicketStub, siblings?: TicketStub[]) => {
    router.push({
      pathname: '/tickets/[id]',
      params: {
        id: stub.ticketId,
        orderId: stub.orderId,
        ticketCode: stub.ticketCode,
        ticketTypeName: stub.ticketTypeName,
        eventTitle: stub.eventTitle,
        eventDate: stub.eventDate,
        eventVenue: stub.eventVenue,
        attendeeName: stub.attendeeName,
        qrToken: stub.qrToken,
        status: stub.status,
        isDynamic: stub.isDynamic ? 'true' : 'false',
        isOffline: isOffline ? 'true' : 'false',
        lastSyncedAt,
        ...(siblings && siblings.length > 1
          ? { orderStubs: JSON.stringify(siblings) }
          : {}),
      },
    });
  };

  // Partition and group ticket stubs (Supports multi-ticket order carousel)
  const { upcomingItems, historyItems } = useMemo(() => {
    const nowMs = Date.now();
    const graceCutoffMs = nowMs - 24 * 3600 * 1000;

    // Active pending/issuing orders
    const activeOrders = orders.filter(
      (o) =>
        o.status === 'PENDING_PAYMENT' ||
        o.status === 'ISSUING_TICKETS' ||
        o.status === 'AWAITING_RECONCILIATION'
    );

    // Group stubs by orderId
    const orderGroupsMap = new Map<string, TicketStub[]>();
    ticketStubs.forEach((stub) => {
      const existing = orderGroupsMap.get(stub.orderId) || [];
      existing.push(stub);
      orderGroupsMap.set(stub.orderId, existing);
    });

    const upcomingGroups: OrderGroup[] = [];
    const historyGroups: OrderGroup[] = [];

    orderGroupsMap.forEach((stubs, orderId) => {
      const firstStub = stubs[0];
      const eventTimeMs = new Date(firstStub.eventDate).getTime();
      const isPast = !isNaN(eventTimeMs) && eventTimeMs < graceCutoffMs;
      const allTerminal = stubs.every(
        (s) => s.status === 'USED' || s.status === 'CANCELLED' || s.status === 'REFUNDED'
      );

      const group: OrderGroup = {
        orderId,
        eventTitle: firstStub.eventTitle,
        eventDate: firstStub.eventDate,
        eventVenue: firstStub.eventVenue,
        stubs,
      };

      if (allTerminal || isPast) {
        historyGroups.push(group);
      } else {
        upcomingGroups.push(group);
      }
    });

    return {
      upcomingItems: {
        pendingOrders: activeOrders,
        groups: upcomingGroups.sort(
          (a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime()
        ),
      },
      historyItems: {
        groups: historyGroups.sort(
          (a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime()
        ),
      },
    };
  }, [orders, ticketStubs]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filterOrderGroup = useCallback(
    (group: OrderGroup): OrderGroup | null => {
      if (!normalizedQuery) return group;
      const groupMatches =
        group.eventTitle.toLowerCase().includes(normalizedQuery) ||
        group.eventVenue.toLowerCase().includes(normalizedQuery);
      if (groupMatches) return group;

      const matchingStubs = group.stubs.filter(
        (stub) =>
          stub.ticketCode.toLowerCase().includes(normalizedQuery) ||
          stub.ticketTypeName.toLowerCase().includes(normalizedQuery) ||
          stub.attendeeName.toLowerCase().includes(normalizedQuery)
      );
      if (matchingStubs.length === 0) return null;
      return { ...group, stubs: matchingStubs };
    },
    [normalizedQuery]
  );

  const filteredUpcomingItems = useMemo(() => {
    if (!normalizedQuery) return upcomingItems;
    const pendingOrders = upcomingItems.pendingOrders.filter(
      (order) =>
        order.eventTitle.toLowerCase().includes(normalizedQuery) ||
        (order.orderNumber || order.id).toLowerCase().includes(normalizedQuery)
    );
    const groups = upcomingItems.groups
      .map(filterOrderGroup)
      .filter((g): g is OrderGroup => g !== null);
    return { pendingOrders, groups };
  }, [normalizedQuery, upcomingItems, filterOrderGroup]);

  const filteredHistoryItems = useMemo(() => {
    if (!normalizedQuery) return historyItems;
    const groups = historyItems.groups
      .map(filterOrderGroup)
      .filter((g): g is OrderGroup => g !== null);
    return { groups };
  }, [normalizedQuery, historyItems, filterOrderGroup]);

  const upcomingCount =
    filteredUpcomingItems.pendingOrders.length +
    filteredUpcomingItems.groups.reduce((acc, g) => acc + g.stubs.length, 0);
  const historyCount = filteredHistoryItems.groups.reduce((acc, g) => acc + g.stubs.length, 0);

  // Render Status Badge
  const renderStatusBadge = (status: UITicketStatus) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <View style={[styles.badgeBase, styles.badgeActive]}>
            <Text style={[styles.badgeText, styles.badgeTextActive]}>
              SẴN SÀNG CHECK-IN
            </Text>
          </View>
        );
      case 'USED':
        return (
          <View style={[styles.badgeBase, styles.badgeUsed]}>
            <Text style={[styles.badgeText, styles.badgeTextUsed]}>
              ĐÃ CHECK-IN
            </Text>
          </View>
        );
      case 'CANCELLED':
        return (
          <View style={[styles.badgeBase, styles.badgeCancelled]}>
            <Text style={[styles.badgeText, styles.badgeTextCancelled]}>
              ĐÃ HỦY
            </Text>
          </View>
        );
      case 'REFUNDED':
        return (
          <View style={[styles.badgeBase, styles.badgeRefunded]}>
            <Text style={[styles.badgeText, styles.badgeTextRefunded]}>
              ĐÃ HOÀN TIỀN
            </Text>
          </View>
        );
      case 'PENDING':
      default:
        return (
          <View style={[styles.badgeBase, styles.badgePending]}>
            <Text style={[styles.badgeText, styles.badgeTextPending]}>
              CHỜ XÁC NHẬN
            </Text>
          </View>
        );
    }
  };

  // Render Single Ticket Stub Card
  const renderTicketStubCard = (
    stub: TicketStub,
    isCarousel = false,
    siblings?: TicketStub[]
  ) => {
    const isUsed = stub.status === 'USED';

    return (
      <TouchableOpacity
        key={stub.ticketId}
        style={[
          styles.stubCard,
          isCarousel && { width: CAROUSEL_CARD_WIDTH, marginHorizontal: 4 },
          isUsed && styles.stubCardUsed,
        ]}
        onPress={() => handleOpenTicketDetail(stub, siblings)}
        activeOpacity={0.9}
      >
        {/* Top Part */}
        <View style={styles.stubTopPart}>
          <View style={styles.stubHeaderRow}>
            {renderStatusBadge(stub.status)}
            <View style={styles.tierPill}>
              <TicketIcon size={12} color="#6366F1" />
              <Text style={styles.tierPillText}>{stub.ticketTypeName}</Text>
            </View>
          </View>

          <Text style={styles.stubEventTitle} numberOfLines={2}>
            {stub.eventTitle}
          </Text>

          <View style={styles.stubMetaRow}>
            <Calendar size={14} color="#818CF8" />
            <Text style={styles.stubMetaText}>
              {formatDateWithTimezone(stub.eventDate)}
            </Text>
          </View>

          <View style={styles.stubMetaRow}>
            <MapPin size={14} color="#818CF8" />
            <Text style={styles.stubMetaText} numberOfLines={1}>
              {stub.eventVenue}
            </Text>
          </View>
        </View>

        {/* Perforation Line */}
        <View style={styles.perforationRow}>
          <View style={styles.perforationNotchLeft} />
          <View style={styles.perforationDashedLine} />
          <View style={styles.perforationNotchRight} />
        </View>

        {/* Bottom Part */}
        <View style={styles.stubBottomPart}>
          <View style={styles.stubInfoRow}>
            <View>
              <Text style={styles.stubFieldLabel}>Khách mời</Text>
              <Text style={styles.stubFieldValue}>{stub.attendeeName}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.stubFieldLabel}>Mã vé</Text>
              <Text style={styles.stubCodeValue}>{stub.ticketCode}</Text>
            </View>
          </View>

          {/* Action Row */}
          <View style={styles.stubActionRow}>
            <TouchableOpacity
              style={[styles.qrButton, isUsed && styles.qrButtonUsed]}
              onPress={() => handleOpenCheckinQr(stub)}
            >
              <QrCode size={18} color="#FFFFFF" />
              <Text style={styles.qrButtonText}>
                {isUsed ? 'Xem mã đã quét' : 'Mở mã QR Check-in'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Render Order Group: Single Stub vs Multi-ticket Carousel (Missing Item 2 Fix)
  const renderOrderGroup = (group: OrderGroup) => {
    // If order has only 1 ticket: render standard single stub
    if (group.stubs.length === 1) {
      return renderTicketStubCard(group.stubs[0], false, group.stubs);
    }

    // If order has multiple tickets: render Carousel container with paging indicators
    return (
      <View key={group.orderId} style={styles.carouselContainer}>
        <View style={styles.carouselHeader}>
          <View style={styles.carouselTitleRow}>
            <Layers size={16} color="#818CF8" />
            <Text style={styles.carouselOrderText}>
              Đơn hàng {group.stubs.length} vé • {group.eventTitle}
            </Text>
          </View>
          <View style={styles.carouselCountBadge}>
            <Text style={styles.carouselCountText}>{group.stubs.length} vé</Text>
          </View>
        </View>

        <FlatList
          data={group.stubs}
          keyExtractor={(item) => item.ticketId}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 4 }}
          renderItem={({ item, index }) => (
            <View style={{ alignItems: 'center' }}>
              {renderTicketStubCard(item, true, group.stubs)}
              <Text style={styles.carouselPageIndicator}>
                Vé {index + 1} / {group.stubs.length}
              </Text>
            </View>
          )}
        />
      </View>
    );
  };

  // Render Pending Order Card (PENDING_PAYMENT / ISSUING_TICKETS)
  const renderPendingOrder = (order: UIOrder) => {
    const isCancelling = cancellingOrderId === order.id;
    const isIssuing = order.status === 'ISSUING_TICKETS';

    return (
      <View key={order.id} style={styles.pendingOrderCard}>
        <View style={styles.pendingHeaderRow}>
          <View style={[styles.badgeBase, isIssuing ? styles.badgeIssuing : styles.badgePending]}>
            <Text style={[styles.badgeText, isIssuing ? styles.badgeTextIssuing : styles.badgeTextPending]}>
              {isIssuing ? 'ĐANG KHỞI TẠO VÉ' : 'CHỜ THANH TOÁN'}
            </Text>
          </View>
          <Text style={styles.pendingPrice}>{formatPrice(order.finalAmount)}</Text>
        </View>

        <Text style={styles.pendingTitle} numberOfLines={2}>
          {order.eventTitle}
        </Text>

        <View style={styles.stubMetaRow}>
          <Calendar size={14} color="#F59E0B" />
          <Text style={styles.stubMetaText}>{formatDateWithTimezone(order.eventDate)}</Text>
        </View>

        <Text style={styles.pendingNote}>
          {isIssuing
            ? 'Hệ thống đã nhận thanh toán và đang xuất vé điện tử (§17.1). Vui lòng đợi trong giây lát...'
            : 'Đơn hàng đang chờ thanh toán qua cổng VietQR PayOS. Vui lòng hoàn tất để giữ chỗ.'}
        </Text>

        <View style={styles.pendingBtnRow}>
          {!isIssuing && (
            <TouchableOpacity
              style={styles.cancelOrderBtn}
              onPress={() => handleCancelOrder(order)}
              disabled={isCancelling}
            >
              {isCancelling ? (
                <ActivityIndicator size="small" color="#EF4444" />
              ) : (
                <>
                  <XCircle size={16} color="#EF4444" />
                  <Text style={styles.cancelOrderBtnText}>Hủy đơn</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.continuePayBtn}
            onPress={() => handleContinuePayment(order)}
          >
            <CreditCard size={16} color="#FFFFFF" />
            <Text style={styles.continuePayBtnText}>
              {isIssuing ? 'Kiểm tra trạng thái' : 'Tiếp tục thanh toán'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Screen Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Ví vé của tôi</Text>
        <Text style={styles.headerSubtitle}>
          Quản lý vé điện tử & check-in sự kiện thuận tiện
        </Text>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Search size={18} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm tên sự kiện, mã vé, loại vé..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              style={styles.clearSearchBtn}
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              accessibilityLabel="Xóa tìm kiếm"
            >
              <X size={14} color="#64748B" />
            </TouchableOpacity>
          )}
        </View>

        {/* Tab Switcher */}
        <View style={styles.tabBarContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'UPCOMING' && styles.tabButtonActive]}
            onPress={() => setActiveTab('UPCOMING')}
          >
            <Text
              style={[
                styles.tabButtonText,
                activeTab === 'UPCOMING' && styles.tabButtonTextActive,
              ]}
            >
              Sắp tới
            </Text>
            {upcomingCount > 0 && (
              <View
                style={[
                  styles.tabCounter,
                  activeTab === 'UPCOMING' && styles.tabCounterActive,
                ]}
              >
                <Text
                  style={[
                    styles.tabCounterText,
                    activeTab === 'UPCOMING' && styles.tabCounterTextActive,
                  ]}
                >
                  {upcomingCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'HISTORY' && styles.tabButtonActive]}
            onPress={() => setActiveTab('HISTORY')}
          >
            <Text
              style={[
                styles.tabButtonText,
                activeTab === 'HISTORY' && styles.tabButtonTextActive,
              ]}
            >
              Lịch sử
            </Text>
            {historyCount > 0 && (
              <View
                style={[
                  styles.tabCounter,
                  activeTab === 'HISTORY' && styles.tabCounterActive,
                ]}
              >
                <Text
                  style={[
                    styles.tabCounterText,
                    activeTab === 'HISTORY' && styles.tabCounterTextActive,
                  ]}
                >
                  {historyCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color="#6366F1" />
          <Text style={styles.loadingText}>Đang tải ví vé...</Text>
        </View>
      ) : (
        <FlatList
          data={[1]}
          keyExtractor={() => 'tickets-list'}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchTickets({ isManual: true })}
              tintColor="#6366F1"
              colors={['#6366F1']}
            />
          }
          renderItem={() => (
            <View style={{ gap: 16 }}>
              {/* Error State Card (Defect 6 Fix: Never disguised as empty wallet) */}
              {fetchError && (
                <View style={styles.errorBannerCard}>
                  <AlertTriangle size={24} color="#EF4444" />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.errorBannerTitle}>Không thể tải danh sách vé</Text>
                    <Text style={styles.errorBannerMsg}>{fetchError}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.errorRetryBtn}
                    onPress={() => fetchTickets({ isManual: true })}
                  >
                    <RefreshCw size={14} color="#FFFFFF" />
                    <Text style={styles.errorRetryText}>Thử lại</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Safe Offline Pass Banner (Workstream B §5.5) */}
              {isOffline && (
                <View style={styles.offlineBanner}>
                  <AlertTriangle size={20} color="#B45309" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.offlineBannerTitle}>
                      Thông tin vé đã lưu — Chưa xác minh trạng thái trực tuyến
                    </Text>
                    <Text style={styles.offlineBannerSubtitle}>
                      Đang ở chế độ xem ngoại tuyến. Vui lòng kết nối mạng để cập nhật trạng thái mới nhất.
                    </Text>
                    {lastSyncedAt && (
                      <Text style={styles.offlineSyncText}>
                        Đồng bộ lần cuối: {formatDateWithTimezone(lastSyncedAt)}
                      </Text>
                    )}
                  </View>
                </View>
              )}

              {/* Tab 1: UPCOMING (Sắp tới) */}
              {activeTab === 'UPCOMING' && !fetchError && (
                <>
                  {/* Pending Orders requiring payment */}
                  {filteredUpcomingItems.pendingOrders.map(renderPendingOrder)}

                  {/* Upcoming Ticket Groups (Single or Multi-ticket Carousel) */}
                  {filteredUpcomingItems.groups.map(renderOrderGroup)}

                  {/* Empty state for upcoming (Only shown when request succeeded with 0 items) */}
                  {upcomingCount === 0 && (
                    <View style={styles.emptyContainer}>
                      <View style={styles.emptyIconCircle}>
                        <TicketIcon size={36} color="#6366F1" />
                      </View>
                      <Text style={styles.emptyTitle}>
                        {normalizedQuery ? 'Không tìm thấy vé phù hợp' : 'Chưa có vé sắp diễn ra'}
                      </Text>
                      <Text style={styles.emptySubtitle}>
                        {normalizedQuery
                          ? 'Thử tìm với tên sự kiện, mã vé hoặc loại vé khác.'
                          : 'Bạn chưa đăng ký sự kiện nào sắp tới. Hãy khám phá và mua vé ngay!'}
                      </Text>
                      {!normalizedQuery && (
                        <TouchableOpacity
                          style={styles.exploreBtn}
                          onPress={() => router.push('/(tabs)')}
                        >
                          <Sparkles size={16} color="#FFFFFF" />
                          <Text style={styles.exploreBtnText}>Khám phá sự kiện</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </>
              )}

              {/* Tab 2: HISTORY (Lịch sử) */}
              {activeTab === 'HISTORY' && !fetchError && (
                <>
                  {filteredHistoryItems.groups.map(renderOrderGroup)}

                  {/* Empty state for history */}
                  {historyCount === 0 && (
                    <View style={styles.emptyContainer}>
                      <View style={styles.emptyIconCircle}>
                        <Clock size={36} color="#94A3B8" />
                      </View>
                      <Text style={styles.emptyTitle}>
                        {normalizedQuery ? 'Không tìm thấy vé phù hợp' : 'Chưa có lịch sử vé'}
                      </Text>
                      <Text style={styles.emptySubtitle}>
                        {normalizedQuery
                          ? 'Thử tìm với tên sự kiện, mã vé hoặc loại vé khác.'
                          : 'Các vé đã tham dự, check-in hoặc đã hủy sẽ được lưu trữ tại đây.'}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>
          )}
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: '#F8FAFC',
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
  },
  clearSearchBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBarContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginTop: 12,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 8,
  },
  tabButtonActive: {
    backgroundColor: '#4F46E5',
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  tabButtonTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  tabCounter: {
    backgroundColor: '#CBD5E1',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  tabCounterActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  tabCounterText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  tabCounterTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  centerLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
  },
  loadingText: {
    fontSize: 14,
    color: '#64748B',
  },
  errorBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  errorBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
  },
  errorBannerMsg: {
    fontSize: 12,
    color: '#991B1B',
    lineHeight: 16,
  },
  errorRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  errorRetryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  offlineBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
    lineHeight: 18,
  },
  offlineBannerSubtitle: {
    fontSize: 12,
    color: '#B45309',
    lineHeight: 16,
    marginTop: 2,
  },
  offlineSyncText: {
    fontSize: 11,
    color: '#78350F',
    marginTop: 4,
    fontStyle: 'italic',
  },
  carouselContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  carouselHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  carouselTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  carouselOrderText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4F46E5',
    flex: 1,
  },
  carouselCountBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  carouselCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  carouselPageIndicator: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 6,
  },
  stubCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  stubCardUsed: {
    opacity: 0.65,
  },
  stubTopPart: {
    padding: 16,
    gap: 8,
  },
  stubHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  badgeBase: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeActive: {
    backgroundColor: '#ECFDF5',
  },
  badgeTextActive: {
    color: '#059669',
  },
  badgeUsed: {
    backgroundColor: '#F1F5F9',
  },
  badgeTextUsed: {
    color: '#64748B',
  },
  badgePending: {
    backgroundColor: '#FFFBEB',
  },
  badgeTextPending: {
    color: '#D97706',
  },
  badgeIssuing: {
    backgroundColor: '#EEF2FF',
  },
  badgeTextIssuing: {
    color: '#4F46E5',
  },
  badgeCancelled: {
    backgroundColor: '#FEF2F2',
  },
  badgeTextCancelled: {
    color: '#DC2626',
  },
  badgeRefunded: {
    backgroundColor: '#FAF5FF',
  },
  badgeTextRefunded: {
    color: '#9333EA',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  tierPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4F46E5',
  },
  stubEventTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 22,
  },
  stubMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stubMetaText: {
    fontSize: 12,
    color: '#64748B',
    flex: 1,
  },
  perforationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 18,
    overflow: 'hidden',
  },
  perforationNotchLeft: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
    marginLeft: -9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  perforationNotchRight: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F8FAFC',
    marginRight: -9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  perforationDashedLine: {
    flex: 1,
    height: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
  },
  stubBottomPart: {
    padding: 16,
    paddingTop: 8,
    gap: 12,
  },
  stubInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  stubFieldLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
  },
  stubFieldValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  stubCodeValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4F46E5',
    fontFamily: 'monospace',
    marginTop: 2,
  },
  stubActionRow: {
    marginTop: 2,
  },
  qrButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 10,
    gap: 8,
  },
  qrButtonUsed: {
    backgroundColor: '#94A3B8',
  },
  qrButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pendingOrderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F59E0B',
    padding: 16,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  pendingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pendingPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: '#D97706',
  },
  pendingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 22,
  },
  pendingNote: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
    marginTop: 2,
  },
  pendingBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  cancelOrderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 6,
  },
  cancelOrderBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  continuePayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D97706',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  continuePayBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  exploreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 14,
    gap: 8,
    marginTop: 8,
  },
  exploreBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
