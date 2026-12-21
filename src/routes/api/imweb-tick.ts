import { createFileRoute } from "@tanstack/react-router";
import { adminDb, activeSeason, hintStaffViews } from "@/lib/mobile-api.server";
export const Route = createFileRoute("/api/imweb-tick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("x-camp-tick");
        if (
          !token ||
          !/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/.test(token)
        )
          return new Response(null, { status: 401 });
        const db = await adminDb();
        const { data, error } = (await db.rpc(
          "consume_camp_tick" as never,
          { p_ticket: token } as never,
        )) as unknown as { data: { kind: string; season: string } | null; error: unknown };
        if (error || !data) return new Response(null, { status: error ? 503 : 401 });
        const current = await activeSeason(db);
        if (!current || current.id !== data.season) return new Response(null, { status: 409 });
        const kind = data.kind;
        if (kind !== "recent" && kind !== "status" && kind !== "full")
          return new Response(null, { status: 403 });
        try {
          const { syncImweb } = await import("@/lib/imweb-orders.server");
          // Deposits can clear on older orders. Reconcile the entire season before
          // marking a registration paid, even on the shorter scheduled ticks.
          const result = await syncImweb(db, current.id, true, kind === "recent" ? "status" : kind);
          if (!result.busy && !result.cached) await hintStaffViews(db);
          return new Response(result.busy ? "busy" : result.cached ? "unchanged" : "updated", {
            status: result.message.includes("오류") ? 502 : 200,
          });
        } catch {
          return new Response("sync unavailable", { status: 502 });
        }
      },
    },
  },
});
