/**
 * VietQR PayOS Checkout Screen (Milestone 3)
 * Renders QR SVG, copy-to-clipboard banking details, deep-link banking launcher,
 * advisory countdown timer, and unified background-aware controlled polling with backoff.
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
  Alert,
  AppState,
  Linking,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Copy,
  Check,
  Clock,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  XCircle,
  Building2,
} from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { bookingService } from '../../services/bookingService';
import { HttpError } from '../../services/apiClient';
import { mapRegistrationToUIOrder } from '../../services/adapters/orderAdapter';
import { PaymentAuthorizationResponse } from '../../types/backendDtos';
import { UIOrder } from '../../types/domain';
import { copyToClipboard } from '../../utils/idempotency';
import { formatPrice } from '../../utils/eventHelpers';

const VIETQR_PRO_FRAME = require('../../../assets/payos/VietQRPro.jpg');
const VIETQR_LOGO = require('../../../assets/payos/logovietQR.png');

const BANK_BIN_MAP: Record<string, { code: string; shortName: string; fullName: string }> = {
  '970422': { code: 'MB', shortName: 'MBBank', fullName: 'Ngân hàng TMCP Quân đội (MB)' },
  '970436': { code: 'VCB', shortName: 'Vietcombank', fullName: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
  '970407': { code: 'TCB', shortName: 'Techcombank', fullName: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  '970418': { code: 'BIDV', shortName: 'BIDV', fullName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  '970415': { code: 'ICB', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công thương Việt Nam' },
  '970405': { code: 'VBA', shortName: 'Agribank', fullName: 'Ngân hàng NN & PTNT Việt Nam' },
  '970432': { code: 'VPB', shortName: 'VPBank', fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  '970416': { code: 'ACB', shortName: 'ACB', fullName: 'Ngân hàng TMCP Á Châu' },
  '970423': { code: 'TPB', shortName: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong' },
  '970403': { code: 'STB', shortName: 'Sacombank', fullName: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
  '970437': { code: 'HDB', shortName: 'HDBank', fullName: 'Ngân hàng TMCP Phát triển TP.HCM' },
  '970441': { code: 'VIB', shortName: 'VIB', fullName: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  '970443': { code: 'SHB', shortName: 'SHB', fullName: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  '970426': { code: 'MSB', shortName: 'MSB', fullName: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
  '970448': { code: 'OCB', shortName: 'OCB', fullName: 'Ngân hàng TMCP Phương Đông' },
};

function resolveBankInfo(bin?: string): { code: string; shortName: string; fullName: string } {
  const normalized = bin ? String(bin).trim() : '';
  if (!normalized) {
    return {
      code: '',
      shortName: 'Ngân hàng thụ hưởng',
      fullName: 'Hệ thống chuyển khoản nhanh Napas 247',
    };
  }
  return (
    BANK_BIN_MAP[normalized] || {
      code: '',
      shortName: `Ngân hàng (BIN: ${normalized})`,
      fullName: 'Chuyển khoản nhanh VietQR Napas 247',
    }
  );
}

export default function CheckoutScreen() {
  const router = useRouter();
  const { orderId, eventId, seatInfo } = useLocalSearchParams<{
    orderId: string;
    eventId?: string;
    seatInfo?: string;
  }>();

  const [order, setOrder] = useState<UIOrder | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [bankLogoError, setBankLogoError] = useState(false);
  const [bankFrameLogoError, setBankFrameLogoError] = useState(false);

  // Unified coordinator state and lifecycle refs
  const appStateRef = useRef(AppState.currentState);
  const isMountedRef = useRef<boolean>(true);
  const isTerminatedRef = useRef<boolean>(false);
  const isReconcilingModeRef = useRef<boolean>(false);
  const isCheckingRef = useRef<boolean>(false);
  const consecutiveErrorsRef = useRef<number>(0);
  const nextAllowedCheckAtRef = useRef<number>(0);
  const expiresAtRef = useRef<number | null>(null);
  const pollingAttemptsRef = useRef<number>(0);
  const pollingStartTimeRef = useRef<number>(Date.now());
  const pollingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const scheduleNextPollRef = useRef<(delayMs?: number) => void>(() => {});

  // Initial order and payment-link loading
  const loadOrderAndPayment = useCallback(async () => {
    if (!orderId || !isMountedRef.current) return;
    setLoading(true);
    setError(null);
    try {
      const [regDetail, paymentAuth] = await Promise.all([
        bookingService.getRegistrationDetail(orderId),
        bookingService.getPaymentLink(orderId).catch(() => null),
      ]);

      if (!isMountedRef.current) return;

      const uiOrder = mapRegistrationToUIOrder(regDetail, paymentAuth);
      setOrder(uiOrder);
      setPaymentUrl(paymentAuth?.paymentUrl || regDetail.paymentUrl);

      // If already paid or issuing tickets, navigate to result immediately
      const isPaidAuth = paymentAuth?.status === 'PAID' || paymentAuth?.status === 'SUCCEEDED';
      const isOrderConfirmed = uiOrder.status === 'PAID' || uiOrder.status === 'ISSUING_TICKETS';
      if (isOrderConfirmed || isPaidAuth) {
        isTerminatedRef.current = true;
        router.replace({
          pathname: '/booking/result',
          params: {
            orderId,
            ...(seatInfo ? { seatInfo } : {}),
            ...(!isOrderConfirmed ? { paidDetected: '1' } : {}),
          },
        });
        return;
      }

      if (uiOrder.paymentInfo?.expiresAtTimestamp) {
        expiresAtRef.current = uiOrder.paymentInfo.expiresAtTimestamp;
        const diffSec = Math.max(
          0,
          Math.floor((uiOrder.paymentInfo.expiresAtTimestamp - Date.now()) / 1000)
        );
        setRemainingSeconds(diffSec);
      }
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin thanh toán.');
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [orderId, router, seatInfo]);

  useEffect(() => {
    isMountedRef.current = true;
    loadOrderAndPayment();
    return () => {
      isMountedRef.current = false;
      isTerminatedRef.current = true;
      if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [loadOrderAndPayment]);

  // Unified status checker coordinator (handles normal polling, resume, and manual check)
  const executeStatusCheck = useCallback(
    async (options: { isManual?: boolean; isResume?: boolean } = {}) => {
      if (!orderId || !isMountedRef.current || isTerminatedRef.current) return;
      if (isCheckingRef.current) return; // Prevent any request overlap!

      // Strictly enforce Retry-After cooldown: block resume and manual checks before nextAllowedCheckAt
      if (Date.now() < nextAllowedCheckAtRef.current) {
        if (options.isManual) {
          const remainingSec = Math.ceil((nextAllowedCheckAtRef.current - Date.now()) / 1000);
          Alert.alert(
            'Vui lòng chờ',
            `Hệ thống đang xử lý nhiều giao dịch. Vui lòng thử lại sau ${remainingSec} giây.`
          );
        }
        // In active polling mode, ensure timer fires when nextAllowedCheckAt is reached
        if (!isReconcilingModeRef.current && !isTerminatedRef.current) {
          const remainingDelay = Math.max(1000, nextAllowedCheckAtRef.current - Date.now());
          scheduleNextPollRef.current(remainingDelay);
        }
        return;
      }

      isCheckingRef.current = true;
      if (options.isManual) {
        setIsReconciling(true);
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        pollingAttemptsRef.current += 1;
        const currentAttempt = pollingAttemptsRef.current;

        // Inspect PayOS status periodically (every 2nd check, or on manual check, or on app resume)
        // so payment settles immediately even if webhooks are delayed or unreachable (matches Web CheckoutPage)
        let payAuthInspect: PaymentAuthorizationResponse | null = null;
        if ((currentAttempt >= 2 && currentAttempt % 2 === 0) || options.isManual || options.isResume) {
          try {
            payAuthInspect = await bookingService.getPaymentLink(orderId, controller.signal);
            const payStatus = payAuthInspect?.status?.toUpperCase();
            if (payStatus === 'NEEDS_REVIEW' || payStatus === 'AMOUNT_MISMATCH') {
              setIsReconciling(true);
            }
          } catch {
            // Ignore transient inspect errors and continue checking registration detail
          }
        }

        const regDetail = await bookingService.getRegistrationDetail(orderId, controller.signal);

        if (!isMountedRef.current || isTerminatedRef.current) return;

        // Reset backoff and cooldown on successful response
        consecutiveErrorsRef.current = 0;
        nextAllowedCheckAtRef.current = 0;

        // Decoupled from countdown state: evaluate reconciliation strictly via ref & wall-clock
        const isExpired = expiresAtRef.current ? Date.now() >= expiresAtRef.current : false;
        const mustReconcile = isReconcilingModeRef.current || isExpired;
        const updatedOrder = mapRegistrationToUIOrder(regDetail, payAuthInspect, {
          isReconciliationRequired: mustReconcile,
        });

        // Lock out expired payment info so expired QR is not displayed
        if (mustReconcile) {
          setOrder({
            ...updatedOrder,
            paymentInfo: undefined,
          });
        } else {
          setOrder((prev) => ({
            ...updatedOrder,
            paymentInfo: prev?.paymentInfo || updatedOrder.paymentInfo,
          }));
        }

        // Terminal status transitions (matches web CheckoutPage settlement)
        const isPaidViaInspect =
          payAuthInspect?.status === 'PAID' || payAuthInspect?.status === 'SUCCEEDED';
        const isOrderConfirmed =
          updatedOrder.status === 'PAID' || updatedOrder.status === 'ISSUING_TICKETS';
        if (isOrderConfirmed || isPaidViaInspect) {
          isTerminatedRef.current = true;
          if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
          router.replace({
            pathname: '/booking/result',
            params: {
              orderId,
              ...(seatInfo ? { seatInfo } : {}),
              ...(!isOrderConfirmed ? { paidDetected: '1' } : {}),
            },
          });
          return;
        }
        if (updatedOrder.status === 'CANCELLED' || updatedOrder.status === 'REFUNDED') {
          isTerminatedRef.current = true;
          if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
          router.replace({ pathname: '/booking/result', params: { orderId } });
          return;
        }
      } catch (err: unknown) {
        if (!isMountedRef.current || isTerminatedRef.current) return;
        if (err instanceof Error && err.name === 'AbortError') return;

        // Issue 4 Fix: Strictly honor 429 Retry-After header directive from server
        if (
          err instanceof HttpError &&
          err.status === 429 &&
          typeof err.retryAfterSeconds === 'number' &&
          err.retryAfterSeconds > 0
        ) {
          nextAllowedCheckAtRef.current = Date.now() + err.retryAfterSeconds * 1000;
        } else {
          // Exponential backoff on other errors (2.5s -> 3.75s -> 5.6s -> max 15s)
          consecutiveErrorsRef.current += 1;
        }
      } finally {
        isCheckingRef.current = false;
        if (options.isManual && isMountedRef.current) {
          setIsReconciling(false);
        }

        // Strictly verify mounted & not terminated before scheduling next poll!
        if (
          isMountedRef.current &&
          !isTerminatedRef.current &&
          !isReconcilingModeRef.current
        ) {
          let nextDelay: number;
          if (nextAllowedCheckAtRef.current > Date.now()) {
            nextDelay = nextAllowedCheckAtRef.current - Date.now();
          } else {
            const backoffFactor = Math.pow(1.5, Math.min(consecutiveErrorsRef.current, 4));
            nextDelay = Math.min(15000, Math.round(2500 * backoffFactor));
          }
          scheduleNextPollRef.current(nextDelay);
        }
      }
    },
    // Decoupled from remainingSeconds: strictly depends on [orderId, router, seatInfo]
    [orderId, router, seatInfo]
  );

  // Handle timer expiry: enter reconciliation mode and halt continuous polling
  const handleExpiryReconciliation = useCallback(async () => {
    if (!orderId || !isMountedRef.current || isTerminatedRef.current) return;

    // Issue 2 Fix: Halt continuous polling & lock out expired payment info IMMEDIATELY
    isReconcilingModeRef.current = true;
    if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);

    // Immediately clear expired payment info and display reconciliation UI before network call
    setOrder((prev) =>
      prev
        ? {
            ...prev,
            status: 'AWAITING_RECONCILIATION',
            paymentInfo: undefined,
          }
        : null
    );

    await executeStatusCheck({ isManual: true });
  }, [orderId, executeStatusCheck]);

  // Schedule next poll helper
  const scheduleNextPoll = useCallback(
    (delayMs = 2500) => {
      if (!isMountedRef.current || isTerminatedRef.current || isReconcilingModeRef.current) return;
      if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);

      pollingTimeoutRef.current = setTimeout(async () => {
        if (!isMountedRef.current || isTerminatedRef.current || isReconcilingModeRef.current) return;

        // Cap polling at 5 minutes elapsed (300,000ms) or 120 attempts
        const elapsedMs = Date.now() - pollingStartTimeRef.current;
        if (elapsedMs >= 300_000 || pollingAttemptsRef.current >= 120) {
          handleExpiryReconciliation();
          return;
        }

        // Pause polling network requests when app is backgrounded
        if (appStateRef.current !== 'active') {
          scheduleNextPoll(1000);
          return;
        }

        await executeStatusCheck();
      }, delayMs);
    },
    [executeStatusCheck, handleExpiryReconciliation]
  );

  // Keep scheduleNextPollRef up-to-date
  scheduleNextPollRef.current = scheduleNextPoll;

  // Advisory countdown timer (1s interval)
  useEffect(() => {
    const expiresAt = order?.paymentInfo?.expiresAtTimestamp;
    if (!expiresAt) return;

    expiresAtRef.current = expiresAt;

    const timer = setInterval(() => {
      const diffSec = Math.max(
        0,
        Math.floor((expiresAt - Date.now()) / 1000)
      );
      setRemainingSeconds(diffSec);

      if (diffSec <= 0) {
        clearInterval(timer);
        handleExpiryReconciliation();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [order?.paymentInfo?.expiresAtTimestamp, handleExpiryReconciliation]);

  // Main polling lifecycle with AppState listener
  useEffect(() => {
    if (loading || isTerminatedRef.current || !orderId) return;

    pollingStartTimeRef.current = Date.now();

    // AppState lifecycle listener (Issue 3 Fix: single check on resume when in reconciliation mode)
    const appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
      appStateRef.current = nextAppState;
      if (nextAppState === 'active' && isMountedRef.current) {
        if (isReconcilingModeRef.current) {
          // In reconciliation mode: check once upon resume, then wait for manual action
          executeStatusCheck({ isManual: true, isResume: true });
        } else {
          // In active polling mode: immediate check on resume
          executeStatusCheck({ isResume: true });
        }
      }
    });

    scheduleNextPoll(2500);

    return () => {
      appStateSubscription.remove();
      if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
    };
  }, [loading, orderId, scheduleNextPoll, executeStatusCheck]);

  const handleCopy = async (field: string, text: string) => {
    const success = await copyToClipboard(text);
    if (success) {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    }
  };

  // Issue 6 Fix: Open PayOS checkout in an in-app browser so closing it returns to CheckoutScreen & triggers check
  const handleOpenBankingApp = async () => {
    if (paymentUrl) {
      try {
        await WebBrowser.openBrowserAsync(paymentUrl, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
          dismissButtonStyle: 'done',
        });
        if (isMountedRef.current && !isTerminatedRef.current) {
          void executeStatusCheck({ isResume: true });
        }
        return;
      } catch {
        try {
          const canOpen = await Linking.canOpenURL(paymentUrl);
          if (canOpen) {
            await Linking.openURL(paymentUrl);
            return;
          }
        } catch {}
      }
    }

    const vietQrScheme = ['vietqr', '://'].join('');
    try {
      const canOpen = await Linking.canOpenURL(vietQrScheme);
      if (canOpen) {
        await Linking.openURL(vietQrScheme);
        return;
      }
    } catch {}

    // Fallback: Copy transfer description and inform attendee
    if (order?.paymentInfo?.description) {
      await copyToClipboard(order.paymentInfo.description);
    }
    Alert.alert(
      'Mở ứng dụng Ngân hàng',
      'Đã sao chép nội dung chuyển khoản. Vui lòng mở ứng dụng ngân hàng của bạn và chọn Quét mã QR hoặc Chuyển khoản nhanh để hoàn tất.',
      [{ text: 'Đã hiểu' }]
    );
  };

  // Issue 4 Fix: Only terminate polling if cancel API succeeds
  const handleCancelOrder = () => {
    if (!orderId || !eventId || cancelling) return;

    Alert.alert(
      'Hủy giao dịch',
      'Bạn có chắc chắn muốn hủy đơn hàng này không? Chỗ giữ vé của bạn sẽ được giải phóng.',
      [
        { text: 'Tiếp tục thanh toán', style: 'cancel' },
        {
          text: 'Hủy đơn',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              await bookingService.cancelRegistration(eventId, orderId);
              isTerminatedRef.current = true;
              if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
              router.back();
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Không thể hủy đơn hàng.';
              Alert.alert('Lỗi', msg);
              setCancelling(false);
              // Polling was NOT terminated and continues safely!
            }
          },
        },
      ]
    );
  };

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <View style={styles.centerScreen}>
        <ActivityIndicator size="large" color="#6366F1" />
        <Text style={styles.loadingText}>Đang tạo mã VietQR PayOS...</Text>
      </View>
    );
  }

  const isAwaitingRecon = order?.status === 'AWAITING_RECONCILIATION';

  // Issue 3 Fix: Do NOT display fatal error screen if status is AWAITING_RECONCILIATION!
  if (error || !order || (!order.paymentInfo && !isAwaitingRecon)) {
    return (
      <View style={styles.centerScreen}>
        <AlertTriangle size={42} color="#EF4444" />
        <Text style={styles.errorTitle}>Không thể khởi tạo thanh toán</Text>
        <Text style={styles.errorText}>
          {error || 'Thông tin thanh toán ngân hàng chưa hoàn tất hoặc đã hết hạn.'}
        </Text>
        <TouchableOpacity style={styles.retryBtn} onPress={loadOrderAndPayment}>
          <Text style={styles.retryBtnText}>Thử lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const paymentInfo = order.paymentInfo;
  const bankInfo = resolveBankInfo(paymentInfo?.bin);
  const bankLogoBase = ['https', 'img.bankhub.dev'].join('://');
  const bankLogoUrl = bankInfo.code
    ? `${bankLogoBase}/rounded/${bankInfo.shortName.toLowerCase().replace(/\s/g, '_')}.png`
    : null;
  const bankFrameLogoUrl = bankInfo.code
    ? `${bankLogoBase}/${bankInfo.code.toUpperCase()}.png`
    : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleCancelOrder}
          disabled={cancelling}
          activeOpacity={0.7}
        >
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>Thanh toán</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {order.eventTitle}{seatInfo ? ` • ${seatInfo}` : ''}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.cancelLink}
          onPress={handleCancelOrder}
          disabled={cancelling}
        >
          <XCircle size={18} color="#64748B" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Advisory Countdown Banner */}
        <View style={[styles.timerBanner, remainingSeconds < 300 && styles.timerBannerUrgent]}>
          <Clock size={18} color={remainingSeconds < 300 ? '#EF4444' : '#F59E0B'} />
          <View style={styles.timerTextBox}>
            <Text style={styles.timerLabel}>Thời gian giữ vé:</Text>
            <Text
              style={[
                styles.timerValue,
                remainingSeconds < 300 && styles.timerValueUrgent,
              ]}
            >
              {remainingSeconds > 0 ? formatCountdown(remainingSeconds) : '00:00 (Hết hạn)'}
            </Text>
          </View>
        </View>

        {/* Status: Awaiting Reconciliation Alert */}
        {isAwaitingRecon && (
          <View style={styles.reconCard}>
            <AlertTriangle size={20} color="#F59E0B" />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.reconTitle}>Đang đối soát giao dịch</Text>
              <Text style={styles.reconText}>
                Thời gian giữ vé tạm thời đã kết thúc. Nếu bạn đã chuyển khoản, hệ thống đang đối soát với ngân hàng để cấp vé.
              </Text>
            </View>
            <TouchableOpacity
              style={styles.checkAgainBtn}
              onPress={() => executeStatusCheck({ isManual: true })}
              disabled={isReconciling}
            >
              {isReconciling ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <RefreshCw size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* VietQR PRO Frame Card (Matches Web CheckoutPage) */}
        {paymentInfo && !isAwaitingRecon && (
          <View style={styles.qrCard}>
            <View style={styles.vietQrFrame}>
              <Image
                source={VIETQR_PRO_FRAME}
                style={styles.vietQrFrameBg}
                resizeMode="contain"
              />
              <View style={styles.vietQrCenterOverlay}>
                <View style={styles.vietQrBox}>
                  <QRCode
                    value={paymentInfo.qrPayload}
                    size={182}
                    ecl="H"
                    backgroundColor="#FFFFFF"
                    color="#0F172A"
                  />
                  <Image
                    source={VIETQR_LOGO}
                    style={styles.vietQrCenterLogo}
                    resizeMode="contain"
                  />
                </View>
              </View>
              {bankFrameLogoUrl && !bankFrameLogoError && (
                <View style={styles.vietQrBankFooter}>
                  <Image
                    source={{ uri: bankFrameLogoUrl }}
                    style={styles.vietQrBankFooterImg}
                    resizeMode="contain"
                    onError={() => setBankFrameLogoError(true)}
                  />
                </View>
              )}
            </View>
            <Text style={styles.qrInstruction}>
              Mở ứng dụng Ngân hàng hoặc Ví điện tử để quét mã VietQR PayOS
            </Text>
          </View>
        )}

        {/* Transfer Details Card (Shown when paymentInfo exists and not expired) */}
        {paymentInfo && !isAwaitingRecon && (
          <View style={styles.detailsCard}>
            <Text style={styles.cardHeading}>Thông tin chuyển khoản thủ công</Text>

            {/* Account Number */}
            <View style={styles.infoRow}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Số tài khoản thụ hưởng</Text>
                <Text style={styles.infoValue}>{paymentInfo.accountNumber}</Text>
              </View>
              <TouchableOpacity
                style={styles.copyBtn}
                onPress={() => handleCopy('accountNumber', paymentInfo.accountNumber)}
                accessibilityLabel="Sao chép số tài khoản"
              >
                {copiedField === 'accountNumber' ? (
                  <Check size={16} color="#10B981" />
                ) : (
                  <Copy size={16} color="#4F46E5" />
                )}
              </TouchableOpacity>
            </View>

            {/* Account Name */}
            <View style={styles.infoRow}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Tên chủ tài khoản</Text>
                <Text style={styles.infoValue}>{paymentInfo.accountName}</Text>
              </View>
            </View>

            {/* Bank */}
            <View style={styles.infoRow}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Ngân hàng thụ hưởng</Text>
                <View style={styles.bankValueRow}>
                  {bankLogoUrl && !bankLogoError ? (
                    <Image
                      source={{ uri: bankLogoUrl }}
                      style={styles.bankLogo}
                      resizeMode="cover"
                      onError={() => setBankLogoError(true)}
                    />
                  ) : (
                    <View style={styles.bankLogoFallback}>
                      <Building2 size={15} color="#4F46E5" />
                    </View>
                  )}
                  <Text style={[styles.infoValue, styles.bankValueText]}>
                    {bankInfo.shortName}
                    <Text style={styles.bankFullName}> — {bankInfo.fullName}</Text>
                  </Text>
                </View>
              </View>
            </View>

            {/* Amount */}
            <View style={styles.infoRow}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Số tiền chính xác</Text>
                <Text style={styles.infoAmount}>{formatPrice(paymentInfo.amount)}</Text>
              </View>
            </View>

            {/* Transfer Description */}
            <View style={[styles.infoRow, styles.descriptionRow]}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>Nội dung chuyển khoản (bắt buộc)</Text>
                <Text style={styles.descriptionValue}>{paymentInfo.description}</Text>
              </View>
              <TouchableOpacity
                style={styles.copyBtn}
                onPress={() => handleCopy('description', paymentInfo.description)}
                accessibilityLabel="Sao chép nội dung chuyển khoản"
              >
                {copiedField === 'description' ? (
                  <Check size={16} color="#10B981" />
                ) : (
                  <Copy size={16} color="#4F46E5" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Security Assurance */}
        <View style={styles.securityNotice}>
          <ShieldCheck size={18} color="#10B981" />
          <Text style={styles.securityText}>
            Giao dịch mã hóa chuẩn VietQR NAPAS 247 qua cổng thanh toán PayOS đối tác chính thức.
          </Text>
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {paymentInfo && !isAwaitingRecon && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.openBankBtn}
            onPress={handleOpenBankingApp}
            activeOpacity={0.8}
          >
            <ExternalLink size={18} color="#FFFFFF" />
            <Text style={styles.openBankBtnText}>Mở App Ngân hàng</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  centerScreen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    color: '#64748B',
    fontSize: 14,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 8,
  },
  errorText: {
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 12,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  backButton: {
    padding: 6,
  },
  headerTitleBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  cancelLink: {
    padding: 6,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 90,
    gap: 16,
  },
  timerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  timerBannerUrgent: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  timerTextBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timerLabel: {
    color: '#B45309',
    fontSize: 13,
  },
  timerValue: {
    color: '#D97706',
    fontSize: 15,
    fontWeight: '800',
  },
  timerValueUrgent: {
    color: '#DC2626',
  },
  reconCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 14,
    gap: 12,
  },
  reconTitle: {
    color: '#92400E',
    fontSize: 14,
    fontWeight: '700',
  },
  reconText: {
    color: '#B45309',
    fontSize: 12,
    lineHeight: 18,
  },
  checkAgainBtn: {
    backgroundColor: '#D97706',
    padding: 8,
    borderRadius: 8,
  },
  qrCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  vietQrFrame: {
    width: 280,
    height: 280,
    position: 'relative',
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  vietQrFrameBg: {
    width: '100%',
    height: '100%',
  },
  vietQrCenterOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vietQrBox: {
    width: '65%',
    height: '65%',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  vietQrCenterLogo: {
    position: 'absolute',
    width: '20%',
    height: '20%',
  },
  vietQrBankFooter: {
    position: 'absolute',
    bottom: '1%',
    right: '23%',
    height: '10%',
    width: 64,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  vietQrBankFooterImg: {
    width: '100%',
    height: '100%',
  },
  qrInstruction: {
    color: '#0F172A',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 16,
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  descriptionRow: {
    backgroundColor: '#FFFBEB',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  infoCol: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    fontSize: 11,
    color: '#64748B',
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  bankValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  bankValueText: {
    flex: 1,
  },
  bankLogo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bankLogoFallback: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  bankFullName: {
    fontSize: 13,
    fontWeight: '400',
    color: '#475569',
  },
  infoAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
  },
  descriptionValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#D97706',
    letterSpacing: 0.5,
  },
  copyBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  securityNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  securityText: {
    flex: 1,
    color: '#065F46',
    fontSize: 12,
    lineHeight: 16,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  openBankBtn: {
    backgroundColor: '#4F46E5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    gap: 8,
  },
  openBankBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
