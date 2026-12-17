import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme } from "nativewind";

export type Appearance = "system" | "light" | "dark";
const KEY = "hdr_appearance";

export async function readAppearance(): Promise<Appearance> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** The person's own choice from 더보기; "system" follows the phone. */
export function applyAppearance(value: Appearance, remember = true) {
  colorScheme.set(value);
  if (remember) void AsyncStorage.setItem(KEY, value).catch(() => undefined);
}
