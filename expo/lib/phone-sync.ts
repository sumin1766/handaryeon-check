import { AppState } from "react-native";
import { joinCamp } from "./live-channel";
import { signalRefresh } from "./live-refresh";

let channel: ReturnType<typeof joinCamp> | undefined;
export function notifySaved() {
  signalRefresh();
  void channel?.publish();
}

export function startPhoneSync() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  function connect() {
    if (!url || !key || channel || !url.startsWith("https://")) return;
    try { channel = joinCamp(url, key, signalRefresh); }
    catch { /* Fallback polling continues without a socket. */ }
  }
  function disconnect() {
    channel?.close();
    channel = undefined;
  }
  if (AppState.currentState !== "background") connect();
  const sub = AppState.addEventListener("change", state => {
    if (state === "active") { connect(); signalRefresh(); }
    else if (state === "background") disconnect();
  });
  const fallback = setInterval(() => {
    if (AppState.currentState === "active") { connect(); signalRefresh(); }
  }, 30000);
  return () => { sub.remove(); clearInterval(fallback); disconnect(); };
}
