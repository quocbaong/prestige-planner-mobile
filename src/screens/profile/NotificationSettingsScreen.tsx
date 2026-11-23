/**
 * Notification Settings Screen for Prestige Planner Mobile
 * Allows attendee to customize reminder windows and promotional alerts.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Clock,
  Ticket,
  Sparkles,
  ShieldCheck,
} from 'lucide-react-native';
import {
  notificationSettingsStorage,
  NotificationPreferences,
} from '../../services/storage/notificationSettingsStorage';

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    reminder24h: true,
    reminder2h: true,
    ticketPurchased: true,
    eventRecommendations: true,
    earlyBirdPromo: true,
    emailMarketing: false,
  });

  useEffect(() => {
    notificationSettingsStorage.getPreferences().then((loaded) => {
      setPrefs(loaded);
      setLoading(false);
    });
  }, []);

  const handleToggle = async (key: keyof NotificationPreferences) => {
    const updatedValue = !prefs[key];
    const newPrefs = { ...prefs, [key]: updatedValue };
    setPrefs(newPrefs);
    await notificationSettingsStorage.savePreferences({ [key]: updatedValue });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Cài đặt thông báo</Text>
        <View style={styles.headerRight} />
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : (
        <ScrollView
          style={styles.content}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Section 1: Event Reminders */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Clock size={16} color="#4F46E5" />
              <Text style={styles.sectionTitle}>Nhắc lịch sự kiện</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Nhắc trước 24 giờ</Text>
                  <Text style={styles.settingDesc}>
                    Nhận thông báo chuẩn bị trước ngày diễn ra sự kiện
                  </Text>
                </View>
                <Switch
                  value={prefs.reminder24h}
                  onValueChange={() => handleToggle('reminder24h')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.reminder24h ? '#4F46E5' : '#F8FAFC'}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Nhắc trước 2 giờ</Text>
                  <Text style={styles.settingDesc}>
                    Nhắc nhở giờ mở cửa và quầy đón tiếp check-in
                  </Text>
                </View>
                <Switch
                  value={prefs.reminder2h}
                  onValueChange={() => handleToggle('reminder2h')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.reminder2h ? '#4F46E5' : '#F8FAFC'}
                />
              </View>
            </View>
          </View>

          {/* Section 2: Orders & Tickets */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ticket size={16} color="#4F46E5" />
              <Text style={styles.sectionTitle}>Vé & Đăng ký</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Xác nhận đặt vé thành công</Text>
                  <Text style={styles.settingDesc}>
                    Thông báo tức thì khi hoàn tất thanh toán đơn hàng
                  </Text>
                </View>
                <Switch
                  value={prefs.ticketPurchased}
                  onValueChange={() => handleToggle('ticketPurchased')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.ticketPurchased ? '#4F46E5' : '#F8FAFC'}
                />
              </View>
            </View>
          </View>

          {/* Section 3: Recommendations & Offers */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Sparkles size={16} color="#4F46E5" />
              <Text style={styles.sectionTitle}>Khám phá & Ưu đãi</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Gợi ý sự kiện phù hợp</Text>
                  <Text style={styles.settingDesc}>
                    Thông báo khi có sự kiện hot dựa trên lịch sử quan tâm
                  </Text>
                </View>
                <Switch
                  value={prefs.eventRecommendations}
                  onValueChange={() => handleToggle('eventRecommendations')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.eventRecommendations ? '#4F46E5' : '#F8FAFC'}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Ưu đãi vé sớm (Early Bird)</Text>
                  <Text style={styles.settingDesc}>
                    Thông báo đợt mở bán vé ưu đãi giá tốt sớm nhất
                  </Text>
                </View>
                <Switch
                  value={prefs.earlyBirdPromo}
                  onValueChange={() => handleToggle('earlyBirdPromo')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.earlyBirdPromo ? '#4F46E5' : '#F8FAFC'}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.settingItem}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Bản tin email định kỳ</Text>
                  <Text style={styles.settingDesc}>
                    Nhận email tóm tắt các sự kiện nổi bật trong tuần
                  </Text>
                </View>
                <Switch
                  value={prefs.emailMarketing}
                  onValueChange={() => handleToggle('emailMarketing')}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={prefs.emailMarketing ? '#4F46E5' : '#F8FAFC'}
                />
              </View>
            </View>
          </View>

          {/* Privacy Note */}
          <View style={styles.privacyCard}>
            <ShieldCheck size={18} color="#059669" />
            <Text style={styles.privacyText}>
              Prestige Planner tôn trọng quyền riêng tư của bạn. Mọi cài đặt thông báo đều có thể tùy chỉnh hoặc hủy bất kỳ lúc nào.
            </Text>
          </View>
        </ScrollView>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerRight: {
    width: 36,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 12,
  },
  settingInfo: {
    flex: 1,
    gap: 3,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  settingDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: '#F8FAFC',
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#D1FAE5',
    marginTop: 8,
  },
  privacyText: {
    flex: 1,
    fontSize: 12,
    color: '#065F46',
    lineHeight: 18,
  },
});
