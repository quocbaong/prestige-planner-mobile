/**
 * Authenticated Attendee Landing Screen (Milestone 1 Foundation)
 * Proves successful login, offline session restoration, and clean logout handling.
 */

import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/features/auth/useAuth';

export default function AttendeeHomeScreen() {
  const router = useRouter();
  const { user, isOffline, logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    router.replace('/(auth)/login');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <View style={styles.container}>
        {/* Offline Warning Banner */}
        {isOffline && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>
              Chế độ ngoại tuyến: Dữ liệu tài khoản được nạp từ bộ nhớ đệm
            </Text>
          </View>
        )}

        {/* Profile Card */}
        <View style={styles.card}>
          <Text style={styles.subtitle}>Chào mừng Người tham dự</Text>
          <Text style={styles.userName}>{user?.fullName || 'Người tham dự'}</Text>
          <Text style={styles.userEmail}>{user?.email || 'attendee@prestigeplanner.vn'}</Text>

          <View style={styles.badgeRow}>
            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText}>Role: {user?.role || 'ATTENDEE'}</Text>
            </View>
            <View style={[styles.statusBadge, isOffline ? styles.badgeOffline : styles.badgeOnline]}>
              <Text style={styles.statusBadgeText}>
                {isOffline ? 'Offline Cache' : 'Trực tuyến'}
              </Text>
            </View>
          </View>
        </View>

        {/* Milestone Status */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Chặng 1: Nền tảng Xác thực & Phiên làm việc</Text>
          <Text style={styles.infoBody}>
            ✓ Đăng nhập Email & Mật khẩu hoàn tất{'\n'}
            ✓ Ép cứng quyền ATTENDEE bảo mật{'\n'}
            ✓ Token Mutex & Khôi phục phiên ngoại tuyến{'\n'}
            ✓ Sẵn sàng cho Chặng 2 (Trang chủ & Chi tiết sự kiện)
          </Text>
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <Text style={styles.logoutButtonText}>Đăng xuất tài khoản</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  container: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 20,
  },
  offlineBanner: {
    backgroundColor: '#B45309',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  offlineText: {
    color: '#FEF3C7',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#1E293B',
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  subtitle: {
    color: '#818CF8',
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  userName: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
  },
  userEmail: {
    color: '#94A3B8',
    fontSize: 15,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  roleBadge: {
    backgroundColor: '#312E81',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  roleBadgeText: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '600',
  },
  statusBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  badgeOnline: {
    backgroundColor: '#064E3B',
  },
  badgeOffline: {
    backgroundColor: '#78350F',
  },
  statusBadgeText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  infoCard: {
    backgroundColor: '#1E293B',
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 8,
  },
  infoTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '600',
  },
  infoBody: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 22,
  },
  logoutButton: {
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});

