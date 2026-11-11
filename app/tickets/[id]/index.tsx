/**
 * Ticket Detail Screen (Milestone 4)
 * Displays verified ticket stub details, event info, and navigation to Check-in QR.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Share,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  QrCode,
  Share2,
  Calendar,
  MapPin,
  Ticket as TicketIcon,
  AlertTriangle,
  Info,
  XCircle,
} from 'lucide-react-native';
import { formatDateWithTimezone } from '../../../src/utils/eventHelpers';
import { copyToClipboard } from '../../../src/utils/idempotency';
import { ticketService } from '../../../src/services/ticketService';
import { TicketStub, UITicketStatus } from '../../../src/types/domain';

export default function TicketDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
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
  }>();

  const ticketId = params.id;

  const [ticketStub, setTicketStub] = useState<TicketStub | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(params.isOffline === 'true');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (ticketId) {
      ticketService.verifyTicketOnline(ticketId).then((result) => {
        if (result.ticket) {
          setTicketStub(result.ticket);
          setIsOffline(result.isOffline);
        }
      });
    }
  }, [ticketId]);

  const eventTitle = params.eventTitle || ticketStub?.eventTitle || 'Sự kiện Prestige Planner';
  const ticketCode = params.ticketCode || ticketStub?.ticketCode || ticketId;
  const ticketTypeName = params.ticketTypeName || ticketStub?.ticketTypeName || 'Hạng vé tiêu chuẩn';
  const eventDate = params.eventDate || ticketStub?.eventDate || '';
  const eventVenue = params.eventVenue || ticketStub?.eventVenue || 'Đang cập nhật địa điểm';
  const attendeeName = params.attendeeName || ticketStub?.attendeeName || 'Khách mời tham dự';

  // Read verified status (never blind default to ACTIVE)
  const rawStatus = ticketStub?.status || params.status;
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

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Vé tham dự "${eventTitle}". Mã vé: ${ticketCode}. Hạng vé: ${ticketTypeName}. Khách mời: ${attendeeName}.`,
        title: 'Chi tiết vé tham dự sự kiện',
      });
    } catch {}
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
          onPress={handleShare}
          accessibilityLabel="Chia sẻ vé"
        >
          <Share2 size={18} color="#64748B" />
        </TouchableOpacity>
      </View>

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
                <TicketIcon size={12} color="#6366F1" />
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
                  <Text style={styles.copyNotice}>{copiedCode ? 'Đã chép' : 'Chép mã'}</Text>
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

            {/* CTA: Open QR check-in */}
            {!isCancelled && !isRefunded && !isPending && (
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
      </ScrollView>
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
});
