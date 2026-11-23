/**
 * Event Human Chat Screen (Milestone 6)
 *
 * Implements authoritative attendee <-> organizer messaging per event:
 * - Direct real-time human conversation with event organizers via Gateway chat
 * - Topic classification (TICKET_INFO, EVENT_PROGRAM, REFUND_SUPPORT, OTHER)
 * - Chronological message ordering (oldest first, newest at bottom)
 * - In-screen polling sync & AppState resume sync using sinceSeq
 * - Race-condition safe topic switching with immediate conversationId invalidation
 * - Strict session protection on account change/logout
 * - Cursor-based pagination (beforeSeq) for loading older messages
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StatusBar,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
  Alert,
  AppState,
  AppStateStatus,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Send,
  MessageSquare,
  Building,
  AlertCircle,
  RefreshCw,
  ChevronUp,
} from 'lucide-react-native';
import { chatService } from '../../services/chatService';
import { chatSocket } from '../../services/chatSocket';
import { HttpError } from '../../services/apiClient';
import { eventService } from '../../services/eventService';
import { EventDetailDTO } from '../../types/events';
import { ChatMessage } from '../../types/backendDtos';
import { useAuth } from '../../features/auth/useAuth';

type ChatTopic = 'TICKET_INFO' | 'EVENT_PROGRAM' | 'REFUND_SUPPORT' | 'OTHER';

const QUICK_QUESTION_CHIPS: { id: ChatTopic; label: string; prompt: string }[] = [
  {
    id: 'TICKET_INFO',
    label: '🎟️ Thông tin vé',
    prompt: 'Cho mình hỏi thêm thông tin về các hạng vé và quyền lợi của sự kiện này ạ.',
  },
  {
    id: 'EVENT_PROGRAM',
    label: '⏰ Lịch trình',
    prompt: 'Cho mình hỏi chi tiết lịch trình và thời gian check-in của sự kiện này ạ.',
  },
  {
    id: 'REFUND_SUPPORT',
    label: '💳 Hỗ trợ hoàn vé',
    prompt: 'Mình cần hỗ trợ kiểm tra hoặc hoàn/đổi vé cho sự kiện này ạ.',
  },
  {
    id: 'OTHER',
    label: '💬 Thắc mắc khác',
    prompt: 'Mình có một số thắc mắc cần Ban tổ chức giải đáp thêm về sự kiện ạ.',
  },
];

/**
 * Sorts messages strictly in chronological order:
 * 1. Confirmed messages are sorted ascending by authoritative BigInt sequence (seq).
 * 2. Confirmed messages precede pending/optimistic messages without sequence.
 * 3. Messages without sequence (optimistic) are sorted by createdAt timestamp.
 */
function sortMessagesChronologically(msgs: ChatMessage[]): ChatMessage[] {
  return [...msgs].sort((a, b) => {
    const hasSeqA = a.seq !== undefined && a.seq !== null && a.seq !== '';
    const hasSeqB = b.seq !== undefined && b.seq !== null && b.seq !== '';

    if (hasSeqA && hasSeqB) {
      try {
        const sA = BigInt(a.seq!);
        const sB = BigInt(b.seq!);
        if (sA !== sB) {
          return sA < sB ? -1 : 1;
        }
      } catch {
        // Fallback if seq is non-numeric
      }
    } else if (hasSeqA) {
      return -1;
    } else if (hasSeqB) {
      return 1;
    }

    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tA - tB;
  });
}

