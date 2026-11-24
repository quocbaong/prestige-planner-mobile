/**
 * Organizer QR Check-in Scanner Screen (M5, M6, M7)
 * Scans attendee dynamic QR codes with CameraView, submits to POST /tickets/check-in,
 * displays result state with audio/haptic feedback, refreshes header counter, and blocks offline.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  RefreshCw,
  Settings,
  WifiOff,
  XCircle,
} from 'lucide-react-native';
import { useAuth } from '../../../src/features/auth/useAuth';
import { checkinService, isNetworkFailure } from '../../../src/features/checkin/checkinService';
import {
  mapResult,
  shouldIgnore,
  type LastScan,
  type ScanMappedResult,
  type ScanResultTone,
} from '../../../src/features/checkin/scanLogic';
import type { TicketMetrics } from '../../../src/features/checkin/types';

const AUTO_RETURN_MS = 2_000;

const VIBRATION_PATTERNS: Record<ScanResultTone, number | number[]> = {
  green: 80,
  yellow: [0, 80, 80, 80],
  red: [0, 220, 80, 220],
};

export default function OrganizerScanScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const router = useRouter();
  const { isOffline: apiClientOffline } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();

  const [metrics, setMetrics] = useState<TicketMetrics | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(apiClientOffline);
  const [submitting, setSubmitting] = useState(false);
  const [scanResult, setScanResult] = useState<ScanMappedResult | null>(null);

  const lockedRef = useRef(false);
  const lastScanRef = useRef<LastScan | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playersRef = useRef<Partial<Record<ScanResultTone, AudioPlayer>>>({});

  // Sync apiClient offline signal
  useEffect(() => {
    if (apiClientOffline) {
      setIsOffline(true);
    }
  }, [apiClientOffline]);

  // Preload check-in feedback sounds once per screen and release on unmount
  useEffect(() => {
    const loaded: Partial<Record<ScanResultTone, AudioPlayer>> = {};
    try {
      loaded.green = createAudioPlayer(require('../../../assets/sounds/checkin-ok.wav'));
    } catch {}
    try {
      loaded.yellow = createAudioPlayer(require('../../../assets/sounds/checkin-warn.wav'));
    } catch {}
    try {
      loaded.red = createAudioPlayer(require('../../../assets/sounds/checkin-error.wav'));
    } catch {}
    playersRef.current = loaded;

    return () => {
      if (returnTimerRef.current) {
        clearTimeout(returnTimerRef.current);
      }
      for (const player of Object.values(playersRef.current)) {
        try {
          player?.remove();
        } catch {}
      }
      playersRef.current = {};
    };
  }, []);

  const loadMetrics = useCallback(async () => {
    if (!eventId) return;
    try {
      const data = await checkinService.getEventTicketMetrics(eventId);
      setMetrics(data);
      setIsOffline(false);
    } catch (error: unknown) {
      if (isNetworkFailure(error)) {
        setIsOffline(true);
      }
    }
  }, [eventId]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const playFeedback = useCallback((tone: ScanResultTone) => {
    try {
      Vibration.vibrate(VIBRATION_PATTERNS[tone]);
    } catch {}

    try {
      const player = playersRef.current[tone];
      if (player) {
        void Promise.resolve(player.seekTo(0))
          .then(() => {
            player.play();
          })
          .catch(() => {});
      }
    } catch {}
  }, []);

  const showResultAndScheduleReturn = useCallback(
    (mapped: ScanMappedResult) => {
      if (returnTimerRef.current) {
        clearTimeout(returnTimerRef.current);
      }
      setScanResult(mapped);
      playFeedback(mapped.tone);

      returnTimerRef.current = setTimeout(() => {
        setScanResult(null);
        lockedRef.current = false;
      }, AUTO_RETURN_MS);
    },
    [playFeedback]
  );

  const handleBarcodeScanned = useCallback(
    async (scanningResult: BarcodeScanningResult) => {
      if (!eventId || isOffline) return;

      const data = scanningResult.data ?? '';
      const nowMs = Date.now();
      if (shouldIgnore(data, lastScanRef.current, nowMs, lockedRef.current)) {
        return;
      }

      lockedRef.current = true;
      lastScanRef.current = { data, atMs: nowMs };
      setSubmitting(true);

      try {
        const res = await checkinService.submit({ eventId, token: data });
        const mapped = mapResult(res);
        showResultAndScheduleReturn(mapped);
        void loadMetrics();
      } catch (error: unknown) {
        if (isNetworkFailure(error)) {
          setIsOffline(true);
          lockedRef.current = false;
        } else {
          const mapped = mapResult(error);
          showResultAndScheduleReturn(mapped);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [eventId, isOffline, loadMetrics, showResultAndScheduleReturn]
  );

  const checkedInCount = metrics?.checkedInTickets ?? 0;
  const totalCount = metrics ? metrics.activeTickets + metrics.checkedInTickets : 0;
  const counterText = metrics ? `Đã vào ${checkedInCount} / ${totalCount}` : 'Đã vào — / —';

  const renderResultCard = () => {
    if (!scanResult) return null;

    const cardToneStyle =
      scanResult.tone === 'green'
        ? styles.resultCardGreen
        : scanResult.tone === 'yellow'
          ? styles.resultCardYellow
          : styles.resultCardRed;

    const titleToneStyle =
      scanResult.tone === 'green'
        ? styles.resultTitleGreen
        : scanResult.tone === 'yellow'
          ? styles.resultTitleYellow
          : styles.resultTitleRed;

    const IconComponent =
      scanResult.tone === 'green'
        ? CheckCircle2
        : scanResult.tone === 'yellow'
          ? AlertTriangle
          : XCircle;

    const iconColor =
      scanResult.tone === 'green'
        ? '#059669'
        : scanResult.tone === 'yellow'
          ? '#D97706'
          : '#DC2626';

    return (
      <View style={styles.resultOverlay} pointerEvents="box-none">
        <View style={[styles.resultCard, cardToneStyle]}>
          <IconComponent size={40} color={iconColor} />
          <Text style={[styles.resultTitle, titleToneStyle]}>{scanResult.title}</Text>
          {scanResult.detail ? <Text style={styles.resultDetail}>{scanResult.detail}</Text> : null}
        </View>
      </View>
    );
  };

  const renderBody = () => {
    if (isOffline) {
      return (
        <View style={styles.centerContainer}>
          <WifiOff size={44} color="#DC2626" />
          <Text style={styles.offlineBannerTitle}>Mất kết nối – không thể soát vé</Text>
          <Text style={styles.centerSubtitle}>
            Cần kết nối mạng để xác thực mã QR trực tiếp với máy chủ.
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={loadMetrics}
            accessibilityRole="button"
            accessibilityLabel="Thử lại"
          >
            <RefreshCw size={16} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.centerSubtitle}>Đang kiểm tra quyền camera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.centerContainer}>
          <Camera size={44} color="#4F46E5" />
          <Text style={styles.permissionTitle}>Cần quyền truy cập camera</Text>
          <Text style={styles.centerSubtitle}>
            Prestige Planner cần dùng camera để quét mã QR trên vé của người tham dự khi soát vé.
          </Text>
          {permission.canAskAgain !== false ? (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => void requestPermission()}
              accessibilityRole="button"
              accessibilityLabel="Cấp quyền camera"
            >
              <Text style={styles.primaryButtonText}>Cấp quyền camera</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => void Linking.openSettings()}
            accessibilityRole="button"
            accessibilityLabel="Mở cài đặt"
          >
            <Settings size={16} color="#0F172A" />
            <Text style={styles.secondaryButtonText}>Mở cài đặt</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.cameraContainer}>
        <CameraView
          style={StyleSheet.absoluteFillObject}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={scanResult ? undefined : handleBarcodeScanned}
        />

        <View style={styles.viewfinderOverlay} pointerEvents="none">
          <View style={styles.viewfinderFrame} />
          <Text style={styles.scanHint}>Đưa mã QR vé vào khung hình để soát vé</Text>
        </View>

        {submitting && !scanResult ? (
          <View style={styles.submittingBadge}>
            <ActivityIndicator size="small" color="#FFFFFF" />
            <Text style={styles.submittingText}>Đang kiểm tra vé...</Text>
          </View>
        ) : null}

        {renderResultCard()}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Quét vé</Text>
        <View style={styles.counterPill}>
          <Text style={styles.counterText}>{counterText}</Text>
        </View>
      </View>

      {renderBody()}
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
    paddingHorizontal: 16,
    paddingVertical: 12,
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
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  counterPill: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  counterText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4F46E5',
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#000000',
  },
  viewfinderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  viewfinderFrame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'transparent',
  },
  scanHint: {
    marginTop: 20,
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  submittingBadge: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  submittingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  resultOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  resultCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 2,
    gap: 10,
  },
  resultCardGreen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#059669',
  },
  resultCardYellow: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
  },
  resultCardRed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#DC2626',
  },
  resultTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  resultTitleGreen: {
    color: '#065F46',
  },
  resultTitleYellow: {
    color: '#92400E',
  },
  resultTitleRed: {
    color: '#991B1B',
  },
  resultDetail: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1E293B',
    textAlign: 'center',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  offlineBannerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#DC2626',
    textAlign: 'center',
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  centerSubtitle: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryButton: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
});
