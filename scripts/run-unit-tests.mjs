/**
 * Unit Test Runner for Prestige Planner Mobile (Milestone 1)
 *
 * Compiles and executes TypeScript unit test suites with in-process esbuild
 * and native Node.js, providing in-memory mocks for React Native & Expo storage APIs.
 */

import { build } from 'esbuild';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import process from 'node:process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Ensure test environment variables are loaded
process.env.EXPO_PUBLIC_GATEWAY_URL = process.env.EXPO_PUBLIC_GATEWAY_URL || 'http://localhost:8080';

const testEntries = [
  resolve(__dirname, '../__tests__/unit/auth-stack.test.ts'),
  resolve(__dirname, '../__tests__/unit/organizer-routing.test.ts'),
  resolve(__dirname, '../__tests__/unit/event-discovery.test.ts'),
  resolve(__dirname, '../__tests__/unit/booking-payment.test.ts'),
  resolve(__dirname, '../__tests__/unit/my-tickets-wallet.test.ts'),
  resolve(__dirname, '../__tests__/unit/favorites-reviews-profile.test.ts'),
  resolve(__dirname, '../__tests__/unit/notifications-invitations-chat.test.ts'),
  resolve(__dirname, '../__tests__/unit/checkin-organizer.test.ts'),
  resolve(__dirname, '../__tests__/unit/checkin-scan.test.ts'),
  resolve(__dirname, '../__tests__/unit/checkin-retry.test.ts'),
  resolve(__dirname, '../__tests__/unit/ai-cards.test.ts'),
  resolve(__dirname, '../__tests__/unit/ai-handover.test.ts'),
  resolve(__dirname, '../__tests__/unit/order-detail.test.ts'),
];

// In-memory mocks plugin for React Native & Expo modules
const reactNativeMockPlugin = {
  name: 'react-native-mocks',
  setup(build) {
    build.onResolve({ filter: /^socket\.io-client$/ }, () => ({
      path: 'socket.io-client',
      namespace: 'socketio-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'socketio-mock' }, () => ({
      contents: `
        class MockSocket {
          constructor() {
            this.connected = false;
            this.listeners = new Map();
          }
          on(event, cb) {
            if (!this.listeners.has(event)) this.listeners.set(event, []);
            this.listeners.get(event).push(cb);
            return this;
          }
          off(event, cb) {
            if (!cb) this.listeners.delete(event);
            else if (this.listeners.has(event)) {
              this.listeners.set(event, this.listeners.get(event).filter(x => x !== cb));
            }
            return this;
          }
          emit(event, data) {
            const cbs = this.listeners.get(event) || [];
            cbs.forEach(cb => cb(data));
            return this;
          }
          connect() { this.connected = true; return this; }
          disconnect() { this.connected = false; return this; }
          removeAllListeners() { this.listeners.clear(); return this; }
        }
        export const io = () => new MockSocket();
        export default io;
      `,
      loader: 'js',
    }));
    build.onResolve({ filter: /^react-native$/ }, () => ({
      path: 'react-native',
      namespace: 'rn-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'rn-mock' }, () => ({
      contents: `
        export const Platform = { OS: 'ios', select: (objs) => objs.ios ?? objs.default };
        export const Linking = {
          _lastUrl: null,
          canOpenURL: async (url) => true,
          openURL: async (url) => { Linking._lastUrl = url; return true; },
        };
        export const Clipboard = {
          _text: '',
          setString: (text) => { Clipboard._text = text; },
          getString: async () => Clipboard._text,
        };
        export const AppState = {
          currentState: 'active',
          addEventListener: (type, handler) => ({ remove: () => {} }),
        };
        export const TurboModuleRegistry = {
          get: () => null,
          getEnforcing: () => null,
        };
        export class NativeEventEmitter {
          addListener() { return { remove: () => {} }; }
          removeListeners() {}
          removeAllListeners() {}
          emit() {}
        }
        export default { Platform, Linking, Clipboard, AppState, TurboModuleRegistry, NativeEventEmitter };
      `,
      loader: 'js',
    }));

    build.onResolve({ filter: /^expo-brightness$/ }, () => ({
      path: 'expo-brightness',
      namespace: 'expo-brightness-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'expo-brightness-mock' }, () => ({
      contents: `
        export const isAvailableAsync = async () => true;
        export const getBrightnessAsync = async () => 0.5;
        export const setBrightnessAsync = async () => {};
        export const requestPermissionsAsync = async () => ({ status: 'granted' });
        export default { isAvailableAsync, getBrightnessAsync, setBrightnessAsync, requestPermissionsAsync };
      `,
      loader: 'js',
    }));

    build.onResolve({ filter: /^expo-screen-capture$/ }, () => ({
      path: 'expo-screen-capture',
      namespace: 'expo-screen-capture-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'expo-screen-capture-mock' }, () => ({
      contents: `
        export const activeKeys = new Set();
        export const isAvailableAsync = async () => true;
        export const preventScreenCaptureAsync = async (key) => { activeKeys.add(key); };
        export const allowScreenCaptureAsync = async (key) => { activeKeys.delete(key); };
      `,
      loader: 'js',
    }));

    build.onResolve({ filter: /^expo-secure-store$/ }, () => ({
      path: 'expo-secure-store',
      namespace: 'secure-store-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'secure-store-mock' }, () => ({
      contents: `
        const mem = new Map();
        export const isAvailableAsync = async () => true;
        export const getItemAsync = async (key) => mem.get(key) ?? null;
        export const setItemAsync = async (key, val) => { mem.set(key, String(val)); };
        export const deleteItemAsync = async (key) => { mem.delete(key); };
        export default { isAvailableAsync, getItemAsync, setItemAsync, deleteItemAsync };
      `,
      loader: 'js',
    }));

    build.onResolve({ filter: /^@react-native-async-storage\/async-storage$/ }, () => ({
      path: 'async-storage',
      namespace: 'async-storage-mock',
    }));
    build.onLoad({ filter: /.*/, namespace: 'async-storage-mock' }, () => ({
      contents: `
        const store = new Map();
        const AsyncStorage = {
          setItem: async (key, value) => { store.set(key, String(value)); },
          getItem: async (key) => store.get(key) ?? null,
          removeItem: async (key) => { store.delete(key); },
          clear: async () => { store.clear(); },
          getAllKeys: async () => Array.from(store.keys()),
          multiRemove: async (keys) => { keys.forEach((k) => store.delete(k)); },
        };
        export default AsyncStorage;
      `,
      loader: 'js',
    }));
  },
};

try {
  for (const entry of testEntries) {
    const tempOutputFile = resolve(__dirname, `../__tests__/unit/.tmp-unit-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
    try {
      await build({
        entryPoints: [entry],
        outfile: tempOutputFile,
        bundle: true,
        platform: 'node',
        format: 'esm',
        plugins: [reactNativeMockPlugin],
        target: 'node20',
      });

      const fileUrl = pathToFileURL(tempOutputFile).href;
      await import(fileUrl);
    } finally {
      try {
        unlinkSync(tempOutputFile);
      } catch {}
    }
  }
} catch (error) {
  console.error('\n❌ UNIT TEST SUITE FAILED:');
  console.error(error);
  process.exitCode = 1;
}
