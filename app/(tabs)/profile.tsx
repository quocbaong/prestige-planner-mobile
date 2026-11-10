/**
 * Attendee Profile & Account Screen (Tab 4) - Milestone 5
 * Displays user identity, quick navigation to tickets & favorites,
 * account settings (edit profile, change password, reviews, support FAQ),
 * and secure session logout.
 */

import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  User,
  LogOut,
  ShieldCheck,
  Mail,
  Phone,
  Wifi,
  WifiOff,
  Ticket,
  Heart,
  Edit3,
  Lock,
  Star,
  HelpCircle,
  ChevronRight,
  MapPin,
  Globe,
  Bell,
} from 'lucide-react-native';
import { useAuth } from '../../src/features/auth/useAuth';

export default function ProfileTabScreen() {
  const router = useRouter();
  const { user, isOffline, logout } = useAuth();

  const handleLogout = () => {
    Alert.alert(
      'Đăng xuất',
      'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản này?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/(auth)/login');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Tài khoản</Text>
          <Text style={styles.subtitle}>Quản lý thông tin cá nhân & cài đặt ứng dụng</Text>
        </View>

        {/* Profile Identity Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <User size={36} color="#F8FAFC" />
          </View>
          <View style={styles.profileDetails}>
            <Text style={styles.userName}>{user?.fullName || 'Người tham dự'}</Text>
            <View style={styles.roleRow}>
              <View style={styles.roleBadge}>
                <ShieldCheck size={14} color="#818CF8" />
                <Text style={styles.roleBadgeText}>Role: {user?.role || 'ATTENDEE'}</Text>
              </View>
              <View style={[styles.networkBadge, isOffline ? styles.bgOffline : styles.bgOnline]}>
                {isOffline ? <WifiOff size={13} color="#F59E0B" /> : <Wifi size={13} color="#10B981" />}
                <Text style={[styles.networkText, isOffline ? styles.textOffline : styles.textOnline]}>
                  {isOffline ? 'Offline' : 'Online'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Navigation Cards */}
        <View style={styles.quickNavRow}>
          <TouchableOpacity
            style={styles.quickNavCard}
            onPress={() => router.push('/(tabs)/tickets')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickNavIconBox, { backgroundColor: '#312E81' }]}>
              <Ticket size={20} color="#818CF8" />
            </View>
            <View style={styles.quickNavTextBox}>
              <Text style={styles.quickNavTitle}>Ví vé của tôi</Text>
              <Text style={styles.quickNavSub}>Quản lý vé đã mua</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickNavCard}
            onPress={() => router.push('/(tabs)/favorites')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickNavIconBox, { backgroundColor: '#4C0519' }]}>
              <Heart size={20} color="#F43F5E" />
            </View>
            <View style={styles.quickNavTextBox}>
              <Text style={styles.quickNavTitle}>Sự kiện đã lưu</Text>
              <Text style={styles.quickNavSub}>Bộ sưu tập yêu thích</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Account Settings Menu */}
        <View style={styles.menuSection}>
          <Text style={styles.sectionHeader}>Cài đặt tài khoản</Text>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/profile/edit')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#312E81' }]}>
              <Edit3 size={18} color="#818CF8" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Chỉnh sửa thông tin</Text>
              <Text style={styles.menuSub}>Cập nhật tên, số điện thoại, địa chỉ</Text>
            </View>
            <ChevronRight size={18} color="#64748B" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/profile/change-password')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#1E3A8A' }]}>
              <Lock size={18} color="#60A5FA" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Đổi mật khẩu</Text>
              <Text style={styles.menuSub}>Bảo mật tài khoản cá nhân</Text>
            </View>
            <ChevronRight size={18} color="#64748B" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() =>
              router.push({
                pathname: '/reviews/[eventId]',
                params: { eventId: 'reviewable' },
              })
            }
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#78350F' }]}>
              <Star size={18} color="#F59E0B" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Đánh giá sự kiện</Text>
              <Text style={styles.menuSub}>Chia sẻ trải nghiệm các sự kiện đã tham gia</Text>
            </View>
            <ChevronRight size={18} color="#64748B" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/notifications')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#1E293B' }]}>
              <Bell size={18} color="#60A5FA" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Thông báo hệ thống</Text>
              <Text style={styles.menuSub}>Nhắc lịch sự kiện và vé điện tử</Text>
            </View>
            <ChevronRight size={18} color="#64748B" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
            onPress={() => router.push('/profile/support')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#064E3B' }]}>
              <HelpCircle size={18} color="#34D399" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Trợ giúp & FAQ</Text>
              <Text style={styles.menuSub}>Hướng dẫn thanh toán, hoàn vé & check-in</Text>
            </View>
            <ChevronRight size={18} color="#64748B" />
          </TouchableOpacity>
        </View>

        {/* Contact Details Overview */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Thông tin liên hệ</Text>
          <View style={styles.infoRow}>
            <Mail size={16} color="#94A3B8" />
            <Text style={styles.infoLabel}>Email:</Text>
            <Text style={styles.infoValue}>{user?.email || 'Chưa cập nhật'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Phone size={16} color="#94A3B8" />
            <Text style={styles.infoLabel}>Điện thoại:</Text>
            <Text style={styles.infoValue}>{user?.phone || 'Chưa cập nhật'}</Text>
          </View>
          {user?.address && (
            <View style={styles.infoRow}>
              <MapPin size={16} color="#94A3B8" />
              <Text style={styles.infoLabel}>Địa chỉ:</Text>
              <Text style={styles.infoValue}>{user.address}</Text>
            </View>
          )}
          {user?.website && (
            <View style={styles.infoRow}>
              <Globe size={16} color="#94A3B8" />
              <Text style={styles.infoLabel}>Quan tâm:</Text>
              <Text style={styles.infoValue}>{user.website}</Text>
            </View>
          )}
        </View>

        {/* App Version Info */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>Hệ thống</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Phiên bản:</Text>
            <Text style={styles.infoValue}>1.0.0 (Release 1 Attendee)</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Cổng kết nối:</Text>
            <Text style={styles.infoValue}>API Gateway Single Origin</Text>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <LogOut size={18} color="#EF4444" />
          <Text style={styles.logoutText}>Đăng xuất khỏi thiết bị</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  scrollContent: {
    padding: 20,
    gap: 18,
  },
  header: {
    marginTop: 6,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 14,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileDetails: {
    flex: 1,
    gap: 6,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#312E81',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    gap: 4,
  },
  roleBadgeText: {
    color: '#C7D2FE',
    fontSize: 11,
    fontWeight: '600',
  },
  networkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    gap: 4,
  },
  bgOnline: {
    backgroundColor: '#064E3B',
  },
  bgOffline: {
    backgroundColor: '#78350F',
  },
  networkText: {
    fontSize: 11,
    fontWeight: '600',
  },
  textOnline: {
    color: '#A7F3D0',
  },
  textOffline: {
    color: '#FDE68A',
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: 12,
  },
  quickNavCard: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
  },
  quickNavIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickNavTextBox: {
    gap: 2,
  },
  quickNavTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  quickNavSub: {
    fontSize: 11,
    color: '#94A3B8',
  },
  menuSection: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    gap: 12,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextBox: {
    flex: 1,
    gap: 2,
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  menuSub: {
    fontSize: 11,
    color: '#94A3B8',
  },
  section: {
    backgroundColor: '#1E293B',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#818CF8',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoLabel: {
    fontSize: 13,
    color: '#94A3B8',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F8FAFC',
    flex: 1,
    textAlign: 'right',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#7F1D1D',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
  logoutText: {
    color: '#EF4444',
    fontSize: 15,
    fontWeight: '600',
  },
});
