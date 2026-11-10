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
  SafeAreaView,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, User, Phone, MapPin, Mail, CheckCircle2 } from 'lucide-react-native';
import { useAuth } from '../../src/features/auth/useAuth';
import { userService } from '../../src/services/userService';
import { getCurrentSessionGeneration } from '../../src/services/apiClient';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, updateUser } = useAuth();

  const [fullName, setFullName] = useState<string>(user?.fullName || '');
  const [phone, setPhone] = useState<string>(user?.phone || '');
  const [address, setAddress] = useState<string>(user?.address || '');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    if (!fullName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên của bạn.');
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
        },
        requestGen
      );

      if (!success) {
        if (requestGen === getCurrentSessionGeneration()) {
          setErrorMsg('Không thể lưu thông tin hồ sơ do phiên làm việc đã thay đổi.');
        }
        return;
      }

      Alert.alert('Thành công', 'Thông tin cá nhân đã được cập nhật.', [
        { text: 'Đóng', onPress: () => router.back() },
      ]);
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
      <StatusBar barStyle="light-content" backgroundColor="#0F172A" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityLabel="Quay lại"
        >
          <ArrowLeft size={20} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Chỉnh sửa hồ sơ</Text>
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
            <Text style={styles.label}>Họ và tên *</Text>
            <View style={styles.inputBox}>
              <User size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập họ và tên..."
                placeholderTextColor="#64748B"
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
              />
            </View>
          </View>

          {/* Phone Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Số điện thoại</Text>
            <View style={styles.inputBox}>
              <Phone size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập số điện thoại liên hệ..."
                placeholderTextColor="#64748B"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
            </View>
          </View>

          {/* Address Field */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Địa chỉ</Text>
            <View style={styles.inputBox}>
              <MapPin size={18} color="#818CF8" />
              <TextInput
                style={styles.input}
                placeholder="Nhập địa chỉ cư trú..."
                placeholderTextColor="#64748B"
                value={address}
                onChangeText={setAddress}
              />
            </View>
          </View>

          {/* Save Button */}
          <TouchableOpacity
            style={[styles.saveBtn, loading && styles.saveBtnDisabled]}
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
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  scrollContent: {
    padding: 20,
    gap: 18,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: '#EF4444',
    padding: 12,
    borderRadius: 10,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#CBD5E1',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
    gap: 12,
  },
  inputBoxDisabled: {
    backgroundColor: '#0F172A',
    borderColor: '#1E293B',
  },
  input: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 15,
  },
  inputDisabled: {
    color: '#64748B',
  },
  hintText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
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
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

