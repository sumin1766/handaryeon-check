import { RealtimeClient } from "@supabase/realtime-js";

const tables = ["churches", "people", "lodgings", "bath_coupons", "app_settings", "seasons", "receipt_layout"];

export function joinCamp(url: string, apikey: string, changed: () => void, topic = "camp-refresh-v1") {
  const client = new RealtimeClient(url.replace(/^https:/,"wss:") + "/realtime/v1", { params: { apikey } });
  let closed = false, joined = false;
  const refresh = () => { if (!closed) changed(); };
  const hints = client.channel(topic);
  hints.on("broadcast", { event: "changed" }, refresh).subscribe(status => {
    joined = status === "SUBSCRIBED";
    if (joined) refresh();
  });
  const rows = client.channel("camp-tables-" + Math.random());
  for (const table of tables) rows.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
  rows.subscribe(status => { if (status === "SUBSCRIBED") refresh(); });
  return {
    async publish() {
      if (closed) return;
      try {
        if (joined && await hints.send({type:"broadcast", event:"changed", payload:{}}) === "ok") return;
        await hints.httpSend("changed", {}, { timeout: 1500 });
      } catch { /* Never retry the underlying write. */ }
    },
    close() {
      closed = true;
      void client.removeAllChannels().catch(() => {}).finally(() => client.disconnect());
    },
  };
}
