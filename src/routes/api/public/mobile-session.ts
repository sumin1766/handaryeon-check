import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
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
            const { data } = await db
              .from("app_settings")
              .select("mobile_intake_default")
              .eq("season_id", season.id)
              .maybeSingle();
            if (data?.mobile_intake_default === "onsite") intakeDefault = "onsite";
          }
          return {
            role,
            season: season ? { id: season.id, name: season.name } : null,
            intakeDefault,
            webUrl: process.env["LOVABLE_SITE_URL"] ?? null,
          };
        },
      }),
      apiPost({
        name: "setIntakeDefault",
        input: z.object({ value: IntakeDefault }),
        output: z.object({ intakeDefault: IntakeDefault }),
        handler: async ({ input, userId }) => {
          requireAdmin(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data: existing } = await db
            .from("app_settings")
            .select("season_id")
            .eq("season_id", season.id)
            .maybeSingle();
          const { error } = existing
            ? await db.from("app_settings").update({ mobile_intake_default: input.value }).eq("season_id", season.id)
            : await db.from("app_settings").insert({ season_id: season.id, mobile_intake_default: input.value });
          if (error) throw error;
          return { intakeDefault: input.value };
        },
      }),
    ),
  },
});
