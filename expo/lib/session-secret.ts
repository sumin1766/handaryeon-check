// The shared password for this app session, kept in memory for the request header.
// Persisted copy: expo-secure-store on phones; Quick view (web) keeps it for the page only.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "hdr_staff_password";
let current: string | null = null;

export function currentPassword(): string | null {
  return current;
}

export function setCurrentPassword(password: string | null) {
  current = password;
}

export async function readStoredPassword(): Promise<string | null> {
  try {
    return Platform.OS === "web" ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function storePassword(password: string | null): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (password) await AsyncStorage.setItem(KEY, password);
      else await AsyncStorage.removeItem(KEY);
    } else if (password) await SecureStore.setItemAsync(KEY, password);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Storage can be unavailable; the session then lasts until the app closes.
  }
}
