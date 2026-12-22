import { Platform } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';

export interface ScreenCaptureController {
  active: boolean;
  restore: () => Promise<void>;
}

export async function activateScreenCaptureProtection(
  key = 'checkin-qr'
): Promise<ScreenCaptureController> {
  const inactive = { active: false, restore: async () => {} };
  if (Platform.OS === 'web') return inactive;

  try {
    if (!(await ScreenCapture.isAvailableAsync())) return inactive;
    await ScreenCapture.preventScreenCaptureAsync(key);
    return {
      active: true,
      restore: async () => {
        try {
          await ScreenCapture.allowScreenCaptureAsync(key);
        } catch {}
      },
    };
  } catch {
    return inactive;
  }
}
