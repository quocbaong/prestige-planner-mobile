/**
 * Support & FAQ Screen (Milestone 5)
 * Displays attendee help center, FAQ accordion, VietQR payment instructions,
 * refund policies, and official contact channels.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SUPPORT_EMAIL } from '@/config/support';
import {
  ArrowLeft,
  HelpCircle,
  Phone,
  Mail,
  Clock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';

interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

const FAQ_DATA: FAQItem[] = [
  {
    id: 'faq-1',
    category: 'Thanh toán',
    question: 'Làm thế nào để thanh toán vé qua VietQR PayOS?',
    answer:
      'Khi chọn hình thức chuyển khoản ngân hàng, hệ thống sẽ tự động tạo một mã VietQR kèm số tài khoản và nội dung chuyển khoản chính xác. Bạn mở ứng dụng ngân hàng bất kỳ, quét mã QR và xác nhận chuyển khoản. Hệ thống sẽ tự động nhận diện giao dịch và cấp vé cho bạn trong vòng 3 đến 5 giây.',
  },
  {
    id: 'faq-2',
    category: 'Thanh toán',
    question: 'Tôi đã chuyển tiền nhưng màn hình chưa báo thành công?',
    answer:
      'Đôi khi mạng liên ngân hàng có thể trễ vài phút. Hệ thống cung cấp nút "Kiểm tra thanh toán" để bạn chủ động đối soát. Nếu hết thời gian 30 phút mà đơn hàng chuyển sang trạng thái "Chờ hậu kiểm", hệ thống kiểm tra tự động vẫn tiếp tục đối soát và bảo toàn số tiền của bạn.',
  },
  {
    id: 'faq-3',
    category: 'Vé & Check-in',
    question: 'Làm sao để xuất mã QR check-in tại cổng sự kiện?',
    answer:
      'Bạn vào mục "Vé của tôi", chọn vé sự kiện muốn tham dự và nhấn "Xem mã QR Check-in". Màn hình sẽ tự động tăng sáng tối đa để máy quét tại cổng đọc mã dễ dàng nhất. Mỗi vé chỉ được quét qua cổng thành công 1 lần.',
  },
  {
    id: 'faq-4',
    category: 'Vé & Check-in',
    question: 'Nếu đến sự kiện bị mất sóng hoặc nghẽn mạng thì sao?',
    answer:
      'Ứng dụng tích hợp công nghệ Safe Offline Pass. Danh sách vé của bạn được lưu an toàn trên máy khi có mạng. Khi mất kết nối hoặc bật chế độ máy bay, bạn vẫn mở được cuống vé kèm nhãn cảnh báo ngoại tuyến để ban tổ chức kiểm tra đối soát tại cổng.',
  },
  {
    id: 'faq-5',
    category: 'Hoàn vé',
    question: 'Chính sách hủy vé và hoàn tiền như thế nào?',
    answer:
      'Chính sách hoàn tiền phụ thuộc vào quy định cụ thể của từng Ban tổ chức sự kiện. Thông thường các sự kiện cho phép hủy vé trước 48 giờ. Để yêu cầu hoàn tiền, bạn có thể liên hệ trực tiếp qua hotline hoặc email hỗ trợ bên dưới kèm mã đơn hàng.',
  },
];

export default function SupportScreen() {
  const router = useRouter();
  const [expandedId, setExpandedId] = useState<string | null>('faq-1');

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const handleCallHotline = () => {
    Linking.openURL('tel:19008888').catch(() => {});
  };

  const handleSendEmail = () => {
    if (!SUPPORT_EMAIL) return;
    Linking.openURL(
      `mailto:${SUPPORT_EMAIL}?subject=Yeu%20cau%20ho%20tro%20Prestige%20Planner`
    ).catch(() => {});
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
        <Text style={styles.headerTitle}>Trợ giúp & FAQ</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Support Channels Banner */}
        <View style={styles.contactCard}>
          <Text style={styles.contactTitle}>Kênh hỗ trợ người tham dự</Text>
          <Text style={styles.contactSubtitle}>
            Đội ngũ chăm sóc khách hàng Prestige Planner sẵn sàng hỗ trợ bạn
          </Text>

          <View style={styles.contactRow}>
            <TouchableOpacity style={styles.contactAction} onPress={handleCallHotline} activeOpacity={0.8}>
              <View style={[styles.contactIconCircle, { backgroundColor: '#DCFCE7' }]}>
                <Phone size={18} color="#16A34A" />
              </View>
              <View>
                <Text style={styles.contactLabel}>Hotline 24/7</Text>
                <Text style={styles.contactValue}>1900 8888</Text>
              </View>
            </TouchableOpacity>

            {SUPPORT_EMAIL ? (
              <TouchableOpacity style={styles.contactAction} onPress={handleSendEmail} activeOpacity={0.8}>
                <View style={[styles.contactIconCircle, { backgroundColor: '#EFF6FF' }]}>
                  <Mail size={18} color="#2563EB" />
                </View>
                <View>
                  <Text style={styles.contactLabel}>Email CSKH</Text>
                  <Text style={styles.contactValue}>{SUPPORT_EMAIL}</Text>
                </View>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.workHoursRow}>
            <Clock size={14} color="#94A3B8" />
            <Text style={styles.workHoursText}>Thời gian trực: 08:00 – 22:00 tất cả các ngày</Text>
          </View>
        </View>

        {/* FAQ Section */}
        <View style={styles.faqSection}>
          <View style={styles.sectionTitleRow}>
            <HelpCircle size={18} color="#818CF8" />
            <Text style={styles.sectionTitle}>Câu hỏi thường gặp</Text>
          </View>

          <View style={styles.faqList}>
            {FAQ_DATA.map((item) => {
              const isExpanded = expandedId === item.id;
              return (
                <View key={item.id} style={styles.faqCard}>
                  <TouchableOpacity
                    style={styles.faqHeader}
                    onPress={() => toggleExpand(item.id)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.faqQuestionRow}>
                      <Text style={styles.faqQuestion}>{item.question}</Text>
                    </View>
                    {isExpanded ? (
                      <ChevronUp size={18} color="#818CF8" />
                    ) : (
                      <ChevronDown size={18} color="#64748B" />
                    )}
                  </TouchableOpacity>

                  {isExpanded && (
                    <View style={styles.faqBody}>
                      <Text style={styles.faqAnswer}>{item.answer}</Text>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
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
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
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
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  scrollContent: {
    padding: 20,
    gap: 20,
  },
  contactCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  contactTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  contactSubtitle: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  contactAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  contactIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  contactValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  workHoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  workHoursText: {
    fontSize: 12,
    color: '#64748B',
  },
  faqSection: {
    gap: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  faqList: {
    gap: 10,
  },
  faqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    gap: 12,
  },
  faqQuestionRow: {
    flex: 1,
  },
  faqQuestion: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 20,
  },
  faqBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 4,
  },
  faqAnswer: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 20,
  },
});
