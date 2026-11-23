/**
 * Change Password Screen (Milestone 5)
 * Implements authoritative backend change-password contract:
 * POST /api/v1/auth/change-password ({ currentPassword, newPassword })
 */

import React, { useState, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  Check,
  X,
  ShieldCheck,
} from 'lucide-react-native';
import { useAuth } from '../../features/auth/useAuth';
import { userService } from '../../services/userService';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');

  const [showCurrent, setShowCurrent] = useState<boolean>(false);
  const [showNew, setShowNew] = useState<boolean>(false);
  const [showConfirm, setShowConfirm] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Aligns with backend ChangePasswordRequest (@NotBlank currentPassword, @Size(min=6, max=72) newPassword)
  const rules = useMemo(() => {
    return {
      hasCurrent: currentPassword.trim().length > 0,
      validLength: newPassword.length >= 6 && newPassword.length <= 72,
      matchesConfirm: newPassword.length > 0 && newPassword === confirmPassword,
    };
  }, [currentPassword, newPassword, confirmPassword]);

  const isFormValid = rules.hasCurrent && rules.validLength && rules.matchesConfirm;

  const handleSubmit = async () => {
    if (!isFormValid) {
      setErrorMsg('Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới hợp lệ.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      await userService.changePassword(currentPassword, newPassword);

      // Backend revokes all active refresh tokens when no refresh cookie is present (mobile client).
      // Purge local session and redirect user to login screen.
      await logout();

      Alert.alert(
        'Đổi mật khẩu thành công',
        'Mật khẩu của bạn đã được cập nhật thành công. Vui lòng đăng nhập lại với mật khẩu mới.',
        [
          {
            text: 'Đăng nhập lại',
            onPress: () => router.replace('/(auth)/login'),
          },
        ]
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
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
        <Text style={styles.headerTitle}>Đổi mật khẩu</Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Security Notice */}
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Bảo mật tài khoản</Text>
            <Text style={styles.noticeText}>
              Nhập mật khẩu hiện tại để xác thực và thiết lập mật khẩu mới. Sau khi đổi mật khẩu, bạn sẽ cần đăng nhập lại trên thiết bị này.
            </Text>
          </View>

          {errorMsg && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Current Password */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Mật khẩu hiện tại *</Text>
            <View style={styles.inputBox}>
              <Lock size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập mật khẩu hiện tại..."
                placeholderTextColor="#64748B"
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry={!showCurrent}
              />
              <TouchableOpacity onPress={() => setShowCurrent((prev) => !prev)}>
                {showCurrent ? <EyeOff size={18} color="#94A3B8" /> : <Eye size={18} color="#94A3B8" />}
              </TouchableOpacity>
            </View>
          </View>

          {/* New Password */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Mật khẩu mới *</Text>
            <View style={styles.inputBox}>
              <Lock size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập mật khẩu mới..."
                placeholderTextColor="#64748B"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showNew}
                maxLength={72}
              />
              <TouchableOpacity onPress={() => setShowNew((prev) => !prev)}>
                {showNew ? <EyeOff size={18} color="#94A3B8" /> : <Eye size={18} color="#94A3B8" />}
              </TouchableOpacity>
            </View>
          </View>

          {/* Confirm Password */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Xác nhận mật khẩu mới *</Text>
            <View style={styles.inputBox}>
              <Lock size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập lại mật khẩu mới..."
                placeholderTextColor="#64748B"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirm}
                maxLength={72}
              />
              <TouchableOpacity onPress={() => setShowConfirm((prev) => !prev)}>
                {showConfirm ? <EyeOff size={18} color="#94A3B8" /> : <Eye size={18} color="#94A3B8" />}
              </TouchableOpacity>
            </View>
          </View>

          {/* Password Rules Checklist */}
          <View style={styles.rulesBox}>
            <Text style={styles.rulesTitle}>Yêu cầu mật khẩu:</Text>

            <View style={styles.ruleRow}>
              {rules.hasCurrent ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.hasCurrent && styles.ruleTextValid]}>
                Đã nhập mật khẩu hiện tại
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.validLength ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.validLength && styles.ruleTextValid]}>
                Từ 6 đến 72 ký tự
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.matchesConfirm ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.matchesConfirm && styles.ruleTextValid]}>
                Khớp với mật khẩu xác nhận
              </Text>
            </View>
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, (!isFormValid || submitting) && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={!isFormValid || submitting}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <ShieldCheck size={18} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Xác nhận đổi mật khẩu</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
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
  noticeBox: {
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#312E81',
    marginBottom: 4,
  },
  noticeText: {
    fontSize: 13,
    color: '#4338CA',
    lineHeight: 18,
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
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    padding: 0,
  },
  rulesBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  rulesTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 2,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ruleText: {
    fontSize: 12,
    color: '#64748B',
  },
  ruleTextValid: {
    color: '#059669',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    marginTop: 10,
  },
  submitBtnDisabled: {
    backgroundColor: '#CBD5E1',
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
