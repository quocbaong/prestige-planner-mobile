/**
 * Event Reviews Screen (Milestone 5)
 * Handles:
 * - Reviewing a specific event with interactive 1-5 star rating and feedback comments
 * - Listing all reviewable events when navigated with eventId="reviewable"
 * - Submitting review to backend (POST /api/v1/attendee/reviews)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Star,
  Sparkles,
  MessageSquare,
  ThumbsUp,
  Send,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { reviewService } from '../../services/reviewService';
import { ReviewableEvent, ReviewResponse } from '../../types/backendDtos';
import { formatDateWithTimezone } from '../../utils/eventHelpers';

export default function EventReviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    eventId: string;
    eventTitle?: string;
    eventDate?: string;
  }>();

  const isListMode = params.eventId === 'reviewable';
  const targetEventId = isListMode ? null : params.eventId;

  // List mode state
  const [reviewableEvents, setReviewableEvents] = useState<ReviewableEvent[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(isListMode);
  const [listError, setListError] = useState<string | null>(null);

  // Form mode state
  const [activeEventId, setActiveEventId] = useState<string | null>(targetEventId);
  const [activeEventTitle, setActiveEventTitle] = useState<string>(
    params.eventTitle || 'Đánh giá sự kiện'
  );

  const [rating, setRating] = useState<number>(5);
  const [positiveAspects, setPositiveAspects] = useState<string>('');
  const [improvements, setImprovements] = useState<string>('');
  const [comment, setComment] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [loadingExistingReview, setLoadingExistingReview] = useState<boolean>(false);
  const [existingReview, setExistingReview] = useState<ReviewResponse | null>(null);

  // User input dirty flag & active event / request ID refs to prevent overwriting user input
  const isDirtyRef = useRef<boolean>(false);
  const activeEventIdRef = useRef<string | null>(targetEventId);
  const checkRequestIdRef = useRef<number>(0);

  // Reset form to clean default state
  const resetForm = useCallback(() => {
    isDirtyRef.current = false;
    setRating(5);
    setPositiveAspects('');
    setImprovements('');
    setComment('');
    setExistingReview(null);
  }, []);

  const handleRatingChange = (newRating: number) => {
    isDirtyRef.current = true;
    setRating(newRating);
  };

  const handlePositiveChange = (text: string) => {
    isDirtyRef.current = true;
    setPositiveAspects(text);
  };

  const handleImprovementsChange = (text: string) => {
    isDirtyRef.current = true;
    setImprovements(text);
  };

  const handleCommentChange = (text: string) => {
    isDirtyRef.current = true;
    setComment(text);
  };

  // Load reviewable events list with explicit error state
  const loadReviewableList = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const list = await reviewService.getReviewableEvents();
      setReviewableEvents(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể tải danh sách sự kiện.';
      setListError(msg);
      setReviewableEvents([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  // Check if current event already has a review
  const checkExistingReview = useCallback(
    async (eventId: string) => {
      resetForm();
      activeEventIdRef.current = eventId;
      const currentRequestId = ++checkRequestIdRef.current;
      setLoadingExistingReview(true);

      try {
        const myReviews = await reviewService.getMyReviews();
        // Guard against race conditions: if user switched events while fetching, ignore!
        if (
          checkRequestIdRef.current !== currentRequestId ||
          activeEventIdRef.current !== eventId
        ) {
          return;
        }

        const found = myReviews.find((r) => r.eventId === eventId);
        if (found) {
          setExistingReview(found);
          // Only auto-populate if user has not already started modifying the form
          if (!isDirtyRef.current) {
            setRating(Number(found.rating));
            setComment(found.comment || '');
          }
        }
        // If !found: do NOT call resetForm() - preserve any input typed while request was in-flight
      } catch {
        // Ignored: do not clear user inputs on background review lookup error
      } finally {
        if (
          checkRequestIdRef.current === currentRequestId &&
          activeEventIdRef.current === eventId
        ) {
          setLoadingExistingReview(false);
        }
      }
    },
    [resetForm]
  );

  useEffect(() => {
    if (isListMode) {
      loadReviewableList();
    } else if (targetEventId) {
      setActiveEventId(targetEventId);
      checkExistingReview(targetEventId);
    }
  }, [isListMode, targetEventId, loadReviewableList, checkExistingReview]);

  // Handle select an event from list
  const handleSelectEvent = (event: ReviewableEvent) => {
    resetForm();
    activeEventIdRef.current = event.eventId;
    setActiveEventId(event.eventId);
    setActiveEventTitle(event.eventTitle);
    checkExistingReview(event.eventId);
  };

  // Submit Review
  const handleSubmitReview = async () => {
    if (!activeEventId) return;

    if (rating < 1 || rating > 5) {
      Alert.alert('Lỗi', 'Vui lòng chọn số sao từ 1 đến 5.');
      return;
    }

    setSubmitting(true);

    // Combine structured comments
    const combinedParts: string[] = [];
    if (positiveAspects.trim()) {
      combinedParts.push(`[Điểm thích nhất]: ${positiveAspects.trim()}`);
    }
    if (improvements.trim()) {
      combinedParts.push(`[Góp ý cải thiện]: ${improvements.trim()}`);
    }
    if (comment.trim()) {
      combinedParts.push(comment.trim());
    }

    const fullComment = combinedParts.join('\n\n');

    try {
      await reviewService.submitReview({
        eventId: activeEventId,
        rating,
        comment: fullComment || undefined,
      });

      Alert.alert('Thành công', 'Cảm ơn bạn đã gửi đánh giá trải nghiệm sự kiện!', [
        {
          text: 'Đóng',
          onPress: () => {
            if (isListMode) {
              resetForm();
              setActiveEventId(null);
              loadReviewableList();
            } else {
              router.back();
            }
          },
        },
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể gửi đánh giá lúc này.';
      Alert.alert('Lỗi', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const ratingLabels: Record<number, string> = {
    1: 'Rất không hài lòng',
    2: 'Chưa hài lòng',
    3: 'Bình thường',
    4: 'Hài lòng',
    5: 'Rất tuyệt vời!',
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (isListMode && activeEventId) {
              resetForm();
              setActiveEventId(null);
            } else {
              router.back();
            }
          }}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {isListMode && !activeEventId
            ? 'Sự kiện có thể đánh giá'
            : activeEventTitle}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* LIST MODE: Reviewable Events List */}
      {isListMode && !activeEventId ? (
        <View style={{ flex: 1 }}>
          {loadingList ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#4F46E5" />
              <Text style={styles.loadingText}>Đang tải danh sách sự kiện...</Text>
            </View>
          ) : listError ? (
            <View style={styles.errorBox}>
              <AlertCircle size={44} color="#EF4444" />
              <Text style={styles.errorTitle}>Không thể tải danh sách sự kiện</Text>
              <Text style={styles.errorSubtitle}>{listError}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={loadReviewableList}
                activeOpacity={0.8}
              >
                <RefreshCw size={16} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={reviewableEvents}
              keyExtractor={(item) => item.eventId}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.eventItemCard}
                  onPress={() => handleSelectEvent(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.eventItemInfo}>
                    <Text style={styles.eventItemTitle} numberOfLines={2}>
                      {item.eventTitle}
                    </Text>
                    {item.eventDate && (
                      <View style={styles.eventItemDateRow}>
                        <Calendar size={13} color="#4F46E5" />
                        <Text style={styles.eventItemDateText}>
                          {formatDateWithTimezone(item.eventDate)}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.eventItemActionBox}>
                    {item.hasReviewed ? (
                      <View style={styles.reviewedBadge}>
                        <CheckCircle2 size={13} color="#059669" />
                        <Text style={styles.reviewedBadgeText}>Đã đánh giá</Text>
                      </View>
                    ) : (
                      <View style={styles.writeReviewBadge}>
                        <Star size={13} color="#F59E0B" fill="#F59E0B" />
                        <Text style={styles.writeReviewBadgeText}>Viết đánh giá</Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Sparkles size={40} color="#4F46E5" />
                  <Text style={styles.emptyTitle}>Chưa có sự kiện để đánh giá</Text>
                  <Text style={styles.emptySubtitle}>
                    Sau khi mua vé và tham gia các sự kiện, bạn có thể quay lại đây để chia sẻ trải nghiệm của mình.
                  </Text>
                </View>
              }
            />
          )}
        </View>
      ) : (
        /* FORM MODE: Star Rating & Feedback Form */
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {loadingExistingReview && (
              <View style={styles.checkingReviewNotice}>
                <ActivityIndicator size="small" color="#4F46E5" />
                <Text style={styles.checkingReviewText}>Đang kiểm tra lịch sử đánh giá...</Text>
              </View>
            )}

            {existingReview && (
              <View style={styles.existingNotice}>
                <CheckCircle2 size={18} color="#059669" />
                <Text style={styles.existingNoticeText}>
                  Bạn đã gửi đánh giá cho sự kiện này. Gửi lại bên dưới sẽ cập nhật đánh giá của bạn.
                </Text>
              </View>
            )}

            {/* Rating Stars Card */}
            <View style={styles.ratingCard}>
              <Text style={styles.cardHeading}>Mức độ hài lòng của bạn</Text>
              <Text style={styles.cardSub}>Chạm vào số sao để đánh giá</Text>

              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const isSelected = starVal <= rating;
                  return (
                    <TouchableOpacity
                      key={starVal}
                      style={styles.starTouch}
                      onPress={() => handleRatingChange(starVal)}
                      activeOpacity={0.7}
                    >
                      <Star
                        size={38}
                        color={isSelected ? '#F59E0B' : '#CBD5E1'}
                        fill={isSelected ? '#F59E0B' : 'transparent'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.ratingDescLabel}>
                {ratingLabels[rating] || 'Tuyệt vời'}
              </Text>
            </View>

            {/* Feedback Inputs */}
            <View style={styles.inputCard}>
              <View style={styles.inputHeaderRow}>
                <ThumbsUp size={16} color="#4F46E5" />
                <Text style={styles.inputLabel}>Điều bạn hài lòng nhất</Text>
              </View>
              <TextInput
                style={styles.textArea}
                placeholder="Ví dụ: Diễn giả chia sẻ hay, âm thanh ánh sáng sống động..."
                placeholderTextColor="#94A3B8"
                value={positiveAspects}
                onChangeText={handlePositiveChange}
                multiline
                numberOfLines={3}
              />
            </View>

            <View style={styles.inputCard}>
              <View style={styles.inputHeaderRow}>
                <AlertTriangle size={16} color="#D97706" />
                <Text style={styles.inputLabel}>Góp ý để ban tổ chức cải thiện</Text>
              </View>
              <TextInput
                style={styles.textArea}
                placeholder="Ví dụ: Thời gian check-in vào cổng cần nhanh hơn..."
                placeholderTextColor="#94A3B8"
                value={improvements}
                onChangeText={handleImprovementsChange}
                multiline
                numberOfLines={3}
              />
            </View>

            <View style={styles.inputCard}>
              <View style={styles.inputHeaderRow}>
                <MessageSquare size={16} color="#4F46E5" />
                <Text style={styles.inputLabel}>Nhận xét chung</Text>
              </View>
              <TextInput
                style={styles.textArea}
                placeholder="Chia sẻ thêm cảm nhận của bạn về sự kiện..."
                placeholderTextColor="#94A3B8"
                value={comment}
                onChangeText={handleCommentChange}
                multiline
                numberOfLines={3}
              />
            </View>

            {/* Submit Action */}
            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmitReview}
              disabled={submitting}
              activeOpacity={0.8}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Send size={18} color="#FFFFFF" />
                  <Text style={styles.submitBtnText}>
                    {existingReview ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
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
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  listContent: {
    padding: 20,
    gap: 12,
  },
  eventItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  eventItemInfo: {
    flex: 1,
    gap: 6,
  },
  eventItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  eventItemDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eventItemDateText: {
    fontSize: 12,
    color: '#64748B',
  },
  eventItemActionBox: {
    alignItems: 'flex-end',
  },
  reviewedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    gap: 5,
  },
  reviewedBadgeText: {
    color: '#059669',
    fontSize: 12,
    fontWeight: '600',
  },
  writeReviewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    gap: 5,
  },
  writeReviewBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 20,
    gap: 16,
  },
  existingNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  existingNoticeText: {
    color: '#065F46',
    fontSize: 13,
    flex: 1,
  },
  ratingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardSub: {
    fontSize: 12,
    color: '#64748B',
  },
  starsRow: {
    flexDirection: 'row',
    gap: 12,
    marginVertical: 10,
  },
  starTouch: {
    padding: 4,
  },
  ratingDescLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#D97706',
  },
  inputCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  inputHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    color: '#0F172A',
    fontSize: 14,
    minHeight: 70,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    height: 52,
    borderRadius: 12,
    gap: 8,
    marginTop: 8,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#64748B',
    fontSize: 14,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#EF4444',
    textAlign: 'center',
  },
  errorSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 10,
    gap: 8,
    marginTop: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  checkingReviewNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    borderRadius: 10,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    marginBottom: 4,
  },
  checkingReviewText: {
    color: '#4F46E5',
    fontSize: 12,
    fontWeight: '600',
  },
});
