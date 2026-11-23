/**
 * Attendee Profile & Account Screen (Tab 4) - Milestone 5
 * Displays user identity, quick navigation to tickets & favorites,
 * account settings (edit profile, change password, reviews, support FAQ),
 * and secure session logout.
 */

import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Alert,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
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
  MessageSquare,
  Bot,
  Award,
  Sliders,
  X,
} from 'lucide-react-native';
import { useAuth } from '../../features/auth/useAuth';
import { notificationService } from '../../services/notificationService';

export default function ProfileTabScreen() {
  const router = useRouter();
  const { user, isOffline, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [upgradeModalVisible, setUpgradeModalVisible] = useState<boolean>(false);

  const fetchUnreadCount = useCallback(async () => {
    if (!user?.id) {
      setUnreadCount(0);
      return;
    }
    try {
      const cachedCount = await notificationService.getUnreadCount({ accountId: user.id });
      setUnreadCount(cachedCount);

      const list = await notificationService.getNotifications({ accountId: user.id });
      const freshUnread = (list || []).filter((item) => item.unread).length;
      setUnreadCount(freshUnread);
    } catch {
      // Silently ignore background notification fetch failure
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      fetchUnreadCount();
    }, [fetchUnreadCount])
  );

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
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Tài khoản</Text>
          <Text style={styles.subtitle}>Quản lý thông tin cá nhân & cài đặt ứng dụng</Text>
        </View>

        {/* Profile Identity Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <User size={36} color="#FFFFFF" />
          </View>
          <View style={styles.profileDetails}>
            <Text style={styles.userName}>{user?.fullName || 'Người tham dự'}</Text>
            <View style={styles.roleRow}>
              <View style={styles.roleBadge}>
                <ShieldCheck size={14} color="#4F46E5" />
                <Text style={styles.roleBadgeText}>Role: {user?.role || 'ATTENDEE'}</Text>
              </View>
              <View style={[styles.networkBadge, isOffline ? styles.bgOffline : styles.bgOnline]}>
                {isOffline ? <WifiOff size={13} color="#D97706" /> : <Wifi size={13} color="#059669" />}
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
            <View style={[styles.quickNavIconBox, { backgroundColor: '#EEF2FF' }]}>
              <Ticket size={20} color="#4F46E5" />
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
            <View style={[styles.quickNavIconBox, { backgroundColor: '#FFE4E6' }]}>
              <Heart size={20} color="#E11D48" />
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
            <View style={[styles.menuIconBox, { backgroundColor: '#EEF2FF' }]}>
              <Edit3 size={18} color="#4F46E5" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Chỉnh sửa thông tin</Text>
              <Text style={styles.menuSub}>Cập nhật tên, số điện thoại, địa chỉ</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/profile/change-password')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#EFF6FF' }]}>
              <Lock size={18} color="#2563EB" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Đổi mật khẩu</Text>
              <Text style={styles.menuSub}>Bảo mật tài khoản cá nhân</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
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
            <View style={[styles.menuIconBox, { backgroundColor: '#FEF3C7' }]}>
              <Star size={18} color="#D97706" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Đánh giá sự kiện</Text>
              <Text style={styles.menuSub}>Chia sẻ trải nghiệm các sự kiện đã tham gia</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/notifications')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#F1F5F9' }]}>
              <Bell size={18} color="#475569" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Thông báo hệ thống</Text>
              <Text style={styles.menuSub}>Nhắc lịch sự kiện và vé điện tử</Text>
            </View>
            {unreadCount > 0 && (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillText}>
                  {unreadCount > 99 ? '99+' : unreadCount} mới
                </Text>
              </View>
            )}
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/chat' as any)}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#EEF2FF' }]}>
              <MessageSquare size={18} color="#4F46E5" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Hộp thư tin nhắn</Text>
              <Text style={styles.menuSub}>Trao đổi trực tiếp với Ban tổ chức các sự kiện</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/ai/chat' as any)}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#F3E8FF' }]}>
              <Bot size={18} color="#7C3AED" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Trợ lý ảo Prestige AI</Text>
              <Text style={styles.menuSub}>Hỏi đáp tự động thông minh về vé & sự kiện 24/7</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => router.push('/profile/notification-settings' as any)}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#F1F5F9' }]}>
              <Sliders size={18} color="#475569" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Cài đặt thông báo & Lịch nhắc</Text>
              <Text style={styles.menuSub}>Tùy chỉnh thời gian nhắc lịch 24h/2h, khuyến mãi</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => setUpgradeModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#FDF4FF' }]}>
              <Award size={18} color="#C026D3" />
            </View>
            <View style={styles.menuTextBox}>
              <View style={styles.upgradeTitleRow}>
                <Text style={styles.menuTitle}>Nâng cấp Nhà tổ chức / Vendor</Text>
                <View style={styles.webOnlyBadge}>
                  <Text style={styles.webOnlyBadgeText}>Web</Text>
                </View>
              </View>
              <Text style={styles.menuSub}>Mở rộng quyền hạn đăng bán sự kiện hoặc dịch vụ</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
            onPress={() => router.push('/profile/support')}
            activeOpacity={0.7}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#ECFDF5' }]}>
              <HelpCircle size={18} color="#059669" />
            </View>
            <View style={styles.menuTextBox}>
              <Text style={styles.menuTitle}>Trợ giúp & FAQ</Text>
              <Text style={styles.menuSub}>Hướng dẫn thanh toán, hoàn vé & check-in</Text>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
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

      {/* Upgrade Notice Modal (Web-only Feature Notice) */}
      <Modal
        visible={upgradeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setUpgradeModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconCircle}>
                <Award size={24} color="#C026D3" />
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setUpgradeModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalTitle}>Nâng cấp Nhà tổ chức / Vendor</Text>

            <Text style={styles.modalText}>
              Tính năng đăng ký hồ sơ nâng cấp vai trò Nhà tổ chức (Organizer) hoặc Đối tác dịch vụ (Vendor) yêu cầu đối soát giấy phép kinh doanh, mã số thuế và tài khoản thanh toán doanh nghiệp.
            </Text>

            <View style={styles.modalInfoBox}>
              <ShieldCheck size={18} color="#4F46E5" />
              <Text style={styles.modalInfoText}>
                Để đảm bảo tính xác thực pháp lý, quy trình thẩm định hồ sơ hiện chỉ được xử lý tập trung trên phiên bản Cổng thông tin Website: prestigeplanner.com
              </Text>
            </View>

            <TouchableOpacity
              style={styles.modalActionBtn}
              onPress={() => setUpgradeModalVisible(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.modalActionBtnText}>Đã hiểu</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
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
    color: '#0F172A',
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    gap: 4,
  },
  roleBadgeText: {
    color: '#4F46E5',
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
    backgroundColor: '#DCFCE7',
  },
  bgOffline: {
    backgroundColor: '#FEF3C7',
  },
  networkText: {
    fontSize: 11,
    fontWeight: '600',
  },
  textOnline: {
    color: '#15803D',
  },
  textOffline: {
    color: '#B45309',
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: 12,
  },
  quickNavCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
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
    color: '#0F172A',
  },
  quickNavSub: {
    fontSize: 11,
    color: '#64748B',
  },
  menuSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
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
    color: '#0F172A',
  },
  menuSub: {
    fontSize: 11,
    color: '#64748B',
  },
  unreadPill: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginRight: 4,
  },
  unreadPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  section: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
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
    color: '#64748B',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    flex: 1,
    textAlign: 'right',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 8,
    marginTop: 4,
    marginBottom: 12,
  },
  logoutText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '600',
  },
  upgradeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  webOnlyBadge: {
    backgroundColor: '#FDF4FF',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F0ABFC',
  },
  webOnlyBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#C026D3',
    textTransform: 'uppercase',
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
    gap: 14,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF4FF',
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
  modalText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 20,
  },
  modalInfoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  modalInfoText: {
    flex: 1,
    fontSize: 12,
    color: '#3730A3',
    lineHeight: 18,
    fontWeight: '500',
  },
  modalActionBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  modalActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
