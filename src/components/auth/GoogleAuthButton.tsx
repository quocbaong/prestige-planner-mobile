import React, { useEffect, useState } from 'react';
import {
  TouchableOpacity,
  Text,
  View,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import Svg, { Path } from 'react-native-svg';

WebBrowser.maybeCompleteAuthSession();

interface GoogleAuthButtonProps {
  mode: 'login' | 'register';
  disabled?: boolean;
  onTokenReceived: (token: string) => Promise<void> | void;
  onError: (message: string) => void;
}

function GoogleLogoIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  );
}

interface ConfiguredButtonProps extends GoogleAuthButtonProps {
  webClientId?: string;
  androidClientId?: string;
  iosClientId?: string;
}

function ConfiguredGoogleAuthButton({
  mode,
  disabled = false,
  onTokenReceived,
  onError,
  webClientId,
  androidClientId,
  iosClientId,
}: ConfiguredButtonProps) {
  const [submitting, setSubmitting] = useState(false);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId,
    androidClientId,
    iosClientId,
    scopes: ['openid', 'profile', 'email'],
  });

  useEffect(() => {
    if (!response) return;

    if (response.type === 'success') {
      const token =
        response.authentication?.accessToken ||
        response.authentication?.idToken ||
        response.params?.access_token ||
        response.params?.id_token;

      if (!token) {
        onError('Không nhận được mã xác thực từ Google. Vui lòng thử lại.');
        return;
      }

      setSubmitting(true);
      Promise.resolve(onTokenReceived(token))
        .catch((err: unknown) => {
          const msg =
            err instanceof Error
              ? err.message
              : 'Xác thực với Google không thành công. Vui lòng thử lại.';
          onError(msg);
        })
        .finally(() => {
          setSubmitting(false);
        });
    } else if (response.type === 'error') {
      onError(
        response.error?.message ||
          'Đăng nhập với Google bị gián đoạn. Vui lòng thử lại.'
      );
    }
  }, [response, onTokenReceived, onError]);

  const isBusy = disabled || submitting;
  const label =
    mode === 'login' ? 'Đăng nhập với Google' : 'Đăng ký với Google';

  const handlePress = async () => {
    if (isBusy || !request) return;
    try {
      await promptAsync();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể mở cửa sổ đăng nhập Google.';
      onError(msg);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.googleButton, (isBusy || !request) && styles.buttonDisabled]}
      onPress={handlePress}
      disabled={isBusy || !request}
      activeOpacity={0.8}
    >
      {submitting ? (
        <ActivityIndicator color="#334155" size="small" />
      ) : (
        <View style={styles.buttonContent}>
          <GoogleLogoIcon />
          <Text style={styles.googleButtonText}>{label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default function GoogleAuthButton(props: GoogleAuthButtonProps) {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
  const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;

  const isConfiguredForPlatform =
    Platform.OS === 'android'
      ? Boolean(androidClientId || webClientId)
      : Platform.OS === 'ios'
      ? Boolean(iosClientId || webClientId)
      : Boolean(webClientId);

  const label =
    props.mode === 'login' ? 'Đăng nhập với Google' : 'Đăng ký với Google';

  return (
    <View style={styles.wrapper}>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>hoặc</Text>
        <View style={styles.dividerLine} />
      </View>

      {isConfiguredForPlatform ? (
        <ConfiguredGoogleAuthButton
          {...props}
          webClientId={webClientId}
          androidClientId={androidClientId}
          iosClientId={iosClientId}
        />
      ) : (
        <TouchableOpacity
          style={[styles.googleButton, props.disabled && styles.buttonDisabled]}
          onPress={() =>
            props.onError(
              'Chưa cấu hình Google Client ID trong file .env của ứng dụng.'
            )
          }
          disabled={props.disabled}
          activeOpacity={0.8}
        >
          <View style={styles.buttonContent}>
            <GoogleLogoIcon />
            <Text style={styles.googleButtonText}>{label}</Text>
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 12,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    marginHorizontal: 12,
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
  googleButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    height: 48,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleButtonText: {
    color: '#1E293B',
    fontSize: 15,
    fontWeight: '600',
  },
});

