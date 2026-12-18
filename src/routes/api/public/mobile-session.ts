import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { activeSeason, adminDb, requireAdmin, requireSeason, roleOf } from "@/lib/mobile-api.server";

const IntakeDefault = z.enum(["pre", "onsite"]);
const Session = z.object({
  role: z.enum(["admin", "staff", "user"]),
  season: z.object({ id: z.string(), name: z.string() }).nullable(),
  intakeDefault: IntakeDefault,
  // 웹 관리 화면 주소 (앱의 "웹에서 열기" 메뉴용).
  webUrl: z.string().nullable(),
});

export const Route = createFileRoute("/api/public/mobile-session")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getSession",
        output: Session,
        handler: async ({ userId }) => {
          const role = roleOf(userId);
          const db = await adminDb();
          const season = await activeSeason(db);
          let intakeDefault: "pre" | "onsite" = "pre";
          if (season) {
            const { data, error } = await db
              .from("app_settings")
              .select("mobile_intake_default")
              .eq("season_id", season.id)
              .maybeSingle();
            if (error) throw error;
            if (data?.mobile_intake_default === "onsite") intakeDefault = "onsite";
          }
          return {
            role,
            season: season ? { id: season.id, name: season.name } : null,
            intakeDefault,
            webUrl: process.env["LOVABLE_SITE_URL"] || "https://www.handaryeoncamp.space",
          };
        },
      }),
      apiPost({
        name: "setIntakeDefault",
        input: z.object({ value: IntakeDefault, seasonId: z.uuid().optional() }),
        output: z.object({ intakeDefault: IntakeDefault }),
        handler: async ({ input, userId }) => {
          requireAdmin(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          if (input.seasonId && input.seasonId !== season.id) throw apiError(409, "시즌이 변경되었습니다.");
          const { error } = await db.from("app_settings").upsert(
            { season_id: season.id, mobile_intake_default: input.value }, { onConflict: "season_id" },
          );
          if (error) throw error;
          return { intakeDefault: input.value };
        },
      }),
    ),
  },
});
