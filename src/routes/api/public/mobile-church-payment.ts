import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPatch } from "@/lib/api-route";
import { adminDb, requireSeason, requireStaff, roleOf } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile-church-payment")({
  server: {
    handlers: apiHandlers(
      apiPatch({
        name: "setChurchPayment",
        input: z.object({ churchId: z.uuid(), paidTransfer: z.boolean().optional(), paidCash: z.boolean().optional() }),
        output: z.object({ amount: z.number(), paidTransfer: z.boolean(), paidCash: z.boolean() }),
        handler: async ({ input, userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data: church, error } = await db.from("churches").select("id, source").eq("id", input.churchId).eq("season_id", season.id).maybeSingle();
          if (error) throw error;
          if (!church) throw apiError(404, "교회를 찾을 수 없습니다.");
          // 현장접수 교회의 납부 표시는 웹 현장접수처럼 모든 역할이, 그 밖의 교회는 접수담당자 이상만 바꾼다.
          if (church.source !== "onsite") requireStaff(userId);

          // 웹 현장접수의 납부 체크와 같은 칸만 바꾼다 (금액은 건드리지 않는다).
          const now = new Date().toISOString();
          const patch = {
            ...(input.paidTransfer === undefined ? {} : { paid_transfer: input.paidTransfer, transfer_at: input.paidTransfer ? now : null }),
            ...(input.paidCash === undefined ? {} : { paid_cash: input.paidCash, cash_at: input.paidCash ? now : null }),
          };
          const { data: existing, error: eErr } = await db.from("church_payments").select("id")
            .eq("church_id", church.id).eq("season_id", season.id).maybeSingle();
          if (eErr) throw eErr;
          const columns = "amount, paid_transfer, paid_cash";
          const { data, error: wErr } = existing
            ? await db.from("church_payments").update({ ...patch, updated_at: now }).eq("id", existing.id).select(columns).single()
            : await db.from("church_payments")
                .insert({ church_id: church.id, season_id: season.id, paid_transfer: false, paid_cash: false, amount: 0, ...patch })
                .select(columns).single();
          if (wErr) throw wErr;
          return { amount: data.amount, paidTransfer: data.paid_transfer, paidCash: data.paid_cash };
        },
      }),
    ),
  },
});
