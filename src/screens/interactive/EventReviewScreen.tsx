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
  MapPin,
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
  const [activeEventDate, setActiveEventDate] = useState<string | undefined>(params.eventDate);
  const [activeEventVenue, setActiveEventVenue] = useState<string | undefined>(undefined);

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
    setActiveEventDate(event.eventDate);
    setActiveEventVenue(event.eventVenue);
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

  const pendingCount = reviewableEvents.filter((e) => !e.hasReviewed).length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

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
          {isListMode && !activeEventId ? 'Sự kiện có thể đánh giá' : 'Đánh giá sự kiện'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* LIST MODE: Reviewable Events List */}
      {isListMode && !activeEventId ? (
        <View style={{ flex: 1 }}>
          {loadingList ? (
            <View style={styles.centerBox}>
              <View style={styles.loadingIconCircle}>
                <ActivityIndicator size="large" color="#4F46E5" />
              </View>
              <Text style={styles.loadingText}>Đang tải danh sách sự kiện...</Text>
            </View>
          ) : listError ? (
            <View style={styles.centerBox}>
              <View style={styles.errorIconCircle}>
                <AlertCircle size={34} color="#EF4444" />
              </View>
              <Text style={styles.errorTitle}>Không thể tải danh sách sự kiện</Text>
              <Text style={styles.errorSubtitle}>{listError}</Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={loadReviewableList}
                activeOpacity={0.85}
              >
                <RefreshCw size={16} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={reviewableEvents}
              keyExtractor={(item) => item.eventId}
              contentContainerStyle={[
                styles.listContent,
                reviewableEvents.length === 0 && styles.listContentEmpty,
              ]}
              ListHeaderComponent={
                reviewableEvents.length > 0 ? (
                  <View style={styles.summaryBanner}>
                    <View style={styles.summaryIconBox}>
                      <Star size={18} color="#4F46E5" fill="#EEF2FF" />
                    </View>
                    <View style={styles.summaryTextCol}>
                      <Text style={styles.summaryTitle}>
                        {pendingCount > 0
                          ? `Bạn có ${pendingCount} sự kiện chưa đánh giá`
                          : 'Bạn đã đánh giá tất cả sự kiện'}
                      </Text>
                      <Text style={styles.summarySub}>
                        Chia sẻ cảm nhận để giúp ban tổ chức nâng cao chất lượng.
                      </Text>
                    </View>
                  </View>
                ) : null
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.eventItemCard}
                  onPress={() => handleSelectEvent(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.eventCardTop}>
                    <Text style={styles.eventItemTitle} numberOfLines={2}>
                      {item.eventTitle}
                    </Text>
                    {item.hasReviewed ? (
                      <View style={styles.reviewedPill}>
                        <CheckCircle2 size={13} color="#059669" />
                        <Text style={styles.reviewedPillText}>Đã đánh giá</Text>
                      </View>
                    ) : (
                      <View style={styles.pendingPill}>
                        <Sparkles size={12} color="#D97706" />
                        <Text style={styles.pendingPillText}>Chờ đánh giá</Text>
                      </View>
                    )}
                  </View>

                  {(item.eventDate || item.eventVenue) && (
                    <View style={styles.eventMetaList}>
                      {item.eventDate && (
                        <View style={styles.eventMetaRow}>
                          <Calendar size={14} color="#6366F1" />
                          <Text style={styles.eventMetaText}>
                            {formatDateWithTimezone(item.eventDate)}
                          </Text>
                        </View>
                      )}
                      {item.eventVenue && (
                        <View style={styles.eventMetaRow}>
                          <MapPin size={14} color="#64748B" />
                          <Text style={styles.eventMetaText} numberOfLines={1}>
                            {item.eventVenue}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  <View style={styles.eventCardFooter}>
                    <TouchableOpacity
                      style={[
                        styles.eventActionBtn,
                        item.hasReviewed && styles.eventActionBtnReviewed,
                      ]}
                      onPress={() => handleSelectEvent(item)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.eventActionBtnText,
                          item.hasReviewed && styles.eventActionBtnTextReviewed,
                        ]}
                      >
                        {item.hasReviewed ? 'Cập nhật đánh giá' : 'Viết đánh giá ngay'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <View style={styles.emptyIconCircle}>
                    <Sparkles size={32} color="#4F46E5" />
                  </View>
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
            {/* Event Context Card */}
            <View style={styles.eventBannerCard}>
              <Text style={styles.eventBannerTag}>SỰ KIỆN ĐÃ THAM GIA</Text>
              <Text style={styles.eventBannerTitle} numberOfLines={2}>
                {activeEventTitle}
              </Text>
              {(activeEventDate || activeEventVenue) && (
                <View style={styles.eventBannerMeta}>
                  {activeEventDate && (
                    <View style={styles.eventMetaRow}>
                      <Calendar size={13} color="#4F46E5" />
                      <Text style={styles.eventMetaText}>
                        {formatDateWithTimezone(activeEventDate)}
                      </Text>
                    </View>
                  )}
                  {activeEventVenue && (
                    <View style={styles.eventMetaRow}>
                      <MapPin size={13} color="#64748B" />
                      <Text style={styles.eventMetaText} numberOfLines={1}>
                        {activeEventVenue}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>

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
              <Text style={styles.cardSub}>Chạm vào ngôi sao tương ứng với trải nghiệm</Text>

              <View style={styles.starsContainer}>
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const isSelected = starVal <= rating;
                  return (
                    <TouchableOpacity
                      key={starVal}
                      style={styles.starBtn}
                      onPress={() => handleRatingChange(starVal)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    >
                      <Star
                        size={34}
                        strokeWidth={1.75}
                        color={isSelected ? '#F59E0B' : '#CBD5E1'}
                        fill={isSelected ? '#F59E0B' : '#F1F5F9'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.ratingDescBadge}>
                <Text style={styles.ratingDescLabel}>
                  {ratingLabels[rating] || 'Tuyệt vời'}
                </Text>
              </View>
            </View>

            {/* Unified Feedback Card */}
            <View style={styles.feedbackCard}>
              <View style={styles.feedbackSection}>
                <View style={styles.inputHeaderRow}>
                  <View style={[styles.sectionIconBadge, { backgroundColor: '#ECFDF5' }]}>
                    <ThumbsUp size={14} color="#059669" />
                  </View>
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

              <View style={styles.feedbackDivider} />

              <View style={styles.feedbackSection}>
                <View style={styles.inputHeaderRow}>
                  <View style={[styles.sectionIconBadge, { backgroundColor: '#FFFBEB' }]}>
                    <AlertTriangle size={14} color="#D97706" />
                  </View>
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

              <View style={styles.feedbackDivider} />

              <View style={styles.feedbackSection}>
                <View style={styles.inputHeaderRow}>
                  <View style={[styles.sectionIconBadge, { backgroundColor: '#EEF2FF' }]}>
                    <MessageSquare size={14} color="#4F46E5" />
                  </View>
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
            </View>

            {/* Submit Action */}
            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={handleSubmitReview}
              disabled={submitting}
              activeOpacity={0.85}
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
    paddingHorizontal: 18,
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
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
    includeFontPadding: false,
  },
  listContent: {
    padding: 18,
    gap: 14,
    paddingBottom: 32,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    gap: 12,
    marginBottom: 2,
  },
  summaryIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTextCol: {
    flex: 1,
    gap: 2,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#312E81',
  },
  summarySub: {
    fontSize: 12,
    color: '#4338CA',
    lineHeight: 17,
  },
  eventItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    gap: 12,
  },
  eventCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  eventItemTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 21,
  },
  reviewedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 20,
    gap: 4,
  },
  reviewedPillText: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 20,
    gap: 4,
  },
  pendingPillText: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
  },
  eventMetaList: {
    gap: 6,
  },
  eventMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  eventMetaText: {
    fontSize: 13,
    color: '#64748B',
    flex: 1,
  },
  eventCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  eventActionBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  eventActionBtnReviewed: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  eventActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  eventActionBtnTextReviewed: {
    color: '#059669',
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 36,
    gap: 14,
  },
  eventBannerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 4,
    borderLeftColor: '#4F46E5',
    gap: 6,
  },
  eventBannerTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
    letterSpacing: 0.5,
  },
  eventBannerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 22,
  },
  eventBannerMeta: {
    marginTop: 4,
    gap: 5,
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
    lineHeight: 18,
    flex: 1,
  },
  ratingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 8,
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
  starsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 12,
    paddingHorizontal: 18,
    gap: 10,
    marginVertical: 8,
  },
  starBtn: {
    padding: 2,
  },
  ratingDescBadge: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    width: 176,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingDescLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B45309',
    textAlign: 'center',
    includeFontPadding: false,
  },
  feedbackCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 14,
  },
  feedbackSection: {
    gap: 8,
  },
  feedbackDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  inputHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#0F172A',
    fontSize: 14,
    minHeight: 74,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    lineHeight: 20,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    height: 52,
    borderRadius: 14,
    gap: 8,
    marginTop: 6,
    shadowColor: '#4F46E5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  loadingIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '500',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 32,
    gap: 12,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#DC2626',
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
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
    gap: 8,
    marginTop: 6,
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
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  checkingReviewText: {
    color: '#4F46E5',
    fontSize: 12,
    fontWeight: '600',
  },
});
