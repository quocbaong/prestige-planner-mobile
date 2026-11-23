/**
 * Edit Profile Screen (Milestone 5)
 * Allows attendee to update their full name, phone number, address, and website/interests.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, User, Phone, MapPin, Mail, CheckCircle2, Calendar, Sparkles, FileText, X, ChevronDown, ChevronUp, Edit3 } from 'lucide-react-native';
import { useAuth } from '../../features/auth/useAuth';
import { userService } from '../../services/userService';
import { getCurrentSessionGeneration } from '../../services/apiClient';

const GENDER_OPTIONS = ['Nam', 'Nữ', 'Khác'] as const;
const CURRENT_YEAR = new Date().getFullYear();
const MIN_YEAR = 1940;
const MONTHS = Array.from({ length: 12 }, (_, idx) => idx + 1);
const YEARS = Array.from({ length: CURRENT_YEAR - MIN_YEAR + 1 }, (_, idx) => CURRENT_YEAR - idx);

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function formatDisplayDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function parseIsoDate(iso?: string): { year: number; month: number; day: number } {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    if (y >= 1940 && y <= CURRENT_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { year: y, month: m, day: d };
    }
  }
  return { year: 2000, month: 1, day: 1 };
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, updateUser } = useAuth();

  const [fullName, setFullName] = useState<string>(user?.fullName || '');
  const [phone, setPhone] = useState<string>(user?.phone || '');
  const [address, setAddress] = useState<string>(user?.address || '');
  const [dob, setDob] = useState<string>(user?.dob || '');
  const [gender, setGender] = useState<string>(user?.gender || '');
  const [interests, setInterests] = useState<string>(user?.interests || '');
  const [bio, setBio] = useState<string>(user?.bio || '');
  const [dobModalVisible, setDobModalVisible] = useState<boolean>(false);
  const [dobPickerMode, setDobPickerMode] = useState<'day' | 'month' | 'year'>('day');
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const initialDob = parseIsoDate(user?.dob);
  const [pickerYear, setPickerYear] = useState<number>(initialDob.year);
  const [pickerMonth, setPickerMonth] = useState<number>(initialDob.month);
  const [pickerDay, setPickerDay] = useState<number>(initialDob.day);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCancelEdit = () => {
    setFullName(user?.fullName || '');
    setPhone(user?.phone || '');
    setAddress(user?.address || '');
    setDob(user?.dob || '');
    setGender(user?.gender || '');
    setInterests(user?.interests || '');
    setBio(user?.bio || '');
    setErrorMsg(null);
    setIsEditing(false);
  };

  const openDobPicker = () => {
    const parsed = parseIsoDate(dob);
    setPickerYear(parsed.year);
    setPickerMonth(parsed.month);
    setPickerDay(Math.min(parsed.day, getDaysInMonth(parsed.year, parsed.month)));
    setDobPickerMode('day');
    setDobModalVisible(true);
  };

  const confirmDobPicker = () => {
    const maxDay = getDaysInMonth(pickerYear, pickerMonth);
    const safeDay = Math.min(pickerDay, maxDay);
    const mm = String(pickerMonth).padStart(2, '0');
    const dd = String(safeDay).padStart(2, '0');
    setDob(`${pickerYear}-${mm}-${dd}`);
    setDobModalVisible(false);
  };

  const daysList = Array.from(
    { length: getDaysInMonth(pickerYear, pickerMonth) },
    (_, idx) => idx + 1
  );

  const handleSave = async () => {
    if (!fullName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên của bạn.');
      return;
    }

    const trimmedDob = dob.trim();
    if (trimmedDob && (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDob) || Number.isNaN(Date.parse(trimmedDob)))) {
      setErrorMsg('Ngày sinh phải đúng định dạng YYYY-MM-DD (ví dụ: 1998-05-20).');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const requestGen = getCurrentSessionGeneration();

    try {
      const response = await userService.updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        dob: trimmedDob || undefined,
        gender: gender.trim(),
        interests: interests.trim(),
        bio: bio.trim(),
      });

      // Guard against race condition: if user logged out while request was in-flight, abort
      if (requestGen !== getCurrentSessionGeneration()) {
        return;
      }

      // Update AuthContext session profile strictly from authoritative backend response
      const success = await updateUser(
        {
          fullName: response.fullName,
          phone: response.phone ? response.phone.trim() : undefined,
          address: response.address ? response.address.trim() : undefined,
          dob: response.dob ? response.dob.trim() : undefined,
          gender: response.gender ? response.gender.trim() : undefined,
          interests: response.interests ? response.interests.trim() : undefined,
          bio: response.bio ? response.bio.trim() : undefined,
        },
        requestGen
      );

      if (!success) {
        if (requestGen === getCurrentSessionGeneration()) {
          setErrorMsg('Không thể lưu thông tin hồ sơ do phiên làm việc đã thay đổi.');
        }
        return;
      }

      setIsEditing(false);
      Alert.alert('Thành công', 'Thông tin cá nhân đã được cập nhật.');
    } catch (err: unknown) {
      if (requestGen === getCurrentSessionGeneration()) {
        const msg = err instanceof Error ? err.message : 'Không thể lưu thay đổi.';
        setErrorMsg(msg);
      }
    } finally {
      if (requestGen === getCurrentSessionGeneration()) {
        setLoading(false);
      }
    }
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
        <Text style={styles.headerTitle}>
          {isEditing ? 'Chỉnh sửa thông tin' : 'Thông tin cá nhân'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {errorMsg && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Read-only Email Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email tài khoản</Text>
            <View style={[styles.inputBox, styles.inputBoxDisabled]}>
              <Mail size={18} color="#64748B" />
              <TextInput
                style={[styles.input, styles.inputDisabled]}
                value={user?.email || ''}
                editable={false}
              />
            </View>
            <Text style={styles.hintText}>Email dùng để đăng nhập và không thể thay đổi</Text>
          </View>

          {/* Full Name Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Họ và tên{isEditing ? ' *' : ''}</Text>
            <View style={[styles.inputBox, !isEditing && styles.inputBoxReadOnly]}>
              <User size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder={isEditing ? 'Nhập họ và tên...' : 'Chưa cập nhật'}
                placeholderTextColor={isEditing ? '#64748B' : '#94A3B8'}
                value={fullName}
                onChangeText={setFullName}
                editable={isEditing}
                autoCapitalize="words"
                maxLength={200}
              />
            </View>
          </View>

          {/* Phone Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Số điện thoại</Text>
            <View style={[styles.inputBox, !isEditing && styles.inputBoxReadOnly]}>
              <Phone size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder={isEditing ? 'Nhập số điện thoại liên hệ...' : 'Chưa cập nhật'}
                placeholderTextColor={isEditing ? '#64748B' : '#94A3B8'}
                value={phone}
                onChangeText={setPhone}
                editable={isEditing}
                keyboardType="phone-pad"
                maxLength={20}
              />
            </View>
          </View>

          {/* Address Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Địa chỉ</Text>
            <View style={[styles.inputBox, !isEditing && styles.inputBoxReadOnly]}>
              <MapPin size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder={isEditing ? 'Nhập địa chỉ cư trú...' : 'Chưa cập nhật'}
                placeholderTextColor={isEditing ? '#64748B' : '#94A3B8'}
                value={address}
                onChangeText={setAddress}
                editable={isEditing}
                maxLength={1000}
              />
            </View>
          </View>

          {/* Date of Birth Selector */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Ngày sinh</Text>
            <View style={[styles.inputBox, !isEditing && styles.inputBoxReadOnly]}>
              <TouchableOpacity
                style={styles.dobTrigger}
                onPress={openDobPicker}
                disabled={!isEditing}
                activeOpacity={0.75}
              >
                <Calendar size={18} color="#818CF8" />
                <Text style={[styles.input, !dob && (isEditing ? styles.placeholderText : styles.readOnlyEmptyText)]}>
                  {dob ? formatDisplayDate(dob) : isEditing ? 'Chọn ngày sinh...' : 'Chưa cập nhật'}
                </Text>
              </TouchableOpacity>
              {isEditing && Boolean(dob) && (
                <TouchableOpacity
                  onPress={() => setDob('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Xóa ngày sinh"
                >
                  <X size={16} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Gender Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Giới tính</Text>
            <View style={styles.genderRow}>
              {GENDER_OPTIONS.map((option) => {
                const isSelected = gender === option;
                return (
                  <TouchableOpacity
                    key={option}
                    style={[
                      styles.genderChip,
                      !isEditing && styles.genderChipReadOnly,
                      isSelected && styles.genderChipActive,
                    ]}
                    onPress={() => setGender(isSelected ? '' : option)}
                    disabled={!isEditing}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.genderChipText, isSelected && styles.genderChipTextActive]}>
                      {option}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Interests Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Sở thích</Text>
            <View style={[styles.inputBox, !isEditing && styles.inputBoxReadOnly]}>
              <Sparkles size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder={isEditing ? 'VD: Âm nhạc, Công nghệ, Workshop...' : 'Chưa cập nhật'}
                placeholderTextColor={isEditing ? '#64748B' : '#94A3B8'}
                value={interests}
                onChangeText={setInterests}
                editable={isEditing}
                maxLength={1000}
              />
            </View>
          </View>

          {/* Bio Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Giới thiệu bản thân</Text>
            <View style={[styles.inputBox, styles.textAreaBox, !isEditing && styles.inputBoxReadOnly]}>
              <FileText size={18} color="#818CF8" style={styles.textAreaIcon} />
              <TextInput
                style={[styles.input, styles.textAreaInput]}
                placeholder={isEditing ? 'Chia sẻ ngắn gọn về bạn...' : 'Chưa cập nhật'}
                placeholderTextColor={isEditing ? '#64748B' : '#94A3B8'}
                value={bio}
                onChangeText={setBio}
                editable={isEditing}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                maxLength={2000}
              />
            </View>
          </View>

          {/* Action Buttons */}
          {isEditing ? (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.cancelEditBtn}
                onPress={handleCancelEdit}
                disabled={loading}
                activeOpacity={0.8}
              >
                <Text style={styles.cancelEditBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, styles.saveBtnInRow, loading && styles.saveBtnDisabled]}
                onPress={handleSave}
                disabled={loading}
                activeOpacity={0.8}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <CheckCircle2 size={18} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Lưu thay đổi</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => setIsEditing(true)}
              activeOpacity={0.8}
            >
              <Edit3 size={18} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>Chỉnh sửa</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Date of Birth Picker Modal */}
      <Modal
        visible={dobModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDobModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Chọn ngày sinh</Text>

            {/* Month & Year Pill Row */}
            <View style={styles.pickerPillRow}>
              <TouchableOpacity
                style={[styles.yearPill, dobPickerMode === 'month' && styles.yearPillActive]}
                onPress={() => setDobPickerMode((prev) => (prev === 'month' ? 'day' : 'month'))}
                activeOpacity={0.75}
              >
                <Text style={[styles.yearPillText, dobPickerMode === 'month' && styles.yearPillTextActive]}>
                  Tháng {pickerMonth}
                </Text>
                <View style={[styles.yearChevronBadge, dobPickerMode === 'month' && styles.yearChevronBadgeActive]}>
                  {dobPickerMode === 'month' ? (
                    <ChevronUp size={13} strokeWidth={2.4} color="#4F46E5" />
                  ) : (
                    <ChevronDown size={13} strokeWidth={2.4} color="#475569" />
                  )}
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.yearPill, dobPickerMode === 'year' && styles.yearPillActive]}
                onPress={() => setDobPickerMode((prev) => (prev === 'year' ? 'day' : 'year'))}
                activeOpacity={0.75}
              >
                <Text style={[styles.yearPillText, dobPickerMode === 'year' && styles.yearPillTextActive]}>
                  Năm {pickerYear}
                </Text>
                <View style={[styles.yearChevronBadge, dobPickerMode === 'year' && styles.yearChevronBadgeActive]}>
                  {dobPickerMode === 'year' ? (
                    <ChevronUp size={13} strokeWidth={2.4} color="#4F46E5" />
                  ) : (
                    <ChevronDown size={13} strokeWidth={2.4} color="#475569" />
                  )}
                </View>
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              {dobPickerMode === 'year' ? (
                <ScrollView style={styles.yearGridScroll} nestedScrollEnabled showsVerticalScrollIndicator={false}>
                  <View style={styles.yearGrid}>
                    {YEARS.map((y) => {
                      const active = pickerYear === y;
                      return (
                        <TouchableOpacity
                          key={y}
                          style={[styles.yearCell, active && styles.pickerItemActive]}
                          onPress={() => {
                            setPickerYear(y);
                            setDobPickerMode('day');
                          }}
                        >
                          <Text style={[styles.pickerItemText, active && styles.pickerItemTextActive]}>
                            {y}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              ) : dobPickerMode === 'month' ? (
                <>
                  <Text style={styles.pickerSectionLabel}>Chọn tháng</Text>
                  <View style={styles.monthGrid}>
                    {MONTHS.map((m) => {
                      const active = pickerMonth === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          style={[styles.monthCell, active && styles.pickerItemActive]}
                          onPress={() => {
                            setPickerMonth(m);
                            setDobPickerMode('day');
                          }}
                        >
                          <Text style={[styles.pickerItemText, active && styles.pickerItemTextActive]}>
                            Tháng {m}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.pickerSectionLabel}>Ngày</Text>
                  <View style={styles.dayGrid}>
                    {daysList.map((d) => {
                      const active = Math.min(pickerDay, daysList.length) === d;
                      return (
                        <TouchableOpacity
                          key={d}
                          style={[styles.dayCell, active && styles.pickerItemActive]}
                          onPress={() => setPickerDay(d)}
                        >
                          <Text style={[styles.pickerItemText, active && styles.pickerItemTextActive]}>
                            {d}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setDobModalVisible(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.modalCancelBtnText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={confirmDobPicker}
                activeOpacity={0.8}
              >
                <Text style={styles.modalConfirmBtnText}>Xác nhận</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    gap: 18,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 12,
    borderRadius: 10,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
    gap: 12,
  },
  inputBoxDisabled: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  input: {
    flex: 1,
    color: '#0F172A',
    fontSize: 15,
  },
  inputDisabled: {
    color: '#64748B',
  },
  placeholderText: {
    color: '#64748B',
  },
  dobTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: '100%',
  },
  hintText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  genderRow: {
    flexDirection: 'row',
    gap: 10,
  },
  genderChip: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderChipActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#4F46E5',
  },
  genderChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  genderChipTextActive: {
    color: '#4F46E5',
  },
  textAreaBox: {
    height: 100,
    alignItems: 'flex-start',
    paddingTop: 14,
    paddingBottom: 12,
  },
  textAreaIcon: {
    marginTop: 1,
  },
  textAreaInput: {
    height: '100%',
    paddingTop: 0,
    paddingBottom: 0,
    lineHeight: 20,
    includeFontPadding: false,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 6,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
    textAlign: 'center',
  },
  pickerPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 14,
  },
  yearPill: {
    flexDirection: 'row',
    paddingLeft: 14,
    paddingRight: 8,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  yearPillActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  yearPillText: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    color: '#0F172A',
    includeFontPadding: false,
  },
  yearPillTextActive: {
    color: '#4F46E5',
  },
  yearChevronBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearChevronBadgeActive: {
    backgroundColor: '#E0E7FF',
  },
  modalBody: {
    height: 224,
    marginBottom: 16,
  },
  yearGridScroll: {
    flex: 1,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  yearCell: {
    width: '23%',
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  pickerSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 8,
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '31.5%',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  dayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  dayCell: {
    width: '12.6%',
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  pickerItemActive: {
    backgroundColor: '#4F46E5',
  },
  pickerItemText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  pickerItemTextActive: {
    color: '#FFFFFF',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  modalConfirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  inputBoxReadOnly: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  readOnlyEmptyText: {
    color: '#94A3B8',
  },
  genderChipReadOnly: {
    backgroundColor: '#F8FAFC',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  cancelEditBtn: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelEditBtnText: {
    color: '#475569',
    fontSize: 15,
    fontWeight: '600',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    height: 52,
    borderRadius: 12,
    gap: 8,
    marginTop: 12,
  },
  saveBtnInRow: {
    flex: 2,
    marginTop: 0,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

