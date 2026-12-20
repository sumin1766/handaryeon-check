import { hintStaffViews } from "@/lib/mobile-api.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPatch } from "@/lib/api-route";
import { adminDb, friendly, requireSeason, requireStaff } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile-pre-registration-paid")({
  server: {
    handlers: apiHandlers(
      apiPatch({
        name: "setPreRegistrationPaid",
        input: z.object({ id: z.uuid(), paid: z.boolean() }),
        output: z.object({ paid: z.boolean() }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data, error } = await db.from("pre_registrations").select("id").eq("id", input.id).eq("season_id", season.id).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "사전접수 건을 찾을 수 없습니다.");
          // 웹 사전접수 관리의 "납부 완료/미납" 버튼과 같은 저장.
          const { savePreRegistrationPaid } = await import("@/lib/pre-registration-confirm.server");
          const result = await friendly(() => savePreRegistrationPaid(db, input.id, input.paid));
          await hintStaffViews(db);
          return result;
        },
      }),
    ),
  },
});
