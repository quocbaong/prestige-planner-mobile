/**
 * AI Assistant Chat Screen for Prestige Planner Mobile
 *
 * Implements conversational AI interface:
 * - Intelligent attendee support (booking, VietQR, check-in, policies)
 * - Quick prompt suggestions
 * - Live typing simulation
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
  Sparkles,
  Bot,
  User,
  ArrowRight,
  MessageSquare,
} from 'lucide-react-native';
import { aiService, AI_DEFAULT_SUGGESTIONS } from '../../services/aiService';
import { ChatMessage } from '../../types/backendDtos';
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

  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  const handleSend = useCallback(async (textToSend?: string, convIdOverride?: string) => {
    const text = (textToSend || inputText).trim();
    const activeConvId = convIdOverride || conversationId;

    if (!text || !activeConvId || sending) return;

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
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai_err_${Date.now()}`,
          conversationId: activeConvId,
          body: 'Rất tiếc, đã có lỗi khi kết nối tới trợ lý AI. Vui lòng thử lại sau giây lát.',
          createdAt: new Date().toISOString(),
          status: 'sent',
          senderRole: 'ASSISTANT',
          senderName: 'Prestige AI Assistant',
        },
      ]);
    } finally {
      setSending(false);
    }
  }, [inputText, conversationId, sending, eventId]);

  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;

  // Initialize AI session
  useEffect(() => {
    let isMounted = true;
    const userName = user?.fullName || 'bạn';
    const initialText = initialPrompt?.trim();

    const initSession = async () => {
      try {
        const conv = await aiService.startAiConversation(eventId);
        if (isMounted) {
          setConversationId(conv.id);

          const welcomeMsg: ChatMessage = {
            id: 'ai_welcome',
            conversationId: conv.id,
            body:
              'Xin chào **' +
              userName +
              '**! 👋 Tôi là trợ lý ảo **Prestige AI**.\n\n' +
              'Tôi có thể giúp bạn giải đáp thắc mắc về sự kiện, hướng dẫn đặt vé, thanh toán VietQR và cách lấy mã QR check-in tại cổng.',
            createdAt: new Date().toISOString(),
            status: 'sent',
            senderRole: 'ASSISTANT',
            senderName: 'Prestige AI Assistant',
          };

          setMessages([welcomeMsg]);

          if (initialText) {
            handleSendRef.current(initialText, conv.id);
          }
        }
      } catch {
        // Fallback
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initSession();
    return () => {
      isMounted = false;
    };
  }, [eventId, user?.fullName, initialPrompt]);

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
            <Sparkles size={16} color="#7C3AED" />
            <Text style={styles.aiBadgeText}>Prestige AI</Text>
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

                    {!isUser && item.id !== 'ai_welcome' && (
                      <View style={styles.handoverPrompt}>
                        <TouchableOpacity
                          style={styles.handoverAction}
                          onPress={handleHandover}
                          activeOpacity={0.8}
                        >
                          <MessageSquare size={14} color="#7C3AED" />
                          <Text style={styles.handoverActionText}>Cần hỗ trợ sâu hơn? Nhắn tin với BTC</Text>
                          <ArrowRight size={14} color="#7C3AED" />
                        </TouchableOpacity>
                      </View>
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
                  <Text style={styles.typingText}>Prestige AI đang suy nghĩ...</Text>
                  <ActivityIndicator size="small" color="#7C3AED" />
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
  headerTitleContainer: {
    alignItems: 'center',
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  aiBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#7C3AED',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  organizerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  organizerButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  chatArea: {
    flex: 1,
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
  messageList: {
    padding: 16,
    paddingBottom: 24,
    gap: 14,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginVertical: 4,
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
  },
  userAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  userBubble: {
    backgroundColor: '#4F46E5',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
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
  handoverPrompt: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  handoverAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  handoverActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7C3AED',
    flex: 1,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 6,
  },
  typingText: {
    fontSize: 12,
    color: '#7C3AED',
    fontWeight: '500',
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
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  suggestionChipText: {
    fontSize: 12,
    color: '#334155',
    fontWeight: '500',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 10,
  },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    maxHeight: 100,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#CBD5E1',
  },
});
