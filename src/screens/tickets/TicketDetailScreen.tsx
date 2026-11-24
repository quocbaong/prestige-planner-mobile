/**
 * Ticket Detail Screen (Milestone 4)
 * Displays verified ticket stub details, event info, and navigation to Check-in QR.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  FlatList,
  Dimensions,
  Share,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  QrCode,
  Share2,
  Calendar,
  MapPin,
  AlertTriangle,
  Info,
  XCircle,
  Send,
  Undo2,
  ShieldCheck,
  X,
  Bot,
  ArrowRight,
} from 'lucide-react-native';
import { formatDateWithTimezone } from '../../utils/eventHelpers';
import { copyToClipboard } from '../../utils/idempotency';
import { ticketService, TicketConflictError } from '../../services/ticketService';
import { HttpError } from '../../services/apiClient';
import { useAuth } from '../../features/auth/useAuth';
import { TicketStub, UITicketStatus } from '../../types/domain';
import { getAccountCache } from '../../services/storage/sessionStorage';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function parseOrderStubsParam(raw?: string): TicketStub[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s) => s && typeof s.ticketId === 'string') : [];
  } catch {
    return [];
  }
}

interface TransferredHolder {
  email?: string;
  name?: string;
}

function formatTransferLockedLocal(lockedFrom?: string): string {
  if (!lockedFrom) return 'Đã khoá chuyển nhượng';
  const date = new Date(lockedFrom);
  if (Number.isNaN(date.getTime())) return 'Đã khoá chuyển nhượng';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `Đã khoá chuyển nhượng từ ${hh}:${mm}`;
}

function mapTransferActionError(error: unknown): string {
  if (error instanceof TicketConflictError || error instanceof HttpError) {
    const code = error.code?.toUpperCase();
    const lockedFrom =
      error instanceof TicketConflictError
        ? error.lockedFrom
        : typeof error.body?.lockedFrom === 'string'
          ? error.body.lockedFrom
          : undefined;

    if (code === 'TRANSFER_LOCKED') {
      return formatTransferLockedLocal(lockedFrom);
    }
    if (error.status === 403) {
      return 'Bạn không phải chủ vé này';
    }
    if (error.status === 409) {
      return error.message || 'Không thể thực hiện thao tác này.';
    }
    return error.message || 'Không thể thực hiện thao tác này.';
  }
  return 'Không kết nối được máy chủ, thử lại sau';
}

function TicketDetailPage({
  initialStub,
  initialIsOffline,
}: {
  initialStub: TicketStub;
  initialIsOffline: boolean;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const ticketId = initialStub.ticketId;

  const [ticketStub, setTicketStub] = useState<TicketStub>(initialStub);
  const [isOffline, setIsOffline] = useState<boolean>(initialIsOffline);
  const [copiedCode, setCopiedCode] = useState(false);
  const [transferredTo, setTransferredTo] = useState<TransferredHolder | null>(null);
  const [transferModalVisible, setTransferModalVisible] = useState(false);
  const [transferEmail, setTransferEmail] = useState('');
  const [transferName, setTransferName] = useState('');
  const [transferError, setTransferError] = useState<string | null>(null);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);

  useEffect(() => {
    let active = true;
    if (!ticketId) return;

    ticketService.verifyTicketOnline(ticketId).then((result) => {
      if (!active || !result.ticket) return;
      setTicketStub(result.ticket);
      setIsOffline(result.isOffline);

      const stubWithHolder = result.ticket as TicketStub & {
        holderEmail?: string;
        holderName?: string;
      };
      const holderEmail = stubWithHolder.holderEmail?.trim();
      const currentUserEmail = user?.email?.trim();

      if (
        holderEmail &&
        currentUserEmail &&
        holderEmail.toLowerCase() !== currentUserEmail.toLowerCase()
      ) {
        setTransferredTo({
          email: holderEmail,
          name: stubWithHolder.holderName,
        });
        return;
      }

      if (!result.isOffline && result.ticket.status === 'ACTIVE') {
        ticketService.getDynamicQr(ticketId).catch((err: unknown) => {
          if (!active) return;
          const code =
            err instanceof TicketConflictError || err instanceof HttpError
              ? err.code?.toUpperCase()
              : undefined;
          if (code === 'TICKET_TRANSFERRED') {
            setTransferredTo({});
          }
        });
      }
    });

    return () => {
      active = false;
    };
  }, [ticketId, user?.email]);

  const eventTitle = ticketStub.eventTitle || 'Sự kiện Prestige Planner';
  const ticketCode = ticketStub.ticketCode || ticketId;
  const ticketTypeName = ticketStub.ticketTypeName || 'Hạng vé tiêu chuẩn';
  const eventDate = ticketStub.eventDate || '';
  const eventVenue = ticketStub.eventVenue || 'Đang cập nhật địa điểm';
  const attendeeName = ticketStub.attendeeName || 'Khách mời tham dự';

  const handleOpenTransferModal = () => {
    setTransferEmail('');
    setTransferName('');
    setTransferError(null);
    setTransferModalVisible(true);
  };

  const handleConfirmTransfer = async () => {
    if (isTransferring) return;
    const email = transferEmail.trim();
    if (!email) {
      setTransferError('Vui lòng nhập email người nhận vé.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setTransferError('Định dạng email không hợp lệ.');
      return;
    }

    setIsTransferring(true);
    setTransferError(null);
    try {
      const updated = await ticketService.transferTicket(ticketCode, {
        recipientEmail: email,
        recipientName: transferName.trim() || undefined,
        senderName: user?.fullName || attendeeName || undefined,
        eventTitle: eventTitle || undefined,
        venue: eventVenue || undefined,
        startDate: eventDate || undefined,
      });

      const resolvedEmail = updated.holderEmail || email;
      setTransferredTo({
        email: resolvedEmail,
        name: updated.holderName || transferName.trim() || undefined,
      });
      if (updated.status) {
        const nextStatus = updated.status.toUpperCase() as UITicketStatus;
        setTicketStub((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      }
      setTransferModalVisible(false);
      Alert.alert(
        'Chuyển vé thành công',
        `Đã gửi vé tới ${resolvedEmail}. Người nhận sẽ nhận email có link xem vé.`
      );
    } catch (err: unknown) {
      setTransferError(mapTransferActionError(err));
    } finally {
      setIsTransferring(false);
    }
  };

  const handleRevokeTransfer = () => {
    if (isRevoking) return;
    Alert.alert(
      'Thu hồi vé',
      'Bạn có chắc chắn muốn thu hồi vé này về máy của mình không? Mã QR của người nhận sẽ bị vô hiệu hóa.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Thu hồi',
          style: 'destructive',
          onPress: async () => {
            setIsRevoking(true);
            try {
              const updated = await ticketService.revokeTransfer(ticketCode);
              setTransferredTo(null);
              if (updated.status) {
                const nextStatus = updated.status.toUpperCase() as UITicketStatus;
                setTicketStub((prev) => (prev ? { ...prev, status: nextStatus } : prev));
              }
              Alert.alert('Thành công', 'Đã thu hồi vé về tài khoản của bạn.');
            } catch (err: unknown) {
              Alert.alert('Không thể thu hồi vé', mapTransferActionError(err));
            } finally {
              setIsRevoking(false);
            }
          },
        },
      ]
    );
  };

  // Read verified status (never blind default to ACTIVE)
  const rawStatus = ticketStub.status;
  const status: UITicketStatus = rawStatus ? (rawStatus.toUpperCase() as UITicketStatus) : 'PENDING';

  const isUsed = status === 'USED';
  const isCancelled = status === 'CANCELLED';
  const isRefunded = status === 'REFUNDED';
  const isPending = status === 'PENDING';

  const handleCopyCode = async () => {
    if (ticketCode) {
      const success = await copyToClipboard(ticketCode);
      if (success) {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    }
  };

  const handleOpenQr = () => {
    if (isCancelled || isRefunded || isPending) return;

    router.push({
      pathname: '/tickets/[id]/qr',
      params: {
        id: ticketId,
        ticketCode,
        ticketTypeName,
        eventTitle,
        eventDate,
        eventVenue,
        attendeeName,
      },
    });
  };

  // Status Badge Rendering with Safe Offline Pass Compliance
  const renderStatusBadge = () => {
    if (isOffline) {
      return (
        <View style={[styles.statusBadge, styles.statusBadgeOffline]}>
          <Text style={[styles.statusBadgeText, styles.statusTextOffline]}>
            ĐÃ LƯU NGOẠI TUYẾN
          </Text>
        </View>
      );
    }

    switch (status) {
      case 'ACTIVE':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeActive]}>
            <Text style={[styles.statusBadgeText, styles.statusTextActive]}>
              SẴN SÀNG CHECK-IN
            </Text>
          </View>
        );
      case 'USED':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeUsed]}>
            <Text style={[styles.statusBadgeText, styles.statusTextUsed]}>
              ĐÃ CHECK-IN
            </Text>
          </View>
        );
      case 'CANCELLED':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeCancelled]}>
            <Text style={[styles.statusBadgeText, styles.statusTextCancelled]}>
              ĐÃ HỦY
            </Text>
          </View>
        );
      case 'REFUNDED':
        return (
          <View style={[styles.statusBadge, styles.statusBadgeRefunded]}>
            <Text style={[styles.statusBadgeText, styles.statusTextRefunded]}>
              ĐÃ HOÀN TIỀN
            </Text>
          </View>
        );
      case 'PENDING':
      default:
        return (
          <View style={[styles.statusBadge, styles.statusBadgePending]}>
            <Text style={[styles.statusBadgeText, styles.statusTextPending]}>
              CHỜ THANH TOÁN
            </Text>
          </View>
        );
    }
  };

  return (
    <View style={{ width: SCREEN_WIDTH, flex: 1 }}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Offline Warning Banner (Safe Offline Pass §5.5) */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <AlertTriangle size={18} color="#B45309" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.offlineBannerTitle}>
                Thông tin vé đã lưu — Chưa xác minh trạng thái trực tuyến
              </Text>
              <Text style={styles.offlineBannerSubtitle}>
                Chế độ xem ngoại tuyến. Ban tổ chức sẽ đối soát tính hợp lệ tại cổng.
              </Text>
            </View>
          </View>
        )}

        {/* Artistic Ticket Stub */}
        <View style={styles.ticketCard}>
          {/* Top section: Event & Status */}
          <View style={styles.stubTop}>
            <View style={styles.statusBadgeRow}>
              {renderStatusBadge()}
              <View style={styles.tierTag}>
                <Text style={styles.tierTagText}>{ticketTypeName}</Text>
              </View>
            </View>

            <Text style={styles.eventTitle}>{eventTitle}</Text>

            <View style={styles.metaRow}>
              <Calendar size={15} color="#818CF8" />
              <Text style={styles.metaText}>
                {eventDate ? formatDateWithTimezone(eventDate) : 'Xem lịch trình'}
              </Text>
            </View>

            <View style={styles.metaRow}>
              <MapPin size={15} color="#818CF8" />
              <Text style={styles.metaText}>{eventVenue}</Text>
            </View>
          </View>

          {/* Perforated separator line */}
          <View style={styles.perforationBox}>
            <View style={styles.notchLeft} />
            <View style={styles.dashedLine} />
            <View style={styles.notchRight} />
          </View>

          {/* Bottom section: Attendee & Code */}
          <View style={styles.stubBottom}>
            <View style={styles.attendeeRow}>
              <View style={styles.infoCol}>
                <Text style={styles.fieldLabel}>Người tham dự</Text>
                <Text style={styles.fieldValue}>{attendeeName}</Text>
              </View>
              <View style={styles.infoColRight}>
                <Text style={styles.fieldLabel}>Mã vé</Text>
                <TouchableOpacity onPress={handleCopyCode}>
                  <Text style={styles.fieldCode}>{ticketCode}</Text>
                  {copiedCode && <Text style={styles.copyNotice}>Đã chép</Text>}
                </TouchableOpacity>
              </View>
            </View>

            {/* Ineligible Notice if cancelled or refunded */}
            {(isCancelled || isRefunded || isPending) && (
              <View style={styles.ineligibleBox}>
                <XCircle size={16} color="#EF4444" />
                <Text style={styles.ineligibleText}>
                  {isCancelled && 'Vé đã bị hủy. Không thể xuất mã check-in.'}
                  {isRefunded && 'Vé đã hoàn tiền. Không thể xuất mã check-in.'}
                  {isPending && 'Vé đang chờ thanh toán.'}
                </Text>
              </View>
            )}

            {/* Companion Assigned Banner */}
            {transferredTo && (
              <View style={styles.transferredCard}>
                <View style={styles.transferredHeader}>
                  <Send size={15} color="#7C3AED" />
                  <Text style={styles.transferredBadge}>MÃ QR ĐÃ CHUYỂN GIAO</Text>
                </View>
                {transferredTo.email ? (
                  <Text style={styles.transferredRecipient}>
                    Đã gửi cho: <Text style={styles.transferredEmail}>{transferredTo.email}</Text>
                    {transferredTo.name ? ` (${transferredTo.name})` : ''}
                  </Text>
                ) : (
                  <Text style={styles.transferredRecipient}>
                    Vé đã chuyển cho người khác
                  </Text>
                )}
                <Text style={styles.transferredNotice}>
                  Mã QR được bảo mật chỉ hiển thị trên thiết bị người nhận để chống quét đúp tại cổng.
                </Text>
                <View style={styles.transferredActions}>
                  <TouchableOpacity
                    style={[styles.revokeBtn, isRevoking && styles.btnDisabled]}
                    onPress={handleRevokeTransfer}
                    disabled={isRevoking}
                    activeOpacity={0.8}
                  >
                    <Undo2 size={14} color="#DC2626" />
                    <Text style={styles.revokeBtnText}>
                      {isRevoking ? 'Đang thu hồi...' : 'Thu hồi'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.ctaGroup}>
              {/* Transfer action button if active & not assigned & not used */}
              {!isCancelled && !isRefunded && !isPending && !isUsed && !transferredTo && (
                <TouchableOpacity
                  style={[styles.transferCtaBtn, isTransferring && styles.btnDisabled]}
                  onPress={handleOpenTransferModal}
                  disabled={isTransferring}
                  activeOpacity={0.85}
                >
                  <Send size={16} color="#4F46E5" />
                  <Text style={styles.transferCtaBtnText}>Chuyển vé này cho bạn bè</Text>
                </TouchableOpacity>
              )}

              {/* CTA: Open QR check-in */}
              {!isCancelled && !isRefunded && !isPending && !transferredTo && (
                <TouchableOpacity
                  style={[styles.qrCtaBtn, isUsed && styles.qrCtaBtnUsed]}
                  onPress={handleOpenQr}
                  activeOpacity={0.85}
                >
                  <QrCode size={20} color="#FFFFFF" />
                  <Text style={styles.qrCtaBtnText}>
                    {isUsed ? 'Xem lại mã QR đã quét' : 'Mở mã QR Check-in tại cổng'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Entry guidelines & instructions */}
        <View style={styles.guidelinesBox}>
          <View style={styles.guidelineHeader}>
            <Info size={16} color="#6366F1" />
            <Text style={styles.guidelineTitle}>Hướng dẫn check-in vào cửa</Text>
          </View>
          <Text style={styles.guidelineBody}>
            1. Vui lòng mở sẵn màn hình mã QR trước khi đến quầy soát vé.
          </Text>
          <Text style={styles.guidelineBody}>
            2. Mỗi mã QR chỉ có giá trị cho một người tham dự và sẽ tự động vô hiệu hóa sau khi check-in thành công.
          </Text>
          <Text style={styles.guidelineBody}>
            3. Trường hợp mất sóng mạng, ứng dụng vẫn hỗ trợ Safe Offline Pass với thông tin vé đã lưu trên thiết bị.
          </Text>
        </View>

        {/* AI Assistant Help for Ticket */}
        <TouchableOpacity
          style={styles.aiTicketHelpBtn}
          onPress={() => router.push('/ai/chat')}
          activeOpacity={0.85}
        >
          <View style={styles.aiTicketHelpLeft}>
            <Bot size={16} color="#7C3AED" />
            <Text style={styles.aiTicketHelpText}>Thắc mắc về vé? Hỏi trợ lý AI</Text>
          </View>
          <ArrowRight size={14} color="#7C3AED" />
        </TouchableOpacity>
      </ScrollView>

      {/* Companion Transfer Modal */}
      <Modal
        visible={transferModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isTransferring) setTransferModalVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconCircle}>
                <Send size={20} color="#4F46E5" />
              </View>
              <TouchableOpacity
                style={[styles.modalCloseBtn, isTransferring && styles.btnDisabled]}
                onPress={() => setTransferModalVisible(false)}
                disabled={isTransferring}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalTitle}>Chuyển vé cho bạn bè</Text>
            <Text style={styles.modalSubtitle}>
              Gán vé #{ticketCode} cho người thân hoặc bạn bè. Người nhận sẽ nhận được email có link xem vé an toàn.
            </Text>

            {transferError && (
              <View style={styles.transferErrorBox}>
                <AlertTriangle size={14} color="#DC2626" />
                <Text style={styles.transferErrorText}>{transferError}</Text>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email người nhận (*)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="friend@example.com"
                placeholderTextColor="#94A3B8"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={transferEmail}
                onChangeText={(text) => {
                  setTransferEmail(text);
                  setTransferError(null);
                }}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Họ và tên bạn bè (tùy chọn)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Nguyễn Văn A"
                placeholderTextColor="#94A3B8"
                value={transferName}
                onChangeText={setTransferName}
              />
            </View>

            <View style={styles.transferSecurityNote}>
              <ShieldCheck size={16} color="#4F46E5" />
              <Text style={styles.transferSecurityText}>
                Mã QR trên máy của bạn sẽ ẩn và chỉ hiển thị trên máy người nhận để chống quét trùng lặp tại cổng. Bạn có thể thu hồi bất cứ lúc nào.
              </Text>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalCancelBtn, isTransferring && styles.btnDisabled]}
                onPress={() => setTransferModalVisible(false)}
                disabled={isTransferring}
              >
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, isTransferring && styles.btnDisabled]}
                onPress={handleConfirmTransfer}
                disabled={isTransferring}
              >
                <Text style={styles.modalConfirmText}>
                  {isTransferring ? 'Đang gửi...' : 'Xác nhận chuyển vé'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function TicketDetailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{
    id: string;
    orderId?: string;
    ticketCode?: string;
    ticketTypeName?: string;
    eventTitle?: string;
    eventDate?: string;
    eventVenue?: string;
    attendeeName?: string;
    qrToken?: string;
    status?: string;
    isDynamic?: string;
    isOffline?: string;
    lastSyncedAt?: string;
    orderStubs?: string;
  }>();

  const fallbackStub: TicketStub = useMemo(
    () => ({
      ticketId: params.id || '',
      orderId: params.orderId || '',
      ticketCode: params.ticketCode || params.id || '',
      ticketTypeName: params.ticketTypeName || 'Hạng vé tiêu chuẩn',
      eventId: '',
      eventTitle: params.eventTitle || 'Sự kiện Prestige Planner',
      eventDate: params.eventDate || '',
      eventVenue: params.eventVenue || 'Đang cập nhật địa điểm',
      attendeeName: params.attendeeName || 'Khách mời tham dự',
      qrToken: params.qrToken || '',
      status: (params.status?.toUpperCase() as UITicketStatus) || 'PENDING',
      isDynamic: params.isDynamic === 'true',
      lastSyncedAt: params.lastSyncedAt || new Date().toISOString(),
      isOfflineSnapshot: params.isOffline === 'true',
    }),
    [params]
  );

  const initialStubs = useMemo(() => {
    const parsed = parseOrderStubsParam(params.orderStubs);
    if (parsed.length > 0) return parsed;
    return [fallbackStub];
  }, [params.orderStubs, fallbackStub]);

  const [ticketsList, setTicketsList] = useState<TicketStub[]>(initialStubs);

  const initialIndex = useMemo(() => {
    const idx = ticketsList.findIndex((s) => s.ticketId === params.id);
    return idx >= 0 ? idx : 0;
  }, [ticketsList, params.id]);

  const [activeIndex, setActiveIndex] = useState<number>(initialIndex);
  const flatListRef = useRef<FlatList<TicketStub> | null>(null);

  // Hydrate sibling tickets from account cache if orderStubs param wasn't supplied
  useEffect(() => {
    let active = true;
    if (initialStubs.length > 1 || !user?.id || !params.id) return;

    getAccountCache(user.id)
      .then((cache) => {
        if (!active || !cache?.ticketStubs?.length) return;
        const targetStub = cache.ticketStubs.find((s) => s.ticketId === params.id);
        const targetOrderId = params.orderId || targetStub?.orderId;
        if (!targetOrderId) return;
        const siblings = cache.ticketStubs.filter((s) => s.orderId === targetOrderId);
        if (siblings.length > 1) {
          setTicketsList(siblings);
          const idx = siblings.findIndex((s) => s.ticketId === params.id);
          if (idx >= 0) {
            setActiveIndex(idx);
            setTimeout(() => {
              flatListRef.current?.scrollToIndex({ index: idx, animated: false });
            }, 0);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [initialStubs.length, user?.id, params.id, params.orderId]);

  const activeTicket = ticketsList[activeIndex] || ticketsList[0] || fallbackStub;

  const handleShareActive = async () => {
    try {
      const details = [
        `Sự kiện: "${activeTicket.eventTitle}"`,
        activeTicket.eventDate ? `Thời gian: ${formatDateWithTimezone(activeTicket.eventDate)}` : null,
        activeTicket.eventVenue ? `Địa điểm: ${activeTicket.eventVenue}` : null,
      ]
        .filter(Boolean)
        .join(' • ');
      await Share.share({
        message: details,
        title: 'Thông tin sự kiện',
      });
    } catch {}
  };

  const goToIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(index, ticketsList.length - 1));
    setActiveIndex(clamped);
    flatListRef.current?.scrollToIndex({ index: clamped, animated: true });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chi tiết vé điện tử</Text>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleShareActive}
          accessibilityLabel="Chia sẻ vé"
        >
          <Share2 size={18} color="#64748B" />
        </TouchableOpacity>
      </View>

      {/* Multi-ticket Pager Bar */}
      {ticketsList.length > 1 && (
        <View style={styles.pagerBar}>
          <TouchableOpacity
            style={[styles.pagerArrowBtn, activeIndex === 0 && styles.pagerArrowDisabled]}
            onPress={() => goToIndex(activeIndex - 1)}
            disabled={activeIndex === 0}
            hitSlop={8}
            accessibilityLabel="Vé trước"
          >
            <ChevronLeft size={18} color={activeIndex === 0 ? '#CBD5E1' : '#4F46E5'} />
          </TouchableOpacity>

          <View style={styles.pagerCenter}>
            <Text style={styles.pagerCounterText}>
              Vé {activeIndex + 1} / {ticketsList.length}
            </Text>
            <View style={styles.pagerDots}>
              {ticketsList.map((s, idx) => (
                <View
                  key={s.ticketId}
                  style={[styles.pagerDot, idx === activeIndex && styles.pagerDotActive]}
                />
              ))}
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.pagerArrowBtn,
              activeIndex === ticketsList.length - 1 && styles.pagerArrowDisabled,
            ]}
            onPress={() => goToIndex(activeIndex + 1)}
            disabled={activeIndex === ticketsList.length - 1}
            hitSlop={8}
            accessibilityLabel="Vé tiếp theo"
          >
            <ChevronRight
              size={18}
              color={activeIndex === ticketsList.length - 1 ? '#CBD5E1' : '#4F46E5'}
            />
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        ref={flatListRef}
        data={ticketsList}
        keyExtractor={(item) => item.ticketId}
        horizontal
        pagingEnabled
        scrollEnabled={ticketsList.length > 1}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={initialIndex}
        getItemLayout={(_, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setActiveIndex(Math.max(0, Math.min(idx, ticketsList.length - 1)));
        }}
        renderItem={({ item }) => (
          <TicketDetailPage
            initialStub={item}
            initialIsOffline={params.isOffline === 'true'}
          />
        )}
      />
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pagerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#EEF2FF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E7FF',
  },
  pagerArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  pagerArrowDisabled: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  pagerCenter: {
    alignItems: 'center',
    gap: 5,
  },
  pagerCounterText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#312E81',
  },
  pagerDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  pagerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#C7D2FE',
  },
  pagerDotActive: {
    width: 14,
    backgroundColor: '#4F46E5',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
    alignItems: 'center',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    width: '100%',
  },
  offlineBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
    lineHeight: 18,
  },
  offlineBannerSubtitle: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  ticketCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    width: '100%',
    maxWidth: 360,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  stubTop: {
    padding: 24,
    gap: 12,
  },
  statusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeActive: {
    backgroundColor: '#ECFDF5',
  },
  statusBadgeUsed: {
    backgroundColor: '#F1F5F9',
  },
  statusBadgeCancelled: {
    backgroundColor: '#FEF2F2',
  },
  statusBadgeRefunded: {
    backgroundColor: '#FAF5FF',
  },
  statusBadgePending: {
    backgroundColor: '#FFFBEB',
  },
  statusBadgeOffline: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statusTextActive: {
    color: '#059669',
  },
  statusTextUsed: {
    color: '#64748B',
  },
  statusTextCancelled: {
    color: '#DC2626',
  },
  statusTextRefunded: {
    color: '#9333EA',
  },
  statusTextPending: {
    color: '#D97706',
  },
  statusTextOffline: {
    color: '#B45309',
  },
  tierTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  tierTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  eventTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 28,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    fontSize: 13,
    color: '#64748B',
    flex: 1,
  },
  perforationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    position: 'relative',
    overflow: 'hidden',
  },
  notchLeft: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    marginLeft: -12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notchRight: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    marginRight: -12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dashedLine: {
    flex: 1,
    height: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
  },
  stubBottom: {
    padding: 24,
    paddingTop: 16,
    gap: 16,
  },
  attendeeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  infoCol: {
    flex: 1,
    gap: 4,
  },
  infoColRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  fieldValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  fieldCode: {
    fontSize: 15,
    fontWeight: '800',
    color: '#4F46E5',
    fontFamily: 'monospace',
  },
  copyNotice: {
    fontSize: 10,
    color: '#4F46E5',
    fontWeight: '600',
    marginTop: 2,
  },
  ineligibleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 10,
    gap: 8,
  },
  ineligibleText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
    flex: 1,
  },
  qrCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
  },
  ctaGroup: {
    gap: 10,
  },
  qrCtaBtnUsed: {
    backgroundColor: '#94A3B8',
  },
  qrCtaBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  guidelinesBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  guidelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  guidelineTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  guidelineBody: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  aiTicketHelpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F5F3FF',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    width: '100%',
    maxWidth: 360,
    marginTop: 4,
  },
  aiTicketHelpLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiTicketHelpText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#7C3AED',
  },
  transferredCard: {
    backgroundColor: '#F5F3FF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 8,
  },
  transferredHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  transferredBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#7C3AED',
    letterSpacing: 0.5,
  },
  transferredRecipient: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E1B4B',
  },
  transferredEmail: {
    fontWeight: '800',
    color: '#6D28D9',
  },
  transferredNotice: {
    fontSize: 11,
    color: '#6B7280',
    lineHeight: 16,
  },
  transferredActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  revokeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 8,
    borderRadius: 10,
  },
  revokeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  transferCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 14,
    paddingVertical: 12,
    gap: 8,
  },
  transferCtaBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4F46E5',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  transferErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  transferErrorText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
    flex: 1,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
  },
  transferSecurityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  transferSecurityText: {
    flex: 1,
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  modalConfirmBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
  },
  modalConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
