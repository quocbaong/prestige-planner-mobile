/**
 * My Tickets Tab (Milestone 2 Placeholder / Milestone 4 Anchor)
 * Provides access to upcoming and historical ticket stubs.
 */

import React from 'react';
import { StyleSheet, View, Text, SafeAreaView, StatusBar } from 'react-native';
import { Ticket, Clock } from 'lucide-react-native';

export default function TicketsTabScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Vé của tôi</Text>
          <Text style={styles.subtitle}>Quản lý ví vé cá nhân & check-in sự kiện</Text>
        </View>

        <View style={styles.emptyContainer}>
          <View style={styles.iconCircle}>
            <Ticket size={40} color="#6366F1" />
          </View>
          <Text style={styles.emptyTitle}>Chưa có vé nào</Text>
          <Text style={styles.emptyDescription}>
            Các vé bạn đã đăng ký hoặc thanh toán sẽ xuất hiện tại đây cùng mã QR check-in tiện lợi.
          </Text>

          <View style={styles.milestoneBadge}>
            <Clock size={16} color="#A5B4FC" />
            <Text style={styles.milestoneText}>
              Ví vé & Safe Offline Pass sẽ hoàn thiện ở Chặng 4
            </Text>
          </View>
        </View>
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
    padding: 20,
  },
  header: {
    marginBottom: 24,
    marginTop: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  subtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 4,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  emptyDescription: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 22,
  },
  milestoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1B4B',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 8,
    marginTop: 8,
  },
  milestoneText: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '500',
  },
});
