/**
 * AI Assistant Chat Screen for Prestige Planner Mobile
 *
 * Implements conversational AI interface connected to Backend AI Service:
 * - Intelligent attendee support (booking, VietQR, check-in, policies)
 * - DeepSeek / Gemini inference via AI backend
 * - Live execution status (QUEUED -> RUNNING -> SUCCEEDED)
 * - User AI quota & remaining daily runs display (GET /api/v1/ai/usage/me)
 * - Helpful / Not Helpful feedback rating (POST /api/v1/ai/feedback)
 * - Run cancellation & retry capabilities
 * - Direct handover to Event Organizer chat
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Send,
  Bot,
  User,
  ArrowRight,
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
  X,
  BookOpen,
} from 'lucide-react-native';
import { aiService, AI_DEFAULT_SUGGESTIONS } from '../../services/aiService';
import { chatSocket } from '../../services/chatSocket';
import { ChatMessage, AiUsageResponse, AiRunProjection } from '../../types/backendDtos';
import { useAuth } from '../../features/auth/useAuth';

export default function AiChatScreen() {
  const router = useRouter();
  const { eventId, initialPrompt } = useLocalSearchParams<{
    eventId?: string;
    initialPrompt?: string;
  }>();
  const { user } = useAuth();

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AiRunProjection | null>(null);
  const [usage, setUsage] = useState<AiUsageResponse | null>(null);
  const [ratedMessages, setRatedMessages] = useState<Record<string, 'HELPFUL' | 'NOT_HELPFUL'>>({});

  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  // Fetch user daily quota and usage statistics
  const fetchUsage = useCallback(async () => {
    try {
      const data = await aiService.getAiUsage();
      if (data) {
        setUsage(data);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const handleSend = useCallback(
    async (textToSend?: string, convIdOverride?: string) => {
      const text = (textToSend || inputText).trim();
      const activeConvId = convIdOverride || conversationId;

      if (!text || !activeConvId || sending) return;

      setInputText('');
      setSending(true);
      setRunStatus('QUEUED');

      const tempUserMsg: ChatMessage = {
        id: `temp_${Date.now()}`,
        conversationId: activeConvId,
        body: text,
        createdAt: new Date().toISOString(),
        status: 'sending',
        senderRole: 'ATTENDEE',
      };

      setMessages((prev) => [...prev, tempUserMsg]);

      try {
        const result = await aiService.askAi(activeConvId, text, eventId, {
          onStatusChange: (status) => setRunStatus(status),
        });

        if (result.run) {
          setActiveRun(result.run);
        }

        setMessages((prev) => {
          const filtered = prev.filter((m) => m.id !== tempUserMsg.id);
          return [...filtered, result.userMessage, result.assistantMessage];
        });

        // Decrement local quota count
        setUsage((prev) =>
          prev
            ? {
                ...prev,
                remainingRuns: Math.max(0, prev.remainingRuns - 1),
                requestCount: prev.requestCount + 1,
              }
            : null
        );
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `ai_err_${Date.now()}`,
            conversationId: activeConvId,
            body: 'Rất tiếc, đã có lỗi khi kết nối tới trợ lý AI. Vui lòng bấm thử lại hoặc liên hệ Ban tổ chức.',
            createdAt: new Date().toISOString(),
            status: 'error',
            senderRole: 'ASSISTANT',
            senderName: 'Prestige AI Assistant',
          },
        ]);
      } finally {
        setSending(false);
        setRunStatus(null);
      }
    },
    [inputText, conversationId, sending, eventId]
  );

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;

  // Acquire Socket.IO connection for authenticated user (matches Web useAiConversation)
  useEffect(() => {
    if (!user?.id) return;
    const release = chatSocket.acquire(String(user.id));
    return () => {
      release();
    };
  }, [user?.id]);

  // Real-time message & run status subscriptions via Socket.IO
  useEffect(() => {
    if (!conversationId) return;

    const unsubMsg = chatSocket.on('message:new', (data: any) => {
      const msg = data?.message;
      if (
        msg &&
        (msg.conversation_id === conversationId || msg.conversationId === conversationId) &&
        (msg.sender_role === 'AI_ASSISTANT' ||
          msg.senderRole === 'AI_ASSISTANT' ||
          msg.sender_role === 'ASSISTANT' ||
          msg.senderRole === 'ASSISTANT')
      ) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          const newAiMsg: ChatMessage = {
            id: msg.id,
            conversationId,
            body: msg.body,
            senderRole: 'ASSISTANT',
            senderName: 'Prestige AI Assistant',
            createdAt: msg.created_at || msg.createdAt || new Date().toISOString(),
            status: 'sent',
            seq: msg.seq,
            payload: msg.payload,
            runId: msg.payload?.runId,
          };
          return [...prev, newAiMsg];
        });
        setSending(false);
        setRunStatus(null);
      }
    });

    const unsubStatus = chatSocket.on('ai:status', (data: any) => {
      if (
        (data?.conversation_id === conversationId || data?.conversationId === conversationId) &&
        data?.status
      ) {
        setRunStatus(data.status);
      }
    });

    return () => {
      unsubMsg();
      unsubStatus();
    };
  }, [conversationId]);

  // Initialize AI session, load message history & capabilities
  useEffect(() => {
    let isMounted = true;
    const userName = user?.fullName || 'bạn';
    const initialText = initialPrompt?.trim();

    const initSession = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const conv = await aiService.startAiConversation(eventId);
        if (!isMounted) return;
        setConversationId(conv.id);

        // Load existing conversation message history from backend
        const history = await aiService.getConversationHistory(conv.id, 50);
        if (!isMounted) return;

        if (history.length > 0) {
          setMessages(history);
        } else {
          const welcomeMsg: ChatMessage = {
            id: 'ai_welcome',
            conversationId: conv.id,
            body:
              'Xin chào **' +
              userName +
              '**! 👋 Tôi là trợ lý ảo **Prestige AI**.\n\n' +
              'Tôi có thể giải đáp thắc mắc về sự kiện, hướng dẫn đặt vé, thanh toán VietQR và hướng dẫn check-in tại cổng.',
            createdAt: new Date().toISOString(),
            status: 'sent',
            senderRole: 'ASSISTANT',
            senderName: 'Prestige AI Assistant',
          };
          setMessages([welcomeMsg]);
        }

        if (initialText) {
          handleSendRef.current(initialText, conv.id);
        }
      } catch {
        if (isMounted) {
          setMessages([
            {
              id: 'ai_init_err',
              conversationId: '',
              body: 'Không thể kết nối đến Trợ lý AI. Vui lòng kiểm tra kết nối mạng và thử lại.',
              createdAt: new Date().toISOString(),
              status: 'error',
              senderRole: 'ASSISTANT',
              senderName: 'Prestige AI Assistant',
            },
          ]);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initSession();
    fetchUsage();

    return () => {
      isMounted = false;
    };
  }, [eventId, user, user?.fullName, initialPrompt, fetchUsage]);

  // Cancel in-progress AI run
  const handleCancelRun = async () => {
    if (conversationId && activeRun?.id) {
      await aiService.cancelAiRun(conversationId, activeRun.id);
    }
    setSending(false);
    setRunStatus(null);
  };

  // Submit feedback rating to backend
  const handleFeedback = async (msgId: string, runId: string, rating: 'HELPFUL' | 'NOT_HELPFUL') => {
    setRatedMessages((prev) => ({ ...prev, [msgId]: rating }));
    try {
      await aiService.submitFeedback({
        runId,
        rating,
        reasonCode: rating === 'NOT_HELPFUL' ? 'INCORRECT' : undefined,
      });
    } catch {
      // Non-blocking
    }
  };

  const handleHandover = () => {
    if (eventId) {
      router.push({
        pathname: '/chat/[eventId]',
        params: { eventId },
      });
    } else {
      router.push('/chat' as any);
    }
  };

  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
            <ArrowLeft size={22} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerTitleContainer}>
            <View style={styles.aiBadge}>
              <Bot size={16} color="#7C3AED" />
              <Text style={styles.aiBadgeText}>Prestige AI</Text>
            </View>
          </View>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.authGateContainer}>
          <View style={styles.authGateIconBox}>
            <Bot size={44} color="#7C3AED" />
          </View>
          <Text style={styles.authGateTitle}>Đăng nhập để trò chuyện với AI</Text>
          <Text style={styles.authGateSubtitle}>
            Trợ lý ảo Prestige AI hỗ trợ giải đáp thắc mắc sự kiện, đặt vé và thanh toán 24/7 dành riêng cho thành viên.
          </Text>
          <TouchableOpacity
            style={styles.authGateLoginBtn}
            onPress={() => router.push('/auth/login' as any)}
            activeOpacity={0.85}
          >
            <Text style={styles.authGateLoginBtnText}>Đăng nhập ngay</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.authGateBackBtn}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <Text style={styles.authGateBackBtnText}>Quay lại</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
          <ArrowLeft size={22} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.headerTitleContainer}>
          <View style={styles.aiBadge}>
            <Bot size={16} color="#7C3AED" />
            <Text style={styles.aiBadgeText}>Prestige AI</Text>
            {usage !== null && (
              <View style={styles.quotaPill}>
                <Text style={styles.quotaPillText}>{usage.remainingRuns} lượt</Text>
              </View>
            )}
          </View>
          <Text style={styles.headerSubtitle}>Trợ lý sự kiện thông minh</Text>
        </View>

        {Boolean(eventId) && (
          <TouchableOpacity
            style={styles.organizerButton}
            onPress={handleHandover}
            activeOpacity={0.8}
          >
            <MessageSquare size={16} color="#4F46E5" />
            <Text style={styles.organizerButtonText}>Gặp BTC</Text>
          </TouchableOpacity>
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.chatArea}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.loadingText}>Đang khởi tạo trợ lý AI...</Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messageList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            renderItem={({ item }) => {
              const isUser = item.senderRole === 'ATTENDEE';
              const rating = ratedMessages[item.id];
              const citations = item.payload?.citations || [];

              return (
                <View style={[styles.messageRow, isUser ? styles.userRow : styles.assistantRow]}>
                  {!isUser && (
                    <View style={styles.botAvatar}>
                      <Bot size={18} color="#FFFFFF" />
                    </View>
                  )}

                  <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]}>
                    <Text style={[styles.messageText, isUser ? styles.userText : styles.assistantText]}>
                      {item.body}
                    </Text>

                    {/* Citations / Evidence Tags */}
                    {citations.length > 0 && (
                      <View style={styles.citationBox}>
                        <BookOpen size={12} color="#6B7280" />
                        <Text style={styles.citationText} numberOfLines={1}>
                          Nguồn: {citations.map((c) => c.title || 'Cơ sở tri thức').join(', ')}
                        </Text>
                      </View>
                    )}

                    {/* Feedback Rating & Handover Actions for AI Responses */}
                    {!isUser && item.id !== 'ai_welcome' && item.status !== 'error' && (
                      <View style={styles.feedbackFooter}>
                        <View style={styles.feedbackButtons}>
                          {rating ? (
                            <Text style={styles.ratedText}>
                              {rating === 'HELPFUL' ? '✓ Đã đánh giá hữu ích' : '✓ Cảm ơn góp ý của bạn'}
                            </Text>
                          ) : (
                            <>
                              <Text style={styles.feedbackPrompt}>Câu trả lời có ích?</Text>
                              <TouchableOpacity
                                style={styles.thumbBtn}
                                onPress={() => handleFeedback(item.id, item.runId || item.id, 'HELPFUL')}
                                activeOpacity={0.7}
                              >
                                <ThumbsUp size={14} color="#64748B" />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.thumbBtn}
                                onPress={() => handleFeedback(item.id, item.runId || item.id, 'NOT_HELPFUL')}
                                activeOpacity={0.7}
                              >
                                <ThumbsDown size={14} color="#64748B" />
                              </TouchableOpacity>
                            </>
                          )}
                        </View>

                        <View style={styles.handoverPrompt}>
                          <TouchableOpacity
                            style={styles.handoverAction}
                            onPress={handleHandover}
                            activeOpacity={0.8}
                          >
                            <MessageSquare size={13} color="#7C3AED" />
                            <Text style={styles.handoverActionText}>Cần hỗ trợ sâu hơn? Gặp BTC</Text>
                            <ArrowRight size={13} color="#7C3AED" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}

                    {/* Retry Button on Error */}
                    {item.status === 'error' && (
                      <TouchableOpacity
                        style={styles.retryButton}
                        onPress={() => {
                          const lastUser = [...messages].reverse().find((m) => m.senderRole === 'ATTENDEE');
                          if (lastUser) {
                            handleSend(lastUser.body);
                          }
                        }}
                        activeOpacity={0.8}
                      >
                        <RotateCcw size={13} color="#DC2626" />
                        <Text style={styles.retryButtonText}>Thử lại lượt hỏi</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {isUser && (
                    <View style={styles.userAvatar}>
                      <User size={16} color="#FFFFFF" />
                    </View>
                  )}
                </View>
              );
            }}
            ListFooterComponent={
              sending ? (
                <View style={styles.typingIndicator}>
                  <Bot size={16} color="#7C3AED" />
                  <Text style={styles.typingText}>
                    {runStatus === 'RUNNING'
                      ? 'Prestige AI đang suy nghĩ...'
                      : runStatus === 'QUEUED'
                      ? 'Đang xếp hàng yêu cầu...'
                      : 'Đang xử lý câu trả lời...'}
                  </Text>
                  <ActivityIndicator size="small" color="#7C3AED" />

                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={handleCancelRun}
                    activeOpacity={0.7}
                  >
                    <X size={13} color="#64748B" />
                    <Text style={styles.cancelButtonText}>Hủy</Text>
                  </TouchableOpacity>
                </View>
              ) : null
            }
          />
        )}

        {/* Suggestion Chips */}
        {messages.length <= 2 && (
          <View style={styles.suggestionsContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestionsScroll}>
              {AI_DEFAULT_SUGGESTIONS.map((sug) => (
                <TouchableOpacity
                  key={sug.id}
                  style={styles.suggestionChip}
                  onPress={() => handleSend(sug.prompt)}
                  disabled={sending}
                  activeOpacity={0.8}
                >
                  <Text style={styles.suggestionChipText}>{sug.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Input Bar */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder="Hỏi trợ lý AI bất kỳ điều gì..."
            placeholderTextColor="#94A3B8"
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={1000}
            editable={!sending}
          />

          <TouchableOpacity
            style={[styles.sendButton, (!inputText.trim() || sending) && styles.sendButtonDisabled]}
            onPress={() => handleSend()}
            disabled={!inputText.trim() || sending}
            activeOpacity={0.8}
          >
            <Send size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    padding: 6,
    marginRight: 8,
  },
  headerTitleContainer: {
    flex: 1,
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiBadgeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  quotaPill: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  quotaPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#7C3AED',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  organizerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
  },
  organizerButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4F46E5',
  },
  chatArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#64748B',
  },
  messageList: {
    padding: 16,
    gap: 14,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  assistantRow: {
    justifyContent: 'flex-start',
  },
  botAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  userAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
  },
  userBubble: {
    backgroundColor: '#4F46E5',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 21,
  },
  userText: {
    color: '#FFFFFF',
  },
  assistantText: {
    color: '#1E293B',
  },
  citationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  citationText: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
  },
  feedbackFooter: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  feedbackButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedbackPrompt: {
    fontSize: 11,
    color: '#94A3B8',
  },
  thumbBtn: {
    padding: 4,
    borderRadius: 4,
    backgroundColor: '#F8FAFC',
  },
  ratedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  handoverPrompt: {
    marginTop: 2,
  },
  handoverAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  handoverActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7C3AED',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#FEE2E2',
  },
  retryButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 4,
  },
  typingText: {
    fontSize: 13,
    color: '#64748B',
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    marginLeft: 4,
  },
  cancelButtonText: {
    fontSize: 11,
    color: '#64748B',
  },
  suggestionsContainer: {
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  suggestionsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  suggestionChipText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#CBD5E1',
  },
  authGateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  authGateIconBox: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  authGateTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  authGateSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 16,
  },
  authGateLoginBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 24,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  authGateLoginBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  authGateBackBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  authGateBackBtnText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '600',
  },
});
