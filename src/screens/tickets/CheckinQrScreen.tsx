/**
 * Check-in QR Screen (Milestone 4)
 * Displays high-contrast QR code for entrance check-in scanning.
 * 
 * Strict Verification & Security Rules:
 * - Verifies ticket ownership and status from ticketService / secure storage
 * - Never renders QR for CANCELLED, REFUNDED, PENDING, or unverified tickets
 * - Never falls back to ticketCode or id as QR token
 * - Release 2 Dynamic QR: Requires online connection; clears token and stops countdown on expiry
 * - Safe Offline Pass: Mandatory yellow banner, receipts snapshot only if dynamic
 * - Hardware Brightness: Automatically increases brightness to max (1.0) and restores on exit
 * - Used Watermark: Dims QR and overlays bold "ĐÃ CHECK-IN" stamp
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Share,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCw,
  Sun,
  Share2,
  Calendar,
  MapPin,
  User,
  XCircle,
  RefreshCw,
} from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { ticketService } from '../../services/ticketService';
import { chatSocket } from '../../services/chatSocket';
import { useAuth } from '../../features/auth/useAuth';
import { formatDateWithTimezone } from '../../utils/eventHelpers';
import { copyToClipboard } from '../../utils/idempotency';
import { activateMaxBrightness, BrightnessController } from '../../utils/screenBrightness';
import { activateScreenCaptureProtection, ScreenCaptureController } from '../../utils/screenCapture';
import { isDynamicQrSupported } from '../../config/capabilities';
import { TicketStub } from '../../types/domain';
import {
  applyTicketCheckedInEvent,
  computeRefreshDelayMs,
  computeResumeRefreshSchedule,
  formatCheckedInLabel,
  isNetworkFailureError,
  mapDynamicQrError,
  OFFLINE_RETRY_DELAY_MS,
  STALE_QR_GRACE_MS,
  resolveEffectiveQrPayload,
  TicketCheckedInSocketEvent,
} from './checkinQrState';

export default function CheckinQrScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{
    id: string;
    ticketCode?: string;
    ticketTypeName?: string;
    eventTitle?: string;
    eventDate?: string;
    eventVenue?: string;
    attendeeName?: string;
    isDynamic?: string;
    isOffline?: string;
    lastSyncedAt?: string;
  }>();

  const ticketId = params.id;

  const [verifiedTicket, setVerifiedTicket] = useState<TicketStub | null>(null);
  const [verifying, setVerifying] = useState<boolean>(true);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(false);

  // Dynamic QR state (never persisted to AsyncStorage or SecureStore)
  const [dynamicQrPayload, setDynamicQrPayload] = useState<string | null>(null);
  const [dynamicTtl, setDynamicTtl] = useState<number | null>(null);
  const [remainingTtl, setRemainingTtl] = useState<number>(0);
  const [isDynamicExpired, setIsDynamicExpired] = useState<boolean>(false);
  const [refreshingDynamic, setRefreshingDynamic] = useState<boolean>(false);
  const [checkedInAt, setCheckedInAt] = useState<string | undefined>(undefined);

  const [highContrastMode, setHighContrastMode] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const refreshTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const brightnessCtrlRef = useRef<BrightnessController | null>(null);
  const screenCaptureCtrlRef = useRef<ScreenCaptureController | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const expiresAtRef = useRef<number | null>(null);
  const isOfflineRef = useRef<boolean>(false);

  const clearScheduledRefresh = useCallback(() => {
    if (refreshTimeoutRef.current) {
      clearTimeout(refreshTimeoutRef.current);
      refreshTimeoutRef.current = null;
    }
  }, []);

  const scheduleRefresh = useCallback(
    (delayMs: number, task: () => void) => {
      clearScheduledRefresh();
      refreshTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          task();
        }
      }, delayMs);
    },
    [clearScheduledRefresh]
  );

  // Hardware Screen Brightness Automation (Guaranteed restore even on early unmount)
  useEffect(() => {
    isMountedRef.current = true;
    let didUnmount = false;

    activateMaxBrightness()
      .then((ctrl) => {
        if (didUnmount) {
          // Screen closed before activation completed: restore brightness immediately!
          ctrl.restore();
          return;
        }
        brightnessCtrlRef.current = ctrl;
      })
      .catch(() => {});

    activateScreenCaptureProtection()
      .then((ctrl) => {
        if (didUnmount) {
          ctrl.restore();
          return;
        }
        screenCaptureCtrlRef.current = ctrl;
      })
      .catch(() => {});

    return () => {
      didUnmount = true;
      isMountedRef.current = false;
      if (brightnessCtrlRef.current) {
        brightnessCtrlRef.current.restore();
        brightnessCtrlRef.current = null;
      }
      if (screenCaptureCtrlRef.current) {
        screenCaptureCtrlRef.current.restore();
        screenCaptureCtrlRef.current = null;
      }
      if (refreshTimeoutRef.current) {
        clearTimeout(refreshTimeoutRef.current);
      }
    };
  }, []);

  // 1. Verify Ticket Ownership & Status against Backend (Safe Offline Fallback)
  const verifyTicket = useCallback(async () => {
    if (!ticketId) {
      setVerificationError('Mã định danh vé không hợp lệ.');
      setVerifying(false);
      return;
    }

    setVerifying(true);
    setVerificationError(null);

    try {
      const result = await ticketService.verifyTicketOnline(ticketId);

      if (!isMountedRef.current) return;

      isOfflineRef.current = result.isOffline;
      setIsOffline(result.isOffline);

      if (result.error) {
        setVerificationError(result.error);
        setVerifiedTicket(null);
      } else if (result.ticket) {
        setVerifiedTicket(result.ticket);
      } else {
        setVerificationError('Không tìm thấy thông tin vé hoặc bạn không có quyền truy cập vé này.');
        setVerifiedTicket(null);
      }
    } catch {
      if (isMountedRef.current) {
        setVerificationError('Lỗi kiểm tra tính xác thực của vé.');
      }
    } finally {
      if (isMountedRef.current) {
        setVerifying(false);
      }
    }
  }, [ticketId]);

  useEffect(() => {
    verifyTicket();
  }, [verifyTicket]);

  // Release 2 Dynamic QR is enabled when capability is active and ticket is ACTIVE & online
  const isDynamicCapable = isDynamicQrSupported();
  const isTicketActive = verifiedTicket?.status === 'ACTIVE';

  // 2. Fetch / Refresh Release 2 Dynamic QR Payload with Server-Dictated Expiry
  const fetchDynamicQr = useCallback(async () => {
    if (!ticketId || !isMountedRef.current) return;

    setRefreshingDynamic(true);
    setIsDynamicExpired(false);

    try {
      const response = await ticketService.getDynamicQr(ticketId);
      if (!isMountedRef.current) return;

      const schedule =
        response && response.payload
          ? computeRefreshDelayMs(response.expiresAt, response.ttlSeconds)
          : null;

      if (response && response.payload && schedule) {
        isOfflineRef.current = false;
        setIsOffline(false);
        expiresAtRef.current = schedule.expiresAtMs;
        setDynamicQrPayload(response.payload);
        setDynamicTtl(schedule.ttlSec);
        setRemainingTtl(schedule.ttlSec);

        scheduleRefresh(schedule.delayMs, fetchDynamicQr);
      } else {
        // Clear credential on invalid or expired response
        isOfflineRef.current = false;
        setIsOffline(false);
        expiresAtRef.current = null;
        setDynamicQrPayload(null);
        setIsDynamicExpired(true);
      }
    } catch (error: unknown) {
      if (!isMountedRef.current) return;
      expiresAtRef.current = null;
      setDynamicQrPayload(null);

      if (isNetworkFailureError(error)) {
        isOfflineRef.current = true;
        setIsOffline(true);
        setIsDynamicExpired(false);
        scheduleRefresh(OFFLINE_RETRY_DELAY_MS, fetchDynamicQr);
        return;
      }

      isOfflineRef.current = false;
      setIsOffline(false);

      const resolution = mapDynamicQrError(error);
      if (resolution.stopRefreshing) {
        clearScheduledRefresh();
      }

      if (resolution.kind === 'ALREADY_CHECKED_IN') {
        setCheckedInAt(resolution.checkedInAt);
        setVerifiedTicket((prev) => (prev ? { ...prev, status: 'USED' } : prev));
        return;
      }

      if (
        resolution.kind === 'TRANSFERRED' ||
        resolution.kind === 'NOT_VALID' ||
        resolution.kind === 'FORBIDDEN'
      ) {
        setVerificationError(resolution.message);
        setVerifiedTicket(null);
        return;
      }

      // Transient server error: clear payload and mark expired; manual retry can recover
      setIsDynamicExpired(true);
    } finally {
      if (isMountedRef.current) {
        setRefreshingDynamic(false);
      }
    }
  }, [ticketId, clearScheduledRefresh, scheduleRefresh]);

  // Initial fetch for Dynamic QR (ACTIVE tickets when capability is enabled)
  useEffect(() => {
    if (isDynamicCapable && isTicketActive) {
      if (isOfflineRef.current) {
        expiresAtRef.current = null;
        setDynamicQrPayload(null);
        scheduleRefresh(OFFLINE_RETRY_DELAY_MS, fetchDynamicQr);
      } else {
        fetchDynamicQr();
      }
    } else {
      clearScheduledRefresh();
      expiresAtRef.current = null;
      setDynamicQrPayload(null);
    }
    return () => {
      clearScheduledRefresh();
    };
  }, [isDynamicCapable, isTicketActive, fetchDynamicQr, clearScheduledRefresh, scheduleRefresh]);

  // Subscribe to real-time ticket:checked-in socket event while mounted (R3)
  useEffect(() => {
    const userId = user?.id;
    if (!userId || !ticketId) return;

    const releaseSocket = chatSocket.acquire(userId);
    const unsubscribe = chatSocket.on(
      'ticket:checked-in',
      (eventPayload: TicketCheckedInSocketEvent) => {
        if (!isMountedRef.current) return;
        if (!eventPayload || eventPayload.ticketId !== ticketId) return;

        clearScheduledRefresh();
        expiresAtRef.current = null;
        setDynamicQrPayload(null);
        setCheckedInAt(eventPayload.checkedInAt);
        setVerifiedTicket((prev) =>
          applyTicketCheckedInEvent(prev, ticketId, eventPayload).nextTicket
        );
      }
    );

    return () => {
      unsubscribe();
      releaseSocket();
    };
  }, [user?.id, ticketId, clearScheduledRefresh]);

  // Real-time countdown timer for Dynamic QR
  useEffect(() => {
    if (!dynamicTtl || isOffline || !isDynamicCapable || !isTicketActive) return;

    const interval = setInterval(() => {
      if (!expiresAtRef.current) return;

      const now = Date.now();
      const remaining = Math.max(0, Math.ceil((expiresAtRef.current - now) / 1000));
      setRemainingTtl(remaining);

      // At 0 the current code stays up: the scheduled fetch swaps in the next one a moment
      // later, and the server still accepts this one meanwhile. Only if no new code arrived
      // within the grace is it cleared, so a code the scanner would reject is never shown.
      // The interval keeps running (it idles while expiresAtRef is null) so the countdown
      // resumes even when the next code happens to carry the same ttl.
      if (now >= expiresAtRef.current + STALE_QR_GRACE_MS) {
        expiresAtRef.current = null;
        setDynamicQrPayload(null);
        setIsDynamicExpired(true);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [dynamicTtl, isOffline, isDynamicCapable, isTicketActive]);

  // Re-verify Dynamic QR expiry (or retry offline recovery) on AppState resume
  useEffect(() => {
    if (!isDynamicCapable || !isTicketActive) return;

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        if (isOfflineRef.current) {
          fetchDynamicQr();
          return;
        }
        const now = Date.now();
        const schedule = computeResumeRefreshSchedule(expiresAtRef.current, now);
        if (!schedule) {
          // Back from the background with a lapsed code: fetch the next one straight away and
          // show the loading state meanwhile, not the "expired" box.
          expiresAtRef.current = null;
          setDynamicQrPayload(null);
          setRemainingTtl(0);
          fetchDynamicQr();
        } else {
          setRemainingTtl(schedule.ttlSec);
          scheduleRefresh(schedule.delayMs, fetchDynamicQr);
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [isDynamicCapable, isTicketActive, fetchDynamicQr, scheduleRefresh]);

  const handleCopyCode = async () => {
    const code = verifiedTicket?.ticketCode || params.ticketCode;
    if (code) {
      const ok = await copyToClipboard(code);
      if (ok) {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    }
  };

  const handleShare = async () => {
    const eventTitle = verifiedTicket?.eventTitle || params.eventTitle || 'Prestige Planner';
    const code = verifiedTicket?.ticketCode || params.ticketCode || '';
    const name = verifiedTicket?.attendeeName || params.attendeeName || '';

    try {
      await Share.share({
        message: `Vé tham dự "${eventTitle}". Mã số vé: ${code}. Khách mời: ${name}.`,
        title: 'Mã vé tham dự sự kiện',
      });
    } catch {}
  };

  // Determine effective QR Payload to render (live PPQ1 payload only; never static/cached or offline)
  const isUsed = verifiedTicket?.status === 'USED';
  const isCancelled = verifiedTicket?.status === 'CANCELLED';
  const isRefunded = verifiedTicket?.status === 'REFUNDED';
  const isPending = verifiedTicket?.status === 'PENDING';

  const effectiveQrPayload = resolveEffectiveQrPayload({
    ticket: verifiedTicket,
    isOffline,
    dynamicPayload: dynamicQrPayload,
    isDynamicExpired,
  });

  return (
    <SafeAreaView style={[styles.safeArea, highContrastMode && styles.safeAreaWhite]}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={highContrastMode ? '#FFFFFF' : '#F8FAFC'}
      />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.circleBtn}
          onPress={() => router.back()}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          Mã QR Check-in
        </Text>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            style={styles.circleBtn}
            onPress={() => setHighContrastMode((prev) => !prev)}
            accessibilityLabel="Đổi độ tương phản màn hình"
          >
            <Sun size={18} color={highContrastMode ? '#D97706' : '#64748B'} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.circleBtn}
            onPress={handleShare}
            accessibilityLabel="Chia sẻ vé"
          >
            <Share2 size={18} color="#64748B" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Loading State during Verification */}
        {verifying && (
          <View style={styles.verifyCard}>
            <ActivityIndicator size="large" color="#6366F1" />
            <Text style={styles.verifyText}>Đang xác thực thông tin vé...</Text>
          </View>
        )}

        {/* Verification Error / Ineligible State */}
        {!verifying && verificationError && (
          <View style={styles.errorCard}>
            <AlertTriangle size={32} color="#EF4444" />
            <Text style={styles.errorTitle}>Không thể xuất mã QR</Text>
            <Text style={styles.errorMsg}>{verificationError}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={verifyTicket}>
              <Text style={styles.retryBtnText}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Ineligible Status: CANCELLED / REFUNDED / PENDING */}
        {!verifying && verifiedTicket && (isCancelled || isRefunded || isPending) && (
          <View style={styles.errorCard}>
            <XCircle size={32} color="#EF4444" />
            <Text style={styles.errorTitle}>
              {isCancelled && 'Vé đã bị hủy'}
              {isRefunded && 'Vé đã hoàn tiền'}
              {isPending && 'Vé đang chờ thanh toán'}
            </Text>
            <Text style={styles.errorMsg}>
              {isCancelled && 'Vé này đã bị hủy trên hệ thống và không còn hiệu lực vào cổng.'}
              {isRefunded && 'Giao dịch cho vé này đã được hoàn trả, không thể xuất mã check-in.'}
              {isPending && 'Vé đang chờ thanh toán. Vui lòng thanh toán để nhận mã check-in.'}
            </Text>
          </View>
        )}

        {/* Main QR Presentation Card */}
        {!verifying && verifiedTicket && !isCancelled && !isRefunded && !isPending && (
          <View style={[styles.qrCard, highContrastMode && styles.qrCardBorder]}>
            {/* Header */}
            <View style={styles.cardHeaderBox}>
              <Text style={styles.eventTitleText} numberOfLines={2}>
                {verifiedTicket.eventTitle}
              </Text>
              <View style={styles.tierPill}>
                <Text style={styles.tierPillText}>{verifiedTicket.ticketTypeName}</Text>
              </View>
            </View>

            {/* Offline: the notice takes the QR's place; never a stale code (D5) */}
            {isOffline && (
              <View style={styles.dynamicOfflineNotice}>
                <AlertTriangle size={24} color="#F59E0B" />
                <Text style={styles.dynamicOfflineTitle}>Cần kết nối mạng cho Dynamic QR</Text>
                <Text style={styles.dynamicOfflineText}>
                  Mã QR check-in không khả dụng khi thiết bị ngoại tuyến. Vui lòng bật dữ liệu di động hoặc kết nối Wi-Fi để hiển thị mã QR.
                </Text>
                {isDynamicCapable && isTicketActive && (
                  <TouchableOpacity
                    style={styles.offlineRetryBtn}
                    onPress={fetchDynamicQr}
                    disabled={refreshingDynamic}
                  >
                    {refreshingDynamic ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <RefreshCw size={16} color="#FFFFFF" />
                        <Text style={styles.refreshDynamicBtnText}>Làm mới mã QR</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* QR Container (hidden when offline: receipt only, D5) */}
            {!isOffline && (
              <View style={styles.qrContainerWrapper}>
                {isUsed ? (
                  <View style={styles.watermarkBadge}>
                    <CheckCircle2 size={28} color="#EF4444" />
                    <Text style={styles.watermarkText}>ĐÃ CHECK-IN</Text>
                    <Text style={styles.watermarkSub}>{formatCheckedInLabel(checkedInAt)}</Text>
                  </View>
                ) : effectiveQrPayload ? (
                  <View style={styles.qrContainer}>
                    <QRCode
                      value={effectiveQrPayload}
                      size={230}
                      backgroundColor="#FFFFFF"
                      color="#0F172A"
                    />
                  </View>
                ) : isDynamicExpired ? (
                  <View style={styles.qrExpiredBox}>
                    <Clock size={36} color="#EF4444" />
                    <Text style={styles.qrExpiredTitle}>Mã QR đã hết hạn</Text>
                    <Text style={styles.qrExpiredSub}>Vui lòng bấm nút bên dưới để tạo mã mới</Text>
                    <TouchableOpacity
                      style={styles.refreshDynamicBtn}
                      onPress={fetchDynamicQr}
                      disabled={refreshingDynamic}
                    >
                      {refreshingDynamic ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <RefreshCw size={16} color="#FFFFFF" />
                          <Text style={styles.refreshDynamicBtnText}>Làm mới mã QR</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : refreshingDynamic ? (
                  <View style={styles.qrLoadingBox}>
                    <ActivityIndicator size="large" color="#6366F1" />
                    <Text style={styles.qrLoadingText}>Đang tạo Dynamic QR bảo mật...</Text>
                  </View>
                ) : (
                  <View style={styles.qrEmptyBox}>
                    <AlertTriangle size={32} color="#94A3B8" />
                    <Text style={styles.qrEmptyText}>Không có mã check-in khả dụng</Text>
                  </View>
                )}
              </View>
            )}

            {/* Dynamic QR Expiry / Refresh Indicator */}
            {isDynamicCapable && !isOffline && !isUsed && effectiveQrPayload && (
              <View style={styles.dynamicRow}>
                {refreshingDynamic ? (
                  <ActivityIndicator size="small" color="#6366F1" />
                ) : (
                  <RotateCw size={14} color="#10B981" />
                )}
                <Text style={styles.dynamicText}>
                  {refreshingDynamic || remainingTtl <= 0
                    ? 'Đang đổi mã QR...'
                    : `Mã QR tự động đổi sau ${remainingTtl}s`}
                </Text>
              </View>
            )}

            {/* Ticket Code Row */}
            <View style={styles.codeRow}>
              <Text style={styles.codeLabel}>Mã số vé:</Text>
              <TouchableOpacity style={styles.codeBadge} onPress={handleCopyCode}>
                <Text style={styles.codeValue}>{verifiedTicket.ticketCode}</Text>
                {copiedCode && <Text style={styles.copyHint}>Đã sao chép!</Text>}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Ticket Details & Rules */}
        {!verifying && verifiedTicket && (
          <View style={styles.detailsBox}>
            <Text style={styles.detailsHeading}>Thông tin người tham dự</Text>

            <View style={styles.detailItem}>
              <User size={16} color="#818CF8" />
              <View style={styles.detailCol}>
                <Text style={styles.detailLabel}>Họ và tên</Text>
                <Text style={styles.detailValue}>{verifiedTicket.attendeeName}</Text>
              </View>
            </View>

            <View style={styles.detailItem}>
              <Calendar size={16} color="#818CF8" />
              <View style={styles.detailCol}>
                <Text style={styles.detailLabel}>Thời gian diễn ra</Text>
                <Text style={styles.detailValue}>
                  {formatDateWithTimezone(verifiedTicket.eventDate)}
                </Text>
              </View>
            </View>

            <View style={styles.detailItem}>
              <MapPin size={16} color="#818CF8" />
              <View style={styles.detailCol}>
                <Text style={styles.detailLabel}>Địa điểm tổ chức</Text>
                <Text style={styles.detailValue}>{verifiedTicket.eventVenue}</Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  safeAreaWhite: {
    backgroundColor: '#FFFFFF',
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
  headerTitleDark: {
    color: '#0F172A',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnDark: {
    backgroundColor: '#F1F5F9',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
    alignItems: 'center',
  },
  verifyCard: {
    padding: 32,
    alignItems: 'center',
    gap: 12,
  },
  verifyText: {
    fontSize: 14,
    color: '#94A3B8',
  },
  errorCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    gap: 10,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#DC2626',
    textAlign: 'center',
  },
  errorMsg: {
    fontSize: 13,
    color: '#991B1B',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 8,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  dynamicOfflineNotice: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    gap: 8,
  },
  dynamicOfflineTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#D97706',
  },
  dynamicOfflineText: {
    fontSize: 12,
    color: '#B45309',
    textAlign: 'center',
    lineHeight: 18,
  },
  offlineRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D97706',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
    marginTop: 4,
  },
  qrCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  qrCardBorder: {
    borderWidth: 2,
    borderColor: '#CBD5E1',
  },
  cardHeaderBox: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  eventTitleText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    gap: 6,
  },
  tierPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4F46E5',
  },
  qrContainerWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    minHeight: 260,
    width: '100%',
  },
  qrContainer: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qrContainerUsed: {
    opacity: 0.25,
  },
  qrExpiredBox: {
    width: 250,
    height: 250,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 10,
  },
  qrExpiredTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#EF4444',
  },
  qrExpiredSub: {
    fontSize: 11,
    color: '#991B1B',
    textAlign: 'center',
  },
  refreshDynamicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EF4444',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
    marginTop: 4,
  },
  refreshDynamicBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  qrLoadingBox: {
    width: 250,
    height: 250,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  qrLoadingText: {
    fontSize: 12,
    color: '#64748B',
  },
  qrEmptyBox: {
    width: 250,
    height: 250,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  qrEmptyText: {
    fontSize: 13,
    color: '#94A3B8',
  },
  watermarkOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  watermarkBadge: {
    backgroundColor: '#FEF2F2',
    borderWidth: 2,
    borderColor: '#EF4444',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 4,
    transform: [{ rotate: '-12deg' }],
  },
  watermarkText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#EF4444',
    letterSpacing: 1.5,
  },
  watermarkSub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
  },
  dynamicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  dynamicText: {
    fontSize: 12,
    color: '#15803D',
    fontWeight: '600',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  codeLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  codeBadge: {
    alignItems: 'flex-end',
  },
  codeValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    fontFamily: 'monospace',
  },
  copyHint: {
    fontSize: 10,
    color: '#6366F1',
    fontWeight: '600',
    marginTop: 2,
  },
  detailsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  detailsHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  detailCol: {
    flex: 1,
    gap: 2,
  },
  detailLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '600',
  },
});
