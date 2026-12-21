import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import {
  adminDb,
  requireSeason,
  requireStaff,
  readAll,
  readPeopleOfChurches,
} from "@/lib/mobile-api.server";
import {
  confirmedRegionUnits,
  type RegionChurch,
  type RegionRegistration,
} from "@/lib/region-stats";
import { shortAddress } from "@/lib/roster-edit";
export const Route = createFileRoute("/api/public/mobile-table-export")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "exportMobileTable",
        input: z.object({
          kind: z.enum(["roster", "rooms", "places"]),
          ids: z.array(z.uuid()).max(10000),
        }),
        output: z.object({ rows: z.array(z.array(z.string())) }),
        handler: async ({ userId, input }) => {
          requireStaff(userId);
          const db = await adminDb(),
            { id } = await requireSeason(db);
          const rows: string[][] = [];
          if (input.kind === "roster") {
            const ids = new Set(input.ids);
            const churches = (
              await readAll<
                RegionChurch & {
                  name: string;
                  denomination: string | null;
                  contact_name: string | null;
                  phone: string | null;
                }
              >((a, b) =>
                db
                  .from("churches")
                  .select(
                    "id,season_id,primary_pre_registration_id,name,denomination,contact_name,phone",
                  )
                  .eq("season_id", id)
                  .order("id")
                  .range(a, b),
              )
            ).filter((c) => ids.has(c.id));
            if (churches.length !== ids.size)
              throw apiError(409, "명단이 변경되었습니다. 새로고침해 주세요.");
            const regs = await readAll<
              RegionRegistration & { manager_name: string; manager_phone: string }
            >((a, b) =>
              db
                .from("pre_registrations")
                .select(
                  "id,season_id,church_id,region_sido,region_sigungu,created_at,status,manager_name,manager_phone",
                )
                .eq("season_id", id)
                .order("id")
                .range(a, b),
            );
            const addresses = new Map(
              confirmedRegionUnits(id, churches, regs).map((u) => [
                u.churchId,
                shortAddress(u.address),
              ]),
            );
            const counts = new Map<string, { total: number; stay: number }>();
            for (const p of await readPeopleOfChurches<{ church_id: string; lodging: boolean }>(
              db,
              [...ids],
              "church_id,lodging",
            )) {
              const c = counts.get(p.church_id) ?? { total: 0, stay: 0 };
              c.total++;
              if (p.lodging) c.stay++;
              counts.set(p.church_id, c);
            }
            for (const c of churches.sort((a, b) => a.name.localeCompare(b.name, "ko"))) {
              const primary = regs.find(
                (r) => r.id === c.primary_pre_registration_id && r.church_id === c.id,
              );
              const { total, stay } = counts.get(c.id) ?? { total: 0, stay: 0 };
              rows.push([
                c.name,
                c.denomination ?? "",
                addresses.get(c.id) ?? "",
                [primary?.manager_name ?? c.contact_name, primary?.manager_phone ?? c.phone]
                  .filter(Boolean)
                  .join(" / ") || "-",
                String(stay),
                String(total - stay),
                String(total),
              ]);
            }
            return { rows };
          }
          const rooms = await readAll<{
            id: string;
            name: string;
            building: string;
            floor: string | null;
            gender: string | null;
            active: boolean;
            note: string | null;
          }>((a, b) =>
            db
              .from("lodgings")
              .select("id,name,building,floor,gender,active,note")
              .eq("season_id", id)
              .order("sort_order")
              .order("id")
              .range(a, b),
          );
          if (input.kind === "places") {
            for (const r of rooms)
              rows.push([
                "숙소",
                r.name,
                [r.building, r.floor].filter(Boolean).join(" · ") + (r.active ? "" : " (비활성)"),
                r.note ?? "",
              ]);
            for (const p of await readAll<{
              name: string;
              purpose: string | null;
              note: string | null;
            }>((a, b) =>
              db
                .from("places")
                .select("name,purpose,note")
                .eq("season_id", id)
                .order("name")
                .order("id")
                .range(a, b),
            ))
              rows.push(["장소", p.name, p.purpose ?? "", p.note ?? ""]);
            return { rows };
          }
          const churches = await readAll<{ id: string; name: string }>((a, b) =>
            db.from("churches").select("id,name").eq("season_id", id).order("id").range(a, b),
          );
          const counts = new Map<string, { male: number; female: number; total: number }>();
          for (const p of await readPeopleOfChurches<{
            church_id: string;
            gender: string;
            lodging_id: string | null;
          }>(
            db,
            churches.map((c) => c.id),
            "church_id,gender,lodging_id",
          )) {
            if (!p.lodging_id) continue;
            const key = p.lodging_id + ":" + p.church_id,
              c = counts.get(key) ?? { male: 0, female: 0, total: 0 };
            c.total++;
            if (p.gender === "M") c.male++;
            if (p.gender === "F") c.female++;
            counts.set(key, c);
          }
          churches.sort((a, b) => a.name.localeCompare(b.name, "ko"));
          for (const r of rooms.sort((a, b) =>
            [a.building, a.floor, a.name]
              .join(" ")
              .localeCompare([b.building, b.floor, b.name].join(" "), "ko"),
          )) {
            for (const c of churches) {
              const n = counts.get(r.id + ":" + c.id);
              if (n)
                rows.push([
                  r.name,
                  r.building ?? "",
                  String(r.floor ?? ""),
                  r.gender === "M" ? "남" : r.gender === "F" ? "여" : "",
                  c.name,
                  String(n.male),
                  String(n.female),
                  String(n.total),
                ]);
            }
          }
          return { rows };
        },
      }),
    ),
  },
});
