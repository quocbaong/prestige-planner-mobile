/**
 * VIP Invitation Deep Link Handler Screen (Milestone 6)
 * Handles universal links and scheme: prestigeplanner://invitations/[token]
 * Validates session cold start, displays prestigious VIP invitation card (Preview mode),
 * and allows attendee to explicitly confirm attendance without premature status change.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Crown,
  Sparkles,
  Calendar,
  Mail,
  CheckCircle2,
  AlertCircle,
  LogIn,
  Home,
  Compass,
} from 'lucide-react-native';
import { useAuth } from '../../src/features/auth/useAuth';
import { invitationService } from '../../src/services/invitationService';
import { InvitationResponse } from '../../src/types/backendDtos';

export default function VipInvitationScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();

  const [invitation, setInvitation] = useState<InvitationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [accepting, setAccepting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [acceptedSuccess, setAcceptedSuccess] = useState<boolean>(false);

  const previewSeqRef = useRef<number>(0);
  const actionSeqRef = useRef<number>(0);
  const activeTokenRef = useRef<string | undefined>(token);
  const activeUserRef = useRef<string | undefined>(user?.id);

  // 1. Preview Mode: Load invitation details without mutating status
  const handleFetchPreview = useCallback(async () => {
    if (!token) {
      setErrorMsg('Liên kết thư mời không hợp lệ.');
      setLoading(false);
      return;
    }

    const currentToken = token;
    const currentSeq = ++previewSeqRef.current;
    const requestAccountId = activeUserRef.current;

    setLoading(true);
    setErrorMsg(null);

    try {
      // First try non-mutating preview
      const result = await invitationService.getInvitation(currentToken);
      if (
        previewSeqRef.current !== currentSeq ||
        activeTokenRef.current !== currentToken ||
        token !== currentToken ||
        activeUserRef.current !== requestAccountId
      ) {
        return;
      }
      setInvitation(result);
      if (result.status === 'ACCEPTED') {
        setAcceptedSuccess(true);
      }
    } catch (err: unknown) {
      if (
        previewSeqRef.current !== currentSeq ||
        activeTokenRef.current !== currentToken ||
        token !== currentToken ||
        activeUserRef.current !== requestAccountId
      ) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Không thể tải thông tin thư mời.';
      setErrorMsg(msg);
    } finally {
      if (previewSeqRef.current === currentSeq && activeTokenRef.current === currentToken) {
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    activeTokenRef.current = token;
    activeUserRef.current = user?.id;
    setInvitation(null);
    setAcceptedSuccess(false);
    setAccepting(false);
    setErrorMsg(null);

    if (!authLoading && isAuthenticated && user?.id) {
      handleFetchPreview();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAuthenticated, user?.id, token, handleFetchPreview]);

  // 2. Explicit Confirmation Action: Triggered only when attendee presses button
  const handleConfirmAttendance = async () => {
    if (!token || accepting) return;

    const currentToken = token;
    const currentSeq = ++actionSeqRef.current;
    const actionAccountId = user?.id;

    setAccepting(true);
    setErrorMsg(null);

    try {
      const result = await invitationService.acceptInvitation(currentToken);
      if (
        actionSeqRef.current === currentSeq &&
        activeTokenRef.current === currentToken &&
        token === currentToken &&
        activeUserRef.current === actionAccountId &&
        user?.id === actionAccountId
      ) {
        setInvitation(result);
        setAcceptedSuccess(true);
      }
    } catch (err: unknown) {
      if (
        actionSeqRef.current === currentSeq &&
        activeTokenRef.current === currentToken &&
        token === currentToken &&
        activeUserRef.current === actionAccountId &&
        user?.id === actionAccountId
      ) {
        const msg = err instanceof Error ? err.message : 'Không thể xác nhận lời mời lúc này.';
        setErrorMsg(msg);
      }
    } finally {
      if (
        actionSeqRef.current === currentSeq &&
        activeTokenRef.current === currentToken &&
        token === currentToken
      ) {
        setAccepting(false);
      }
    }
  };

  // Loading Cold Start Session
  if (authLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#F59E0B" />
          <Text style={styles.centerText}>Đang xác thực phiên làm việc...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Unauthenticated: Prompt to Sign In with return redirect
  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/(tabs)')}>
            <Home size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Thư Mời Danh Dự</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.centerBox}>
          <View style={styles.crownCircle}>
            <Crown size={48} color="#F59E0B" />
          </View>
          <Text style={styles.vipTitle}>THƯ MỜI VIP PRESTIGE</Text>
          <Text style={styles.vipSubtitle}>
            Bạn vừa nhận được một lời mời tham dự sự kiện đặc biệt. Vui lòng đăng nhập bằng tài khoản
            Người tham dự để xem và xác nhận lời mời này.
          </Text>

          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() =>
              router.push({
                pathname: '/(auth)/login',
                params: { redirect: `/invitations/${token}` },
              })
            }
            activeOpacity={0.8}
          >
            <LogIn size={18} color="#FFFFFF" />
            <Text style={styles.actionBtnText}>Đăng nhập để xem lời mời</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/(tabs)')}>
          <ArrowLeft size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Thư Mời Danh Dự</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#F59E0B" />
            <Text style={styles.centerText}>Đang nạp thông tin thư mời...</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.centerBox}>
            <AlertCircle size={48} color="#EF4444" />
            <Text style={styles.errorTitle}>Thư mời không khả dụng</Text>
            <Text style={styles.centerText}>{errorMsg}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => router.replace('/(tabs)')}
              activeOpacity={0.8}
            >
              <Home size={16} color="#FFFFFF" />
              <Text style={styles.retryBtnText}>Về trang chủ</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cardContainer}>
            {/* VIP Golden Card */}
            <View style={styles.vipCard}>
              <View style={styles.vipBadgeRow}>
                <View style={styles.vipTag}>
                  <Crown size={14} color="#F59E0B" />
                  <Text style={styles.vipTagText}>VIP INVITATION</Text>
                </View>
                <Sparkles size={18} color="#F59E0B" />
              </View>

              <Text style={styles.eventTitle}>{invitation?.eventTitle || 'Sự kiện danh dự'}</Text>

              <View style={styles.divider} />

              <View style={styles.detailsList}>
                <View style={styles.detailRow}>
                  <Mail size={16} color="#94A3B8" />
                  <Text style={styles.detailLabel}>Khách mời:</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>
                    {invitation?.email || user?.email}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Calendar size={16} color="#94A3B8" />
                  <Text style={styles.detailLabel}>Trạng thái:</Text>
                  <Text
                    style={[
                      styles.detailValue,
                      {
                        color: acceptedSuccess || invitation?.status === 'ACCEPTED' ? '#10B981' : '#F59E0B',
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {acceptedSuccess || invitation?.status === 'ACCEPTED'
                      ? 'ĐÃ CHẤP NHẬN'
                      : 'ĐANG CHỜ XÁC NHẬN'}
                  </Text>
                </View>
              </View>

              {/* Status Notice */}
              {acceptedSuccess || invitation?.status === 'ACCEPTED' ? (
                <View style={styles.successBox}>
                  <CheckCircle2 size={20} color="#10B981" />
                  <Text style={styles.successText}>
                    Lời mời tham dự sự kiện của bạn đã được ghi nhận thành công trên hệ thống. Hẹn gặp bạn tại sự kiện!
                  </Text>
                </View>
              ) : (
                <View style={styles.pendingNoticeBox}>
                  <Text style={styles.pendingNoticeText}>
                    Kính mời quý khách nhấn nút bên dưới để xác nhận tham gia sự kiện danh dự này.
                  </Text>
                </View>
              )}
            </View>

            {/* Actions */}
            {!(acceptedSuccess || invitation?.status === 'ACCEPTED') ? (
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={handleConfirmAttendance}
                disabled={accepting}
                activeOpacity={0.8}
              >
                {accepting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <CheckCircle2 size={18} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Xác nhận tham dự</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => router.replace('/(tabs)')}
                activeOpacity={0.8}
              >
                <Compass size={18} color="#FFFFFF" />
                <Text style={styles.actionBtnText}>Khám phá sự kiện khác</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.homeBtn}
              onPress={() => router.replace('/(tabs)')}
              activeOpacity={0.8}
            >
              <Text style={styles.homeBtnText}>Quay về trang khám phá</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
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
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  centerText: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 22,
  },
  crownCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 2,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  vipTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#F59E0B',
    letterSpacing: 2,
  },
  vipSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  cardContainer: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 16,
  },
  vipCard: {
    backgroundColor: '#1E293B',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    padding: 24,
    gap: 16,
  },
  vipBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vipTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  vipTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 1,
  },
  eventTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 30,
  },
  divider: {
    height: 1,
    backgroundColor: '#334155',
  },
  detailsList: {
    gap: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailLabel: {
    fontSize: 13,
    color: '#94A3B8',
    width: 80,
  },
  detailValue: {
    fontSize: 14,
    color: '#E2E8F0',
    flex: 1,
    fontWeight: '500',
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 14,
    padding: 14,
    marginTop: 8,
  },
  successText: {
    fontSize: 13,
    color: '#34D399',
    flex: 1,
    lineHeight: 18,
    fontWeight: '500',
  },
  pendingNoticeBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.2)',
  },
  pendingNoticeText: {
    fontSize: 13,
    color: '#FBBF24',
    textAlign: 'center',
    lineHeight: 18,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#D97706',
    paddingVertical: 16,
    borderRadius: 16,
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  homeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  homeBtnText: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '600',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#334155',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginTop: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F87171',
  },
});
