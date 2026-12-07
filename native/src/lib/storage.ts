import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** Ordinary app data (cart, wishlist, settings, cached screens). */
export const kv = {
  get: async <T>(key: string): Promise<T | null> => {
    try {
      const v = await AsyncStorage.getItem(key);
      return v == null ? null : (JSON.parse(v) as T);
    } catch {
      return null;
    }
  },
  set: async (key: string, value: unknown) => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* full / unavailable: the app keeps working from memory */
    }
  },
  remove: (key: string) => AsyncStorage.removeItem(key).catch(() => undefined),
};

/**
 * The sign-in session lives in the phone's Keychain / Keystore. SecureStore keeps small values only,
 * so a long value is split into pieces. (On the web build used for tests: localStorage.)
 */
const CHUNK = 1800;
export const secureStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(key) ?? null;
    const n = Number(await SecureStore.getItemAsync(`${key}.n`));
    if (!n) return SecureStore.getItemAsync(key);
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return parts.some((p) => p == null) ? null : parts.join("");
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === "web") return void globalThis.localStorage?.setItem(key, value);
    await secureStorage.removeItem(key);
    if (value.length <= CHUNK) return SecureStore.setItemAsync(key, value);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "g")) ?? [];
    await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(`${key}.${i}`, p)));
    await SecureStore.setItemAsync(`${key}.n`, String(parts.length));
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === "web") return void globalThis.localStorage?.removeItem(key);
    const n = Number(await SecureStore.getItemAsync(`${key}.n`));
    await Promise.all([
      SecureStore.deleteItemAsync(key),
      SecureStore.deleteItemAsync(`${key}.n`),
      ...Array.from({ length: n || 0 }, (_, i) => SecureStore.deleteItemAsync(`${key}.${i}`)),
    ]).catch(() => undefined);
  },
};