export default function EventChatScreen() {
  const router = useRouter();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { user } = useAuth();

  const [event, setEvent] = useState<EventDetailDTO | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [organizerUserId, setOrganizerUserId] = useState<string | null>(null);
  const [organizerPresence, setOrganizerPresence] = useState<{
    online: boolean;
    lastSeenAt: string | null;
  } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pagination state (for older messages)
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean>(false);
  const [nextBeforeSeq, setNextBeforeSeq] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false);

  // References for concurrency and session guard
  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const topicRequestIdRef = useRef<number>(0);
  const activeSendIdRef = useRef<number>(0);
  const activeUserRef = useRef<string | undefined>(user?.id);
  // syncCursor (lastSyncedSeqRef) tracks contiguous polling stream sequence;
  // NEVER advance this from POST response so prior organizer messages are not skipped.
  const lastSyncedSeqRef = useRef<string | null>(null);
  const isSyncingRef = useRef<boolean>(false);

  // 1. Load event metadata
  useEffect(() => {
    let isMounted = true;
    const loadEvent = async () => {
      if (!eventId || eventId === 'general' || eventId === 'support') {
        return;
      }

      try {
        const detail = await eventService.getEventDetail(eventId);
        if (isMounted) {
          setEvent(detail);
        }
      } catch {
        // Fallback
      }
    };

    loadEvent();
    return () => {
      isMounted = false;
    };
  }, [eventId]);

  // 2. Load or open conversation with Organizer (with strict race condition & session protection)
  const loadConversationForTopic = useCallback(async (topic: ChatTopic) => {
    const currentSeq = ++topicRequestIdRef.current;
    activeSendIdRef.current += 1;
    const requestAccountId = activeUserRef.current;

    // Immediately reset state to prevent sending messages into stale conversation or displaying wrong messages
    setConversationId(null);
    setOrganizerUserId(null);
    setOrganizerPresence(null);
    setMessages([]);
    setHasMoreOlder(false);
    setNextBeforeSeq(null);
    lastSyncedSeqRef.current = null;
    setErrorMsg(null);
    setSending(false);

    if (!requestAccountId) {
      setLoading(false);
      return;
    }

    if (!eventId || eventId === 'general' || eventId === 'support') {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const conv = await chatService.getOrCreateEventConversation(eventId, topic);

      // Discard response if topic or session switched in the meantime
      if (topicRequestIdRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }

      setConversationId(conv.id);

      // Load initial message history and conversation detail (for organizer presence) in parallel
      const [history, detail] = await Promise.all([
        chatService.getMessages(conv.id, { limit: 30 }),
        chatService.getConversationDetail(conv.id),
      ]);

      if (topicRequestIdRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }

      if (detail.organizerId) {
        setOrganizerUserId(detail.organizerId);
        const cachedPresence = chatSocket.getUserPresence(detail.organizerId);
        if (cachedPresence) {
          setOrganizerPresence(cachedPresence);
        }
      }

      setMessages(sortMessagesChronologically(history.messages));
      setHasMoreOlder(history.hasMore);
      setNextBeforeSeq(history.nextBeforeSeq || null);

      // Track newest contiguous sequence for live polling synchronization
      let maxSeq = 0n;
      for (const m of history.messages) {
        if (m.seq) {
          const s = BigInt(m.seq);
          if (s > maxSeq) maxSeq = s;
        }
      }
      lastSyncedSeqRef.current = maxSeq > 0n ? maxSeq.toString() : null;

      // Auto mark as read on initial open if messages exist
      if (maxSeq > 0n) {
        chatService.markAsRead(conv.id, Number(maxSeq)).catch(() => {});
      }
    } catch (err: unknown) {
      if (topicRequestIdRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }
      const msg = err instanceof Error ? err.message : 'Không thể kết nối đến kênh trao đổi với Ban tổ chức.';
      setErrorMsg(msg);
    } finally {
      if (topicRequestIdRef.current === currentSeq) {
        setLoading(false);
      }
    }
  }, [eventId]);

  // Session trigger: open the single event conversation with Organizer once per user/event
  useEffect(() => {
    activeUserRef.current = user?.id;
    loadConversationForTopic('TICKET_INFO');
  }, [user?.id, loadConversationForTopic]);

  // 3. Live Synchronization: Polling for new organizer messages while in screen
  const syncNewMessages = useCallback(async () => {
    if (!conversationId || isSyncingRef.current) return;
    const currentSeq = topicRequestIdRef.current;
    const currentAccountId = activeUserRef.current;
    if (!currentAccountId) return;

    isSyncingRef.current = true;
    try {
      const sinceSeq = lastSyncedSeqRef.current || '0';
      const result = await chatService.getMessages(conversationId, {
        sinceSeq,
        limit: 50,
      });

      if (topicRequestIdRef.current !== currentSeq || activeUserRef.current !== currentAccountId) {
        return;
      }

      if (result.messages.length > 0) {
        setMessages((prev) => {
          const updated = [...prev];
          for (const inc of result.messages) {
            // Match existing message by server ID or clientMessageId
            const matchIndex = updated.findIndex((m) => {
              if (m.id === inc.id) return true;
              if (inc.clientMessageId) {
                return m.clientMessageId === inc.clientMessageId || m.id === inc.clientMessageId;
              }
              return false;
            });

            if (matchIndex >= 0) {
              // Update optimistic item with authoritative server response
              updated[matchIndex] = {
                ...updated[matchIndex],
                ...inc,
                id: inc.id,
                clientMessageId: inc.clientMessageId || updated[matchIndex].clientMessageId,
                status: 'sent',
              };
            } else {
              updated.push(inc);
            }
          }
          return sortMessagesChronologically(updated);
        });

        let maxSeq = BigInt(sinceSeq);
        let hasOrganizerMessage = false;

        for (const m of result.messages) {
          if (m.seq) {
            const s = BigInt(m.seq);
            if (s > maxSeq) maxSeq = s;
          }
          if (m.senderId !== currentAccountId) {
            hasOrganizerMessage = true;
          }
        }

        lastSyncedSeqRef.current = maxSeq.toString();

        // Mark as read when new message from organizer is received
        if (hasOrganizerMessage && maxSeq > 0n) {
          chatService.markAsRead(conversationId, Number(maxSeq)).catch(() => {});
        }
      }
    } catch {
      // Polling network drop is silent
    } finally {
      isSyncingRef.current = false;
    }
  }, [conversationId]);

  // Setup periodic polling (every 3500ms) & AppState resume sync
  useEffect(() => {
    if (!conversationId || loading) return;

    const intervalId = setInterval(() => {
      syncNewMessages();
    }, 3500);

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        syncNewMessages();
      }
    });

    return () => {
      clearInterval(intervalId);
      subscription.remove();
    };
  }, [conversationId, loading, syncNewMessages]);

  // Real-time WebSocket synchronization via chatSocket
  useEffect(() => {
    if (!user?.id || !conversationId) return;

    const releaseSocket = chatSocket.acquire(user.id);

    const unsubNewMsg = chatSocket.on('message:new', (payload: any) => {
      if (!payload || !conversationId) return;
      const targetConvId = payload.conversationId || payload.conversation_id;
      if (targetConvId !== conversationId) return;

      const newMsg: ChatMessage = {
        id: payload.id || `msg_${Date.now()}`,
        clientMessageId: payload.clientMessageId || payload.client_message_id,
        conversationId: targetConvId,
        senderId: payload.senderId || payload.sender_id,
        body: payload.body || '',
        createdAt: payload.createdAt || payload.created_at || new Date().toISOString(),
        seq: payload.seq,
        status: 'sent',
      };

      setMessages((prev) => {
        const updated = [...prev];
        const matchIndex = updated.findIndex((m) => {
          if (m.id === newMsg.id) return true;
          if (newMsg.clientMessageId) {
            return m.clientMessageId === newMsg.clientMessageId || m.id === newMsg.clientMessageId;
          }
          return false;
        });

        if (matchIndex >= 0) {
          updated[matchIndex] = newMsg;
        } else {
          updated.push(newMsg);
        }
        return sortMessagesChronologically(updated);
      });

      if (newMsg.seq) {
        try {
          const s = BigInt(newMsg.seq);
          const currentMax = lastSyncedSeqRef.current ? BigInt(lastSyncedSeqRef.current) : 0n;
          if (s > currentMax) lastSyncedSeqRef.current = s.toString();
          if (newMsg.senderId !== user.id) {
            chatService.markAsRead(conversationId, Number(s)).catch(() => {});
          }
        } catch {}
      }
    });

    const unsubPresence = chatSocket.on('user:presence', (payload: any) => {
      if (!organizerUserId || !payload?.userId) return;
      if (String(payload.userId) === String(organizerUserId)) {
        setOrganizerPresence({
          online: Boolean(payload.online),
          lastSeenAt: payload.lastSeenAt || null,
        });
      }
    });

    return () => {
      unsubNewMsg();
      unsubPresence();
      releaseSocket();
    };
  }, [user?.id, conversationId, organizerUserId]);

  // 4. Load Older Messages (Pagination with beforeSeq)
  const handleLoadOlder = async () => {
    if (!conversationId || loadingOlder || !hasMoreOlder || !nextBeforeSeq) return;
    const currentSeq = topicRequestIdRef.current;
    const requestAccountId = activeUserRef.current;

    setLoadingOlder(true);
    try {
      const older = await chatService.getMessages(conversationId, {
        beforeSeq: nextBeforeSeq,
        limit: 20,
      });

      if (topicRequestIdRef.current !== currentSeq || activeUserRef.current !== requestAccountId) {
        return;
      }

      // Prepend older messages chronologically
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const newOlder = older.messages.filter((m) => !existingIds.has(m.id));
        return sortMessagesChronologically([...newOlder, ...prev]);
      });

      setHasMoreOlder(older.hasMore);
      setNextBeforeSeq(older.nextBeforeSeq || null);
    } catch {
      Alert.alert('Lỗi', 'Không thể tải tin nhắn cũ hơn.');
    } finally {
      setLoadingOlder(false);
    }
  };

  // 5. Send message to conversation
  const handleSendMessage = async (overrideText?: string) => {
    const isQuickChip = typeof overrideText === 'string';
    const textToSend = (isQuickChip ? overrideText : inputText).trim();
    if (!textToSend || sending || loading) return;

    if (!user?.id) {
      Alert.alert('Yêu cầu đăng nhập', 'Vui lòng đăng nhập để gửi tin nhắn đến Ban tổ chức.');
      return;
    }

    if (!conversationId) {
      Alert.alert('Chưa sẵn sàng', 'Đang thiết lập phiên hội thoại với Ban tổ chức. Vui lòng thử lại sau giây lát.');
      return;
    }

    const currentSendId = ++activeSendIdRef.current;
    const currentTopicSeq = topicRequestIdRef.current;
    const actionAccountId = user.id;

    const optimisticId = `cmsg_${Date.now()}`;
    const optimisticMessage: ChatMessage = {
      id: optimisticId,
      clientMessageId: optimisticId,
      conversationId,
      senderId: user.id,
      senderName: user.fullName || 'Bạn',
      senderRole: 'ATTENDEE',
      body: textToSend,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    if (!isQuickChip) {
      setInputText('');
    }
    setSending(true);

    try {
      const confirmed = await chatService.sendMessage(conversationId, textToSend, optimisticId);

      // Verify session and topic haven't changed while sending
      if (topicRequestIdRef.current !== currentTopicSeq || activeUserRef.current !== actionAccountId) {
        return;
      }

      setMessages((prev) => {
        // If polling already added or replaced this message with server ID:
        const alreadyHasServerId = prev.some((m) => m.id === confirmed.id);
        let updated: ChatMessage[];
        if (alreadyHasServerId) {
          updated = prev.filter((m) => m.id !== optimisticId);
        } else {
          updated = prev.map((m) => {
            if (
              m.id === optimisticId ||
              (confirmed.clientMessageId && m.clientMessageId === confirmed.clientMessageId)
            ) {
              return {
                ...m,
                ...confirmed,
                id: confirmed.id,
                clientMessageId: confirmed.clientMessageId || optimisticId,
                status: 'sent',
              };
            }
            return m;
          });
        }
        return sortMessagesChronologically(updated);
      });

      // NOTE: Polling cursor lastSyncedSeqRef is NOT pushed here.
      // Keeping it decoupled from sent message response guarantees that any
      // concurrent messages from the organizer are not skipped in the next poll.
    } catch (err: unknown) {
      if (topicRequestIdRef.current === currentTopicSeq && activeUserRef.current === actionAccountId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticId ? { ...m, status: 'error' } : m))
        );
        const status = err instanceof HttpError ? err.status : (err as { status?: number })?.status;
        if (status === 429) {
          Alert.alert(
            'Đã đạt giới hạn tin nhắn',
            'Bạn đã gửi tối đa 3 tin nhắn khi chưa mua vé. Vui lòng đợi Ban tổ chức phản hồi để tiếp tục nhắn tin.'
          );
        } else if (status === 409) {
          Alert.alert(
            'Hội thoại đã đóng',
            'Cuộc hội thoại này đã được đóng hoặc lưu trữ nên không thể gửi thêm tin nhắn.'
          );
        } else if (status === 403) {
          Alert.alert(
            'Không thể gửi tin nhắn',
            err instanceof Error && err.message
              ? err.message
              : 'Bạn không có quyền gửi tin nhắn trong cuộc hội thoại này.'
          );
        } else {
          Alert.alert('Lỗi gửi tin', 'Không thể chuyển tin nhắn đến Ban tổ chức lúc này.');
        }
      }
    } finally {
      // Only end sending state if this request still belongs to the current topic and is the active send operation
      if (
        topicRequestIdRef.current === currentTopicSeq &&
        activeSendIdRef.current === currentSendId &&
        activeUserRef.current === actionAccountId
      ) {
        setSending(false);
      }
    }
  };

  const isSendDisabled = !inputText.trim() || sending || loading || !conversationId;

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

        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {event?.title || 'Ban tổ chức sự kiện'}
          </Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                organizerPresence?.online ? styles.onlineDot : styles.offlineDot,
              ]}
            />
            <Text style={styles.statusText}>
              {organizerPresence
                ? organizerPresence.online
                  ? 'Đang hoạt động'
                  : 'Ngoại tuyến'
                : 'Kênh hỗ trợ Ban tổ chức'}
            </Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#6366F1" />
            <Text style={styles.centerText}>Đang nạp kênh trao đổi...</Text>
          </View>
        ) : errorMsg && messages.length === 0 ? (
          <View style={styles.centerBox}>
            <AlertCircle size={44} color="#EF4444" />
            <Text style={styles.errorTitle}>Không thể kết nối hội thoại</Text>
            <Text style={styles.centerText}>{errorMsg}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => loadConversationForTopic('TICKET_INFO')}
              activeOpacity={0.8}
            >
              <RefreshCw size={16} color="#FFFFFF" />
              <Text style={styles.retryBtnText}>Thử lại</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messagesContainer}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            ListHeaderComponent={
              <View>
                {hasMoreOlder && (
                  <TouchableOpacity
                    style={styles.loadOlderBtn}
                    onPress={handleLoadOlder}
                    disabled={loadingOlder}
                    activeOpacity={0.8}
                  >
                    {loadingOlder ? (
                      <ActivityIndicator size="small" color="#818CF8" />
                    ) : (
                      <View style={styles.loadOlderRow}>
                        <ChevronUp size={16} color="#818CF8" />
                        <Text style={styles.loadOlderText}>Tải tin nhắn cũ hơn</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                )}
                <View style={styles.bannerNotice}>
                  <MessageSquare size={16} color="#818CF8" />
                  <Text style={styles.bannerNoticeText}>
                    Bạn đang nhắn tin trực tiếp với Ban tổ chức sự kiện <Text style={{ fontWeight: '700' }}>{event?.title || 'này'}</Text>.
                    Phản hồi từ Ban tổ chức sẽ hiển thị tại đây.
                  </Text>
                </View>
              </View>
            }
            renderItem={({ item }) => {
              const isMe = item.senderId === user?.id || item.senderRole === 'ATTENDEE';
              return (
                <View
                  style={[
                    styles.messageRow,
                    isMe ? styles.messageRowUser : styles.messageRowOrganizer,
                  ]}
                >
                  {!isMe && (
                    <View style={styles.organizerAvatar}>
                      <Building size={16} color="#818CF8" />
                    </View>
                  )}

                  <View
                    style={[
                      styles.messageBubble,
                      isMe ? styles.bubbleUser : styles.bubbleOrganizer,
                      item.status === 'error' && styles.bubbleError,
                    ]}
                  >
                    {!isMe && (
                      <Text style={styles.senderName}>Ban tổ chức</Text>
                    )}
                    <Text style={[styles.messageText, isMe ? styles.textUser : styles.textOrganizer]}>
                      {item.body}
                    </Text>
                    <Text style={[styles.messageTime, isMe ? styles.messageTimeUser : styles.messageTimeOrganizer]}>
                      {item.createdAt ? new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}
                      {item.status === 'sending' ? ' • Đang gửi...' : ''}
                      {item.status === 'error' ? ' • Lỗi' : ''}
                    </Text>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyMessagesBox}>
                <MessageSquare size={36} color="#475569" />
                <Text style={styles.emptyMessagesText}>Chưa có tin nhắn nào trong chủ đề này.</Text>
                <Text style={styles.emptyMessagesSubtext}>Hãy nhập câu hỏi bên dưới để gửi đến Ban tổ chức.</Text>
              </View>
            }
          />
        )}

        {/* Quick Question Suggestion Chips (above input bar) */}
        <View style={styles.topicsContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topicsScroll}>
            {QUICK_QUESTION_CHIPS.map((chip) => (
              <TouchableOpacity
                key={chip.id}
                style={styles.topicChip}
                onPress={() => handleSendMessage(chip.prompt)}
                disabled={sending || loading || !conversationId || !user?.id}
                activeOpacity={0.7}
              >
                <Text style={styles.topicChipText}>{chip.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Input Bar */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder={
              !user?.id
                ? 'Đăng nhập để gửi tin nhắn...'
                : loading
                ? 'Đang thiết lập phiên...'
                : 'Gửi câu hỏi tới Ban tổ chức...'
            }
            placeholderTextColor="#64748B"
            multiline
            maxLength={1000}
            editable={!sending && !loading && Boolean(conversationId) && Boolean(user?.id)}
          />

          <TouchableOpacity
            style={[
              styles.sendBtn,
              isSendDisabled && styles.sendBtnDisabled,
            ]}
            onPress={() => handleSendMessage()}
            disabled={isSendDisabled}
            activeOpacity={0.8}
            accessibilityLabel="Gửi tin nhắn"
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Send size={18} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleBox: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  onlineDot: {
    backgroundColor: '#10B981',
  },
  offlineDot: {
    backgroundColor: '#94A3B8',
  },
  statusText: {
    fontSize: 11,
    color: '#64748B',
  },
  topicsContainer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingVertical: 8,
  },
  topicsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  topicChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  topicChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  messagesContainer: {
    padding: 16,
    gap: 12,
  },
  loadOlderBtn: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loadOlderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loadOlderText: {
    fontSize: 12,
    color: '#4F46E5',
    fontWeight: '600',
  },
  bannerNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  bannerNoticeText: {
    fontSize: 12,
    color: '#334155',
    flex: 1,
    lineHeight: 18,
  },
  messageRow: {
    flexDirection: 'row',
    marginVertical: 4,
    gap: 8,
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowOrganizer: {
    justifyContent: 'flex-start',
  },
  organizerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
  },
  messageBubble: {
    maxWidth: '75%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  bubbleUser: {
    backgroundColor: '#4F46E5',
    borderBottomRightRadius: 4,
  },
  bubbleOrganizer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
  },
  bubbleError: {
    borderColor: '#EF4444',
  },
  senderName: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
    marginBottom: 2,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  textUser: {
    color: '#FFFFFF',
  },
  textOrganizer: {
    color: '#0F172A',
  },
  messageTime: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  messageTimeUser: {
    color: '#C7D2FE',
  },
  messageTimeOrganizer: {
    color: '#64748B',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerText: {
    fontSize: 14,
    color: '#64748B',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#DC2626',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  emptyMessagesBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 8,
  },
  emptyMessagesText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  emptyMessagesSubtext: {
    fontSize: 12,
    color: '#64748B',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10,
  },
  textInput: {
    flex: 1,
    maxHeight: 100,
    minHeight: 40,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#CBD5E1',
    opacity: 0.5,
  },
});
