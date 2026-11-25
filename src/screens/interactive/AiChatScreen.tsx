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
  StatusBar,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
} from 'lucide-react-native';
import {
  aiService,
  AI_DEFAULT_SUGGESTIONS,
  getAiErrorMessage,
  getHandoverErrorMessage,
  normalizeAiMessage,
} from '../../services/aiService';
import {
  HANDOVER_PARTIAL_MESSAGE,
  HANDOVER_SUMMARY_MAX_CHARS,
  handoverKeyFor,
  offersHandover,
  questionBefore,
} from '../../services/aiHandoverState';
import {
  answerSegments,
  cardLabels,
  formatCardAsOfVi,
  toRoute,
  validateCards,
} from '../../services/aiCards';
import { HttpError } from '../../services/apiClient';
import { chatSocket } from '../../services/chatSocket';
import { ChatMessage, AiUsageResponse, AiCapabilitiesResponse } from '../../types/backendDtos';
import { useAuth } from '../../features/auth/useAuth';

export default function AiChatScreen() {
  const router = useRouter();
  const { eventId } = useLocalSearchParams<{
    eventId?: string;
  }>();
  const { user } = useAuth();

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [usage, setUsage] = useState<AiUsageResponse | null>(null);
  const [capabilities, setCapabilities] = useState<AiCapabilitiesResponse | null>(null);
  const [ratedMessages, setRatedMessages] = useState<Record<string, 'HELPFUL' | 'NOT_HELPFUL'>>({});
  const [feedbackErrorId, setFeedbackErrorId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState<boolean>(false);

  const isAttendee = user?.role === 'ATTENDEE';
  const handoverEnabled = isAttendee && Boolean(capabilities?.features?.handover?.enabled);

  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const isMountedRef = useRef<boolean>(true);

  // Fetch user daily quota, usage statistics, and AI capabilities
  const fetchUsage = useCallback(async () => {
    try {
      const [usageData, capsData] = await Promise.all([
        aiService.getAiUsage(),
        aiService.getAiCapabilities(),
      ]);
      if (usageData) {
        setUsage(usageData);
      }
      if (capsData) {
        setCapabilities(capsData);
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

      setSendError(null);
      setInputText('');
      setSending(true);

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
        const result = await aiService.askAi(activeConvId, text, eventId);

        setMessages((prev) => {
          const filtered = prev.filter((m) => m.id !== tempUserMsg.id);
          return [...filtered, result.userMessage, result.assistantMessage];
        });

        if (result.assistantMessage.status !== 'error') {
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
        }
      } catch (err) {
        if (err instanceof HttpError && err.code === 'AI_AUTHORIZATION_UNAVAILABLE') {
          setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
          setInputText(text);
          setSendError(getAiErrorMessage('AI_AUTHORIZATION_UNAVAILABLE'));
        } else if (err instanceof HttpError && err.code === 'AI_CONTEXT_REVOKED') {
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== tempUserMsg.id),
            {
              id: `ai_err_${Date.now()}`,
              conversationId: activeConvId,
              body: getAiErrorMessage('AI_CONTEXT_REVOKED') || '',
              createdAt: new Date().toISOString(),
              status: 'error',
              errorCode: 'AI_CONTEXT_REVOKED',
              senderRole: 'ASSISTANT',
              senderName: 'Prestige Planner AI Assistant',
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai_err_${Date.now()}`,
              conversationId: activeConvId,
              body: 'Rất tiếc, đã có lỗi khi kết nối tới trợ lý AI. Vui lòng bấm thử lại hoặc liên hệ Ban tổ chức.',
              createdAt: new Date().toISOString(),
              status: 'error',
              senderRole: 'ASSISTANT',
              senderName: 'Prestige Planner AI Assistant',
            },
          ]);
        }
      } finally {
        setSending(false);
      }
    },
    [inputText, conversationId, sending, eventId]
  );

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
          const newAiMsg = normalizeAiMessage(
            {
              ...msg,
              senderRole: 'ASSISTANT',
            },
            conversationId,
            msg.payload?.runId
          );
          return [...prev, newAiMsg];
        });
        setSending(false);
      }
    });

    const unsubRedacted = chatSocket.on('message:redacted', (data: any) => {
      const targetId = data?.messageId;
      const targetConvId = data?.conversationId ?? data?.conversation_id;
      if (!targetId || (targetConvId && targetConvId !== conversationId)) return;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetId
            ? {
                ...m,
                contentStatus: 'REDACTED',
                body: '',
                payload: undefined,
              }
            : m
        )
      );
    });

    return () => {
      unsubMsg();
      unsubRedacted();
    };
  }, [conversationId]);

  const initSession = useCallback(async () => {
    const userName = user?.fullName || 'bạn';
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const conv = await aiService.startAiConversation(eventId);
      if (!isMountedRef.current) return;
      setConversationId(conv.id);

      // Load existing conversation message history from backend
      const history = await aiService.getConversationHistory(conv.id, 50);
      if (!isMountedRef.current) return;

      if (history.length > 0) {
        setMessages(history);
      } else {
        const welcomeMsg: ChatMessage = {
          id: 'ai_welcome',
          conversationId: conv.id,
          body:
            'Xin chào **' +
            userName +
            '**! 👋 Tôi là trợ lý ảo **Prestige Planner AI**.\n\n' +
            'Tôi có thể giải đáp thắc mắc về sự kiện, hướng dẫn đặt vé, thanh toán VietQR và hướng dẫn check-in tại cổng.',
          createdAt: new Date().toISOString(),
          status: 'sent',
          senderRole: 'ASSISTANT',
          senderName: 'Prestige Planner AI Assistant',
        };
        setMessages([welcomeMsg]);
      }
    } catch {
      if (isMountedRef.current) {
        setConversationId(null);
        setMessages([
          {
            id: 'ai_init_err',
            conversationId: '',
            body: 'Không thể kết nối đến Trợ lý AI. Vui lòng kiểm tra kết nối mạng và thử lại.',
            createdAt: new Date().toISOString(),
            status: 'error',
            senderRole: 'ASSISTANT',
            senderName: 'Prestige Planner AI Assistant',
          },
        ]);
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [eventId, user]);

  // Initialize AI session, load message history & capabilities
  useEffect(() => {
    isMountedRef.current = true;
    void initSession();
    void fetchUsage();

    return () => {
      isMountedRef.current = false;
    };
  }, [initSession, fetchUsage]);

  // Submit feedback rating to backend; only mark rated if backend confirms success
  const handleFeedback = async (msgId: string, runId: string | undefined, rating: 'HELPFUL' | 'NOT_HELPFUL') => {
    if (!runId) return;
    setFeedbackErrorId(null);
    try {
      await aiService.submitFeedback({
        runId,
        rating,
        reasonCode: rating === 'NOT_HELPFUL' ? 'INCORRECT' : undefined,
      });
      setRatedMessages((prev) => ({ ...prev, [msgId]: rating }));
    } catch {
      setFeedbackErrorId(msgId);
    }
  };

  // Decision 2026-11-26 (same as web): no dialog. Tapping "send this question to the organizer"
  // under an answer the AI could not give sends that question at once (the tap is the consent)
  // and opens the organizer chat of this Event.
  const forwardToOrganizer = useCallback(
    async (question: string, answerId: string | undefined) => {
      if (!conversationId || !eventId || !answerId || forwarding) return;
      setForwarding(true);
      try {
        const result = await aiService.handoverToHuman(
          conversationId,
          {
            eventId,
            topic: 'OTHER',
            summary: question.trim().slice(0, HANDOVER_SUMMARY_MAX_CHARS),
            shareSummary: true,
          },
          handoverKeyFor(answerId)
        );
        if (result.messageSent === true) {
          router.push({ pathname: '/chat/[eventId]', params: { eventId } });
        } else {
          Alert.alert('Chưa gửi được', HANDOVER_PARTIAL_MESSAGE);
        }
      } catch (err: unknown) {
        Alert.alert('Chưa gửi được', getHandoverErrorMessage(err));
      } finally {
        if (isMountedRef.current) setForwarding(false);
      }
    },
    [conversationId, eventId, forwarding, router]
  );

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
              <Text style={styles.aiBadgeText}>Prestige Planner AI</Text>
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
            Trợ lý ảo Prestige Planner AI hỗ trợ giải đáp thắc mắc sự kiện, đặt vé và thanh toán 24/7 dành riêng cho thành viên.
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
            <Text style={styles.aiBadgeText}>Prestige Planner AI</Text>
            {usage !== null && (
              <View style={styles.quotaPill}>
                <Text style={styles.quotaPillText}>{usage.remainingRuns} lượt</Text>
              </View>
            )}
          </View>
          <Text style={styles.headerSubtitle}>Trợ lý sự kiện thông minh</Text>
        </View>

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
              const isRedacted = item.contentStatus === 'REDACTED';
              const cards = isRedacted ? [] : validateCards(item.payload?.cards);

              return (
                <View style={[styles.messageRow, isUser ? styles.userRow : styles.assistantRow]}>
                  {!isUser && (
                    <View style={styles.botAvatar}>
                      <Bot size={18} color="#FFFFFF" />
                    </View>
                  )}

                  <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]}>
                    {isRedacted ? (
                      <Text style={styles.redactedText}>
                        Nội dung câu trả lời đã bị thu hồi.
                      </Text>
                    ) : (
                      <Text style={[styles.messageText, isUser ? styles.userText : styles.assistantText]}>
                        {isUser
                          ? item.body
                          : answerSegments(item.body ?? '').map((part, partIdx) => (
                              <Text
                                key={partIdx}
                                style={[part.bold && styles.boldText, part.italic && styles.italicText]}
                              >
                                {part.text}
                              </Text>
                            ))}
                      </Text>
                    )}

                    {/* Server-built Resource Cards */}
                    {cards.length > 0 && (
                      <View style={styles.cardsContainer}>
                        {cards.map((card, idx) => {
                          const route = toRoute(card);
                          const labels = cardLabels(card);
                          return (
                            <TouchableOpacity
                              key={`${card.type}-${card.resourceId}-${idx}`}
                              style={styles.resourceCard}
                              onPress={() => {
                                if (route) {
                                  router.push(route as any);
                                }
                              }}
                              disabled={!route}
                              activeOpacity={0.75}
                              accessibilityRole="button"
                              accessibilityLabel={`${labels.kind}: ${card.title}, trạng thái ${labels.status}`}
                            >
                              <Text style={styles.resourceCardTitle} numberOfLines={2}>
                                {card.title}
                              </Text>
                              <View style={styles.resourceCardMeta}>
                                <Text style={styles.resourceCardKind}>{labels.kind}</Text>
                                <View style={styles.resourceCardStatusBadge}>
                                  <Text style={styles.resourceCardStatusText}>{labels.status}</Text>
                                </View>
                              </View>
                              <Text style={styles.resourceCardAsOf}>
                                Cập nhật lúc {formatCardAsOfVi(card.asOf)}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    {/* Feedback Rating & Handover Actions for AI Responses */}
                    {!isUser && item.id !== 'ai_welcome' && item.status !== 'error' && (
                      <View style={styles.feedbackFooter}>
                        {Boolean(item.runId) && (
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
                                  onPress={() => handleFeedback(item.id, item.runId, 'HELPFUL')}
                                  activeOpacity={0.7}
                                >
                                  <ThumbsUp size={14} color="#64748B" />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={styles.thumbBtn}
                                  onPress={() => handleFeedback(item.id, item.runId, 'NOT_HELPFUL')}
                                  activeOpacity={0.7}
                                >
                                  <ThumbsDown size={14} color="#64748B" />
                                </TouchableOpacity>
                                {feedbackErrorId === item.id && (
                                  <Text style={styles.feedbackErrorText}>Gửi thất bại, thử lại</Text>
                                )}
                              </>
                            )}
                          </View>
                        )}

                        {handoverEnabled && offersHandover(item, Boolean(eventId)) && (
                          <View style={styles.handoverPrompt}>
                            <TouchableOpacity
                              style={styles.handoverAction}
                              onPress={() => forwardToOrganizer(questionBefore(messages, item.id), item.id)}
                              disabled={forwarding}
                              activeOpacity={0.8}
                            >
                              <MessageSquare size={13} color="#7C3AED" />
                              <Text style={styles.handoverActionText}>Gửi câu hỏi này cho Ban Tổ Chức</Text>
                              <ArrowRight size={13} color="#7C3AED" />
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    )}

                    {/* Retry Button on Error */}
                    {item.status === 'error' && (
                      <TouchableOpacity
                        style={styles.retryButton}
                        onPress={() => {
                          if (item.id === 'ai_init_err' || !conversationId) {
                            void initSession();
                            void fetchUsage();
                            return;
                          }
                          const lastUser = [...messages].reverse().find((m) => m.senderRole === 'ATTENDEE');
                          if (lastUser) {
                            handleSend(lastUser.body);
                          }
                        }}
                        activeOpacity={0.8}
                      >
                        <RotateCcw size={13} color="#DC2626" />
                        <Text style={styles.retryButtonText}>
                          {item.id === 'ai_init_err' ? 'Thử lại' : 'Thử lại lượt hỏi'}
                        </Text>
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
                <View style={[styles.messageRow, styles.assistantRow]}>
                  <View style={styles.botAvatar}>
                    <Bot size={18} color="#FFFFFF" />
                  </View>
                  <View style={[styles.bubble, styles.assistantBubble, styles.typingBubble]}>
                    <Text style={styles.typingText}>
                      Prestige Planner AI đang suy nghĩ...
                    </Text>
                  </View>
                </View>
              ) : null
            }
          />
        )}

        {/* Suggestion Chips */}
        {messages.length <= 2 && Boolean(conversationId) && (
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

        {/* Inline Send Error Banner (e.g. AI_AUTHORIZATION_UNAVAILABLE with draft kept) */}
        {Boolean(sendError) && (
          <View style={styles.sendErrorBanner}>
            <Text style={styles.sendErrorText}>{sendError}</Text>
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
            editable={!sending && Boolean(conversationId)}
          />

          <TouchableOpacity
            style={[
              styles.sendButton,
              (!inputText.trim() || sending || !conversationId) && styles.sendButtonDisabled,
            ]}
            onPress={() => handleSend()}
            disabled={!inputText.trim() || sending || !conversationId}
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
  redactedText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#64748B',
    fontStyle: 'italic',
  },
  cardsContainer: {
    marginTop: 10,
    gap: 8,
  },
  resourceCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  resourceCardTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  resourceCardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  resourceCardStatusBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  resourceCardStatusText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4338CA',
  },
  resourceCardKind: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  boldText: {
    fontWeight: '700',
  },
  italicText: {
    fontStyle: 'italic',
  },
  resourceCardAsOf: {
    fontSize: 11,
    color: '#64748B',
  },
  sendErrorBanner: {
    backgroundColor: '#FEF2F2',
    borderTopWidth: 1,
    borderTopColor: '#FECACA',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sendErrorText: {
    fontSize: 12,
    color: '#B91C1C',
    lineHeight: 18,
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
  feedbackErrorText: {
    fontSize: 11,
    color: '#DC2626',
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
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  typingText: {
    fontSize: 13,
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
