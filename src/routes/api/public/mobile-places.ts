import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { adminDb, requireSeason, requireStaff } from "@/lib/mobile-api.server";

const Place = z.object({ id: z.string(), name: z.string(), purpose: z.string().nullable(), note: z.string().nullable() });

export const Route = createFileRoute("/api/public/mobile-places")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listPlaces",
        output: z.object({ places: z.array(Place) }),
        handler: async ({ userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data, error } = await db.from("places").select("id, name, purpose, note").eq("season_id", season.id).order("name").order("id");
          if (error) throw error;
          return { places: data ?? [] };
        },
      }),
      apiPatch({
        name: "updatePlace",
        input: z.object({ id: z.uuid(), purpose: z.string().trim().max(200), note: z.string().trim().max(500) }),
        output: Place,
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          // 웹 장소배치의 "용도 저장"과 같은 두 칸.
          const { data, error } = await db.from("places")
            .update({ purpose: input.purpose || null, note: input.note || null })
            .eq("id", input.id).eq("season_id", season.id)
            .select("id, name, purpose, note").maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "장소를 찾을 수 없습니다.");
          return data;
        },
      }),
    ),
  },
});
