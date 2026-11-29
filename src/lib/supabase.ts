import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { Platform } from "react-native";
import "react-native-url-polyfill/auto";

// Guards every storage call so Expo Router's web server-side render
// (which runs in Node, where there is no `window`) never crashes trying
// to touch browser storage — it just quietly does nothing in that case.
const SafeStorageAdapter = {
  getItem: (key: string) => {
    if (Platform.OS === "web" && typeof window === "undefined")
      return Promise.resolve(null);
    return AsyncStorage.getItem(key);
  },
  setItem: (key: string, value: string) => {
    if (Platform.OS === "web" && typeof window === "undefined")
      return Promise.resolve();
    return AsyncStorage.setItem(key, value);
  },
  removeItem: (key: string) => {
    if (Platform.OS === "web" && typeof window === "undefined")
      return Promise.resolve();
    return AsyncStorage.removeItem(key);
  },
};

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

// supabase-js's default key for the persisted session.
const AUTH_STORAGE_KEY = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;

// The session exactly as it was last saved on this device. Opened offline
// with an access token that has expired, getSession() reports no session
// (it can't refresh without a network) even though the session is still
// stored and will refresh once the device is back online. The app keeps the
// user signed in from this copy so offline selling still works.
export async function readStoredSession(): Promise<Session | null> {
  try {
    const raw = await SafeStorageAdapter.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw);
    return stored?.access_token && stored?.refresh_token && stored?.user ? (stored as Session) : null;
  } catch {
    return null;
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: SafeStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
