import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { activeSeason, adminDb, readAll, readPeopleOfChurches, roleOf } from "@/lib/mobile-api.server";

const Cells = z.object({ maleStudent: z.number(), femaleStudent: z.number(), maleAdult: z.number(), femaleAdult: z.number() });
const Dashboard = z.object({
  homepage: z.object({
    people:z.number(),churches:z.number(),lodging:z.number(),lodgingChurches:z.number(),
    nonLodging:z.number(),nonLodgingChurches:z.number(),external:z.number(),segye:z.number(),unclassified:z.number(),
  }).nullable().optional(),
  churchCount: z.number(),
  peopleTotal: z.number(),
  lodgingTotal: z.number(),
  nonLodgingTotal: z.number(),
  checkedInChurches: z.number(),
  actualTotal: z.number(),
  lodging: Cells,
  nonLodging: Cells,
  preRegistrations: z.object({
    total: z.number(),
    submitted: z.number(),
    applied: z.number(),
    needsReview: z.number(),
    unpaid: z.number(),
  }),
});

const emptyCells = () => ({ maleStudent: 0, femaleStudent: 0, maleAdult: 0, femaleAdult: 0 });

export const Route = createFileRoute("/api/public/mobile-dashboard")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getDashboard",
        output: Dashboard,
        handler: async ({ userId }) => {
          const role=roleOf(userId);
          const db = await adminDb();
          const season = await activeSeason(db);
          const lodging = emptyCells();
          const nonLodging = emptyCells();
          const empty = {
            churchCount: 0, peopleTotal: 0, lodgingTotal: 0, nonLodgingTotal: 0, checkedInChurches: 0, actualTotal: 0,
            lodging, nonLodging,
            preRegistrations: { total: 0, submitted: 0, applied: 0, needsReview: 0, unpaid: 0 },
          };
          if (!season) return empty;
          // 웹 대시보드와 같은 기준: 활성 시즌 교회와 그 교회의 운영 명단.
          const homepage = role==="user" ? undefined : import("@/lib/imweb-orders.server")
            .then(({readHomepageStats})=>readHomepageStats(db,season.id)).catch(()=>null);
          const churches = await readAll<{ id: string; is_checked_in: boolean; actual_count: number | null }>((from, to) =>
            db.from("churches").select("id, is_checked_in, actual_count").eq("season_id", season.id).order("id").range(from, to),
          );
          const people = await readPeopleOfChurches<{ gender: string; age_group: string; lodging: boolean }>(
            db, churches.map((c) => c.id), "gender, age_group, lodging",
          );
          for (const p of people) {
            const cells = p.lodging ? lodging : nonLodging;
            const key = `${p.gender === "M" ? "male" : "female"}${p.age_group === "adult" ? "Adult" : "Student"}` as keyof typeof cells;
            cells[key] += 1;
          }
          const checked = churches.filter((c) => c.is_checked_in);
          const regs = await readAll<{ status: string; paid: boolean }>((from, to) =>
            db.from("pre_registrations").select("status, paid").eq("season_id", season.id).order("id").range(from, to),
          );
          const live = regs.filter((r) => r.status !== "homepage_cancelled");
          const lodgingTotal = people.filter((p) => p.lodging).length;
          return {
            homepage:await homepage,
            churchCount: churches.length,
            peopleTotal: people.length,
            lodgingTotal,
            nonLodgingTotal: people.length - lodgingTotal,
            checkedInChurches: checked.length,
            actualTotal: checked.reduce((sum, c) => sum + (c.actual_count ?? 0), 0),
            lodging,
            nonLodging,
            preRegistrations: {
              total: live.length,
              submitted: live.filter((r) => r.status === "submitted").length,
              applied: live.filter((r) => r.status === "applied").length,
              needsReview: live.filter((r) => r.status === "needs_review").length,
              unpaid: live.filter((r) => !r.paid).length,
            },
          };
        },
      }),
    ),
  },
});
