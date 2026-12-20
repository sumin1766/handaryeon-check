import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { refreshActive, refreshQueue } from "./refresh-queue";

const eventName = "handaryeon-data-changed";
const storageKey = "handaryeon:data-changed-at";
let channel: BroadcastChannel | undefined;
let publish: (() => void) | undefined;

export function notifyDataChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(eventName));
  try {
    if (channel) channel.postMessage(null);
    else window.localStorage.setItem(storageKey, String(Date.now()));
  } catch { /* storage disabled; polling still runs */ }
  // Public forms and reconnecting clients have no joined socket.
  if (publish) publish();
  else void sendHint();
}

async function sendHint() {
  try {
    const hints = supabase.channel("camp-refresh-v1");
    await hints.httpSend("changed", {}, {timeout: 1500});
  } catch { /* Never retry a write because a refresh notification failed. */ }
}

// Only tables in the project's Realtime publication. Private rows never need
// broader SELECT policies. The separate broadcast is an empty refresh hint.
export const ALL_DATA_TABLES = [
  "churches", "people", "lodgings", "bath_coupons", "app_settings", "seasons", "receipt_layout",
] as const;

// A page only owns its fallback reads. AppLayoutInner owns all live subscriptions.
export function useRealtimeInvalidate(_tables: string[], invalidateKeys: unknown[][]) {
  const qc = useQueryClient();
  const keys = JSON.stringify(invalidateKeys);
  useEffect(() => {
    const targets = JSON.parse(keys) as unknown[][];
    const poll = setInterval(() => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      for (const key of targets) {
        void qc.invalidateQueries({ queryKey: key, refetchType: "active" }, { cancelRefetch: false });
      }
    }, 30_000);
    return () => clearInterval(poll);
  }, [qc, keys]);
}

export function useGlobalRealtime() {
  const qc = useQueryClient();
  useEffect(() => {
    const visible = () => document.visibilityState === "visible" && navigator.onLine;
    const queue = refreshQueue(() => refreshActive(qc), visible);
    const local = queue.request;
    try { channel = new BroadcastChannel(eventName); } catch { channel = undefined; }
    channel?.addEventListener("message", local);
    const storage = (e: StorageEvent) => { if (e.key === storageKey) local(); };
    const pg = supabase.channel("camp-tables-" + Math.random());
    for (const table of ALL_DATA_TABLES)
      pg.on("postgres_changes", { event: "*", schema: "public", table }, local);
    const hints = supabase.channel("camp-refresh-v1");
    // Rate-limit remote hints. No data, roles or write operations from messages.
    const remote = refreshQueue(async () => local(), visible, 180);
    hints.on("broadcast", {event: "changed"}, remote.request);
    let connected = false;
    hints.subscribe(status => {
      connected = status === "SUBSCRIBED";
      if (connected) local();
    });
    pg.subscribe(status => { if (status === "SUBSCRIBED") local(); });
    publish = () => {
      if (!connected) return void sendHint();
      void hints.send({ type: "broadcast", event: "changed", payload: {} })
        .then(status => { if (status !== "ok") void sendHint(); }, () => void sendHint());
    };
    window.addEventListener("storage", storage);
    window.addEventListener(eventName, local);
    window.addEventListener("online", local);
    window.addEventListener("focus", local);
    window.addEventListener("pageshow", local);
    document.addEventListener("visibilitychange", local);
    return () => {
      publish = undefined;
      channel?.close();
      channel = undefined;
      queue.dispose();
      remote.dispose();
      window.removeEventListener("storage", storage);
      window.removeEventListener(eventName, local);
      window.removeEventListener("online", local);
      window.removeEventListener("focus", local);
      window.removeEventListener("pageshow", local);
      document.removeEventListener("visibilitychange", local);
      void supabase.removeChannel(pg);
      void supabase.removeChannel(hints);
    };
  }, [qc]);
}
