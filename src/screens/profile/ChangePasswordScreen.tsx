/**
 * Change Password Screen (Milestone 5)
 * Implements authoritative backend OTP password reset contract
 * POST /api/v1/auth/forgot-password & POST /api/v1/auth/reset-password
 */

import React, { useState, useMemo, useEffect } from 'react';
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
  Mail,
  KeyRound,
} from 'lucide-react-native';
import { useAuth } from '../../features/auth/useAuth';
import { userService } from '../../services/userService';

export default function ChangePasswordScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();

  const userEmail = user?.email || '';

  const [otp, setOtp] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');

  const [showNew, setShowNew] = useState<boolean>(false);
  const [showConfirm, setShowConfirm] = useState<boolean>(false);

  const [sendingOtp, setSendingOtp] = useState<boolean>(false);
  const [otpSent, setOtpSent] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(0);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Countdown timer for OTP resend
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  // Password rules validation
  const rules = useMemo(() => {
    return {
      minLength: newPassword.length >= 8,
      hasUpper: /[A-Z]/.test(newPassword),
      hasLower: /[a-z]/.test(newPassword),
      hasNumber: /[0-9]/.test(newPassword),
      matchesConfirm: newPassword.length > 0 && newPassword === confirmPassword,
      validOtp: otp.trim().length === 6,
    };
  }, [newPassword, confirmPassword, otp]);

  const isFormValid =
    rules.validOtp &&
    rules.minLength &&
    rules.hasUpper &&
    rules.hasLower &&
    rules.hasNumber &&
    rules.matchesConfirm;

  const handleRequestOtp = async () => {
    if (!userEmail) {
      setErrorMsg('Không tìm thấy thông tin email tài khoản.');
      return;
    }

    setSendingOtp(true);
    setErrorMsg(null);

    try {
      await userService.requestPasswordResetOtp(userEmail);
      setOtpSent(true);
      setCountdown(60);
      Alert.alert(
        'Mã OTP đã được gửi',
        `Mã xác nhận 6 số đã được gửi đến email ${userEmail}. Vui lòng kiểm tra hộp thư.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể gửi mã OTP.';
      setErrorMsg(msg);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async () => {
    if (!isFormValid) {
      setErrorMsg('Vui lòng nhập mã OTP 6 số và đáp ứng đủ các tiêu chuẩn mật khẩu.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      await userService.resetPasswordWithOtp(userEmail, otp.trim(), newPassword);

      // Backend revokes all active refresh tokens and sessions upon password reset.
      // Purge local session and redirect user to login screen:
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
            <Text style={styles.noticeTitle}>Xác thực bảo mật qua Email</Text>
            <Text style={styles.noticeText}>
              Để đảm bảo an toàn tuyệt đối cho tài khoản, hệ thống sẽ gửi mã OTP gồm 6 chữ số đến email đã đăng ký của bạn để xác thực yêu cầu đổi mật khẩu.
            </Text>
          </View>

          {errorMsg && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          {/* Account Email (Read-only) */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email tài khoản</Text>
            <View style={[styles.inputBox, styles.inputBoxDisabled]}>
              <Mail size={18} color="#64748B" />
              <TextInput
                style={[styles.input, styles.inputDisabled]}
                value={userEmail}
                editable={false}
              />
            </View>
          </View>

          {/* OTP Request & Input */}
          <View style={styles.inputGroup}>
            <View style={styles.otpLabelRow}>
              <Text style={styles.label}>Mã xác thực OTP (6 số) *</Text>
              <TouchableOpacity
                onPress={handleRequestOtp}
                disabled={sendingOtp || countdown > 0}
                style={[styles.otpRequestBtn, (sendingOtp || countdown > 0) && styles.btnDisabled]}
              >
                {sendingOtp ? (
                  <ActivityIndicator size="small" color="#818CF8" />
                ) : (
                  <Text style={styles.otpRequestBtnText}>
                    {countdown > 0 ? `Gửi lại (${countdown}s)` : otpSent ? 'Gửi lại mã' : 'Nhận mã OTP'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
            <View style={styles.inputBox}>
              <KeyRound size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập mã 6 chữ số..."
                placeholderTextColor="#64748B"
                value={otp}
                onChangeText={setOtp}
                keyboardType="number-pad"
                maxLength={6}
              />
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
              />
              <TouchableOpacity onPress={() => setShowConfirm((prev) => !prev)}>
                {showConfirm ? <EyeOff size={18} color="#94A3B8" /> : <Eye size={18} color="#94A3B8" />}
              </TouchableOpacity>
            </View>
          </View>

          {/* Password Strength Checklist */}
          <View style={styles.rulesBox}>
            <Text style={styles.rulesTitle}>Tiêu chuẩn mật khẩu an toàn:</Text>

            <View style={styles.ruleRow}>
              {rules.minLength ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.minLength && styles.ruleTextValid]}>
                Tối thiểu 8 ký tự
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.hasUpper ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.hasUpper && styles.ruleTextValid]}>
                Chứa ít nhất 1 chữ in hoa (A-Z)
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.hasLower ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.hasLower && styles.ruleTextValid]}>
                Chứa ít nhất 1 chữ in thường (a-z)
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.hasNumber ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.hasNumber && styles.ruleTextValid]}>
                Chứa ít nhất 1 chữ số (0-9)
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.matchesConfirm ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.matchesConfirm && styles.ruleTextValid]}>
                Khớp với mật khẩu xác nhận
              </Text>
            </View>

            <View style={styles.ruleRow}>
              {rules.validOtp ? <Check size={16} color="#10B981" /> : <X size={16} color="#64748B" />}
              <Text style={[styles.ruleText, rules.validOtp && styles.ruleTextValid]}>
                Đã nhập mã OTP 6 số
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
  otpLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  otpRequestBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  otpRequestBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#4F46E5',
  },
  btnDisabled: {
    opacity: 0.5,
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
  inputBoxDisabled: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    padding: 0,
  },
  inputDisabled: {
    color: '#64748B',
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
