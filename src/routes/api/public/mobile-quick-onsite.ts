import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { adminDb, readAll, requireSeason, roleOf } from "@/lib/mobile-api.server";
import { quickSources } from "@/lib/mobile-quick.server";

export const Route = createFileRoute("/api/public/mobile-quick-onsite")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getQuickOnsite",
        output: z.object({
          seasonId: z.string(),
          adultAvailable: z.boolean(),
          departments: z.array(z.object({ id: z.string(), name: z.string(), denomination: z.string().nullable() })),
        }),
        handler: async ({ userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const rows = await readAll<{ id: string; name: string; source: string; denomination: string | null }>(
            (from, to) =>
              db
                .from("churches")
                .select("id, name, source, denomination")
                .eq("season_id", season.id)
                .ilike("name", "%세계로%")
                .order("name")
                .order("id")
                .range(from, to),
          );
          return { seasonId: season.id, ...(await quickSources(db, rows)) };
        },
      }),
    ),
  },
});
