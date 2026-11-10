/**
 * Screen Brightness Utility for Ticket Check-in Scanner Assistance (Milestone 4)
 * Temporarily maximizes screen brightness when displaying check-in QR codes,
 * and restores previous user brightness on screen exit.
 */

import { Platform } from 'react-native';
import * as Brightness from 'expo-brightness';

export interface BrightnessController {
  restore: () => Promise<void>;
  currentBrightness: number;
}

/**
 * Attempts to set screen brightness to maximum (1.0).
 * Returns a controller with restore function to return to previous brightness.
 */
export async function activateMaxBrightness(): Promise<BrightnessController> {
  let originalBrightness = 0.5;

  if (Platform.OS === 'web') {
    return {
      currentBrightness: 1.0,
      restore: async () => {},
    };
  }

  try {
    const isAvailable = await Brightness.isAvailableAsync();
    if (!isAvailable) {
      return { currentBrightness: 1.0, restore: async () => {} };
    }

    const { status } = await Brightness.requestPermissionsAsync();
    if (status !== 'granted') {
      return { currentBrightness: 1.0, restore: async () => {} };
    }

    originalBrightness = await Brightness.getBrightnessAsync();
    await Brightness.setBrightnessAsync(1.0);

    return {
      currentBrightness: 1.0,
      restore: async () => {
        try {
          await Brightness.setBrightnessAsync(originalBrightness);
        } catch {}
      },
    };
  } catch {
    return {
      currentBrightness: 1.0,
      restore: async () => {},
    };
  }
}

