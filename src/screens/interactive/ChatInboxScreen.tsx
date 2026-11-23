/**
 * Centralized Chat Inbox Screen for Prestige Planner Mobile
 *
 * Displays all active conversations across event organizers and AI Assistant:
 * - Conversation listing with filter pills (All / Unread)
 * - Real-time Socket.IO synchronization for unread counts & new messages
 * - Quick launch banner for Prestige Planner AI Assistant
 * - Seamless navigation to specific event conversation (/chat/[eventId])
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  FlatList,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  ArrowLeft,
  MessageSquare,
  Bot,
  ChevronRight,
  Building,
} from 'lucide-react-native';
import { chatService } from '../../services/chatService';
import { chatSocket } from '../../services/chatSocket';
import { ChatConversation } from '../../types/backendDtos';
import { useAuth } from '../../features/auth/useAuth';
import { formatDateWithTimezone } from '../../utils/eventHelpers';

type FilterType = 'all' | 'unread';

export default function ChatInboxScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [totalUnread, setTotalUnread] = useState<number>(0);

  const fetchConversations = useCallback(async () => {
    try {
      const [listResult, unread] = await Promise.all([
        chatService.listConversations({ filter: filter === 'unread' ? 'unread' : 'all' }),
        chatService.getUnreadCount(),
      ]);
      setConversations(listResult.conversations);
      setTotalUnread(unread);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      fetchConversations();
    }, [fetchConversations])
  );

  // Real-time socket updates for new messages & unread changes
  useEffect(() => {
    if (!user?.id) return;

    const release = chatSocket.acquire(user.id);

    const unsubNewMsg = chatSocket.on('message:new', () => {
      fetchConversations();
    });

    const unsubUpdated = chatSocket.on('conversation:updated', () => {
      fetchConversations();
    });

    const unsubRead = chatSocket.on('conversation:read', () => {
      fetchConversations();
    });

    return () => {
      unsubNewMsg();
      unsubUpdated();
      unsubRead();
      release();
    };
  }, [user?.id, fetchConversations]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchConversations();
  };

  const getTopicLabel = (topic?: string) => {
    switch (topic) {
      case 'TICKET_INFO':
        return '🎟️ Thông tin vé';
      case 'EVENT_PROGRAM':
        return '⏰ Lịch trình';
      case 'REFUND_SUPPORT':
        return '💳 Hoàn vé';
      case 'OTHER':
        return '💬 Khác';
      default:
        return 'Hỗ trợ';
    }
  };

  const filteredList = conversations.filter((c) => {
    if (filter === 'unread') {
      return Boolean(c.unreadCount && c.unreadCount > 0);
    }
    return true;
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.titleContainer}>
          <Text style={styles.headerTitle}>Hộp thư tin nhắn</Text>
          <Text style={styles.headerSub}>Trao đổi với Ban tổ chức & Trợ lý ảo</Text>
        </View>
        <View style={styles.placeholderIcon} />
      </View>

      {/* Prestige Planner AI Banner Card */}
      <View style={styles.aiBannerWrapper}>
        <TouchableOpacity
          style={styles.aiBanner}
          onPress={() => router.push('/ai/chat' as any)}
          activeOpacity={0.85}
        >
          <View style={styles.aiBannerLeft}>
            <View style={styles.aiIconCircle}>
              <Bot size={20} color="#7C3AED" />
            </View>
            <View style={styles.aiBannerText}>
              <View style={styles.aiBadgeRow}>
                <Text style={styles.aiBannerTitle}>Prestige Planner AI Assistant</Text>
                <View style={styles.onlinePill}>
                  <Text style={styles.onlineText}>24/7</Text>
                </View>
              </View>
              <Text style={styles.aiBannerSub}>Hỏi đáp tự động về đặt vé, VietQR, check-in</Text>
            </View>
          </View>
          <ChevronRight size={18} color="#7C3AED" />
        </TouchableOpacity>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'all' && styles.filterTabActive]}
          onPress={() => setFilter('all')}
          activeOpacity={0.8}
        >
          <Text style={[styles.filterTabText, filter === 'all' && styles.filterTabTextActive]}>
            Tất cả cuộc trò chuyện
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterTab, filter === 'unread' && styles.filterTabActive]}
          onPress={() => setFilter('unread')}
          activeOpacity={0.8}
        >
          <Text style={[styles.filterTabText, filter === 'unread' && styles.filterTabTextActive]}>
            Chưa đọc {totalUnread > 0 ? `(${totalUnread})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Conversations List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Đang tải hộp thư...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredList}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} colors={['#4F46E5']} />}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isUnread = Boolean(item.unreadCount && item.unreadCount > 0);

            return (
              <TouchableOpacity
                style={[styles.conversationCard, isUnread && styles.conversationCardUnread]}
                onPress={() => {
                  if (item.type === 'AI_CHAT') {
                    router.push('/ai/chat' as any);
                  } else {
                    router.push({
                      pathname: '/chat/[eventId]',
                      params: { eventId: item.contextId },
                    });
                  }
                }}
                activeOpacity={0.7}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.organizerRow}>
                    <View style={styles.organizerAvatar}>
                      <Building size={16} color="#4F46E5" />
                    </View>
                    <Text style={styles.organizerName} numberOfLines={1}>
                      {item.title || 'Ban tổ chức sự kiện'}
                    </Text>
                  </View>

                  <View style={styles.topicBadge}>
                    <Text style={styles.topicBadgeText}>{getTopicLabel(item.topic)}</Text>
                  </View>
                </View>

                {item.lastMessage ? (
                  <View style={styles.lastMessageRow}>
                    <Text
                      style={[styles.lastMessageText, isUnread && styles.lastMessageTextBold]}
                      numberOfLines={2}
                    >
                      {item.lastMessage.senderRole === 'ATTENDEE' ? 'Bạn: ' : 'BTC: '}
                      {item.lastMessage.body}
                    </Text>

                    <View style={styles.metaRow}>
                      <Text style={styles.timeText}>
                        {formatDateWithTimezone(item.lastMessage.createdAt)}
                      </Text>
                      {isUnread && (
                        <View style={styles.unreadPill}>
                          <Text style={styles.unreadCountText}>{item.unreadCount}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                ) : (
                  <Text style={styles.noMessagesText}>Chưa có tin nhắn trong cuộc trò chuyện này</Text>
                )}
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <MessageSquare size={36} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>Chưa có cuộc trò chuyện nào</Text>
              <Text style={styles.emptySub}>
                Bạn có thể vào trang chi tiết sự kiện và nhấn nút tin nhắn để trao đổi trực tiếp với Ban tổ chức!
              </Text>
              <TouchableOpacity
                style={styles.exploreButton}
                onPress={() => router.push('/(tabs)')}
                activeOpacity={0.8}
              >
                <Text style={styles.exploreButtonText}>Khám phá sự kiện ngay</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
  backButton: {
    padding: 6,
  },
  titleContainer: {
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  placeholderIcon: {
    width: 32,
  },
  aiBannerWrapper: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  aiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F3E8FF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  aiBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  aiIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiBannerText: {
    flex: 1,
  },
  aiBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#7C3AED',
  },
  onlinePill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  onlineText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  aiBannerSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  filterTabActive: {
    backgroundColor: '#4F46E5',
  },
  filterTabText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  filterTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    paddingTop: 4,
    gap: 12,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#64748B',
  },
  conversationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  conversationCardUnread: {
    borderColor: '#C7D2FE',
    backgroundColor: '#FBFBFF',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  organizerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  organizerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  organizerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
  },
  topicBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  topicBadgeText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '500',
  },
  lastMessageRow: {
    gap: 6,
  },
  lastMessageText: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  lastMessageTextBold: {
    color: '#0F172A',
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  unreadPill: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  unreadCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  noMessagesText: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  exploreButton: {
    marginTop: 12,
    backgroundColor: '#4F46E5',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  exploreButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
});
