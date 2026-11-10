/**
 * Saved / Favorites Events Tab (Milestone 2 Placeholder / Milestone 5 Anchor)
 */

import React from 'react';
import { StyleSheet, View, Text, SafeAreaView, StatusBar } from 'react-native';
import { Heart, Sparkles } from 'lucide-react-native';

export default function FavoritesTabScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Sự kiện yêu thích</Text>
          <Text style={styles.subtitle}>Danh sách sự kiện bạn đã lưu để theo dõi</Text>
        </View>

        <View style={styles.emptyContainer}>
          <View style={styles.iconCircle}>
            <Heart size={40} color="#F43F5E" />
          </View>
          <Text style={styles.emptyTitle}>Chưa có sự kiện yêu thích</Text>
          <Text style={styles.emptyDescription}>
            Nhấn vào biểu tượng trái tim trên các sự kiện ở mục Khám phá để lưu và nhận thông báo khi mở bán vé.
          </Text>

          <View style={styles.milestoneBadge}>
            <Sparkles size={16} color="#FDA4AF" />
            <Text style={styles.milestoneText}>
              Đồng bộ yêu thích sẽ hoàn thiện ở Chặng 5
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
    backgroundColor: '#4C0519',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 8,
    marginTop: 8,
  },
  milestoneText: {
    color: '#FDA4AF',
    fontSize: 13,
    fontWeight: '500',
  },
});

