import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { adminDb, readAll, readPeopleOfChurches, requireSeason, requireStaff, roleOf, type Db } from "@/lib/mobile-api.server";
import { readHomepageLodgingSummary } from "@/lib/imweb-orders.server";
import type { HomepageLodgingSummary } from "@/lib/lodging-simulation";
import { groupRegisteredLodging } from "@/lib/lodging-simulation";
import { GenderPlanSnapshotSchema } from "@/lib/lodging-gender-plan-schema";
import { readGenderPlanSnapshot } from "@/lib/lodging-gender-plan.server";
import { sortLodgings } from "@/lib/lodging-sort";

const Gender = z.enum(["M", "F"]);
const SimulationGroup = z.object({ churchId: z.string(), churchName: z.string(), gender: Gender.nullable(), count: z.number().int().nonnegative() });
const RoomChurch = z.object({ churchId: z.string(), churchName: z.string(), count: z.number().int().nonnegative() });
type P = { id: string; church_id: string; gender: string; lodging: boolean; lodging_id: string | null };

async function seasonChurches(db: Db, seasonId: string) {
  return readAll<{ id: string; name: string; denomination: string | null }>((from, to) =>
    db.from("churches").select("id, name, denomination").eq("season_id", seasonId).order("id").range(from, to),
  );
}

export const Route = createFileRoute("/api/public/mobile-lodgings")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listLodgings",
        output: z.object({
          rooms: z.array(z.object({
            id: z.string(),
            name: z.string(),
            building: z.string(),
            floor: z.string().nullable(),
            gender: z.string().nullable(),
            capacity: z.number(),
            occupied: z.number(),
            churches: z.array(z.object({ churchId: z.string(), churchName: z.string(), count: z.number() })),
          })),
          unassigned: z.array(z.object({ churchId: z.string(), churchName: z.string(), gender: Gender, count: z.number() })),
          // Additive: installed older apps still receive their original rooms/unassigned.
          // New clients only run simulations when this complete season snapshot is present.
          simulation: z.object({
            seasonId: z.string(), seasonName: z.string(),
            rooms: z.array(z.object({
              id: z.string(), name: z.string(), building: z.string(), floor: z.string().nullable(),
              gender: z.string().nullable(), capacity: z.number(), active: z.boolean(), sort_order: z.number(),
              note: z.string().nullable(), occupied: z.number(), churches: z.array(RoomChurch),
            })),
            groups: z.array(SimulationGroup), actualUnassigned: z.array(SimulationGroup), actualAssigned: z.object({M: z.number().int().nonnegative(), F: z.number().int().nonnegative(), unknown: z.number().int().nonnegative()}), nonLodging: z.number().int().nonnegative(),
            genderPlan: GenderPlanSnapshotSchema.optional(),
            homepage: z.object({orderCount:z.number().int().nonnegative(),lodging:z.number().int().nonnegative(),unclassified:z.number().int().nonnegative(),confirmedMale:z.number().int().nonnegative(),confirmedFemale:z.number().int().nonnegative(),confirmedUnknown:z.number().int().nonnegative()}).optional(),
          }).optional(),
        }),
        handler: async ({ userId }) => {
          const role = roleOf(userId);
          const canSimulate = role === "admin" || role === "staff";
          const db = await adminDb();
          const season = await requireSeason(db);
          const lodgings = await readAll<{ id: string; name: string; building: string; floor: string | null; gender: string | null; capacity: number; sort_order: number; note: string | null; active: boolean }>((from, to) => {
            const q = db.from("lodgings").select("id, name, building, floor, gender, capacity, sort_order, note, active").eq("season_id", season.id);
            return (canSimulate ? q : q.eq("active", true)).order("sort_order").order("id").range(from, to);
          });
          const churches = await seasonChurches(db, season.id);
          const names = new Map(churches.map((c) => [c.id, c.name]));
          const allPeople = await readPeopleOfChurches<P>(db, churches.map((c) => c.id), "id, church_id, gender, lodging, lodging_id");
          const people = allPeople.filter((p) => p.lodging || p.lodging_id);

          const groups = new Map<string, { churchId: string; gender: "M" | "F"; count: number }>();
          for (const p of people) {
            if (p.lodging_id || !p.lodging) continue;
            const gender = p.gender === "F" ? "F" : "M";
            const key = `${p.church_id}:${gender}`;
            const g = groups.get(key) ?? { churchId: p.church_id, gender, count: 0 };
            g.count += 1;
            groups.set(key, g);
          }
          const labels = new Map(churches.map(c => [c.id, c.denomination ? `${c.name}(${c.denomination})` : c.name]));
          let simulation: undefined | { seasonId: string; seasonName: string; rooms: Array<typeof lodgings[number] & { occupied: number; churches: { churchId: string; churchName: string; count: number }[] }>; groups: ReturnType<typeof groupRegisteredLodging>["groups"]; actualUnassigned: ReturnType<typeof groupRegisteredLodging>["groups"]; actualAssigned: { M: number; F: number; unknown: number }; nonLodging: number; homepage?: HomepageLodgingSummary; genderPlan?: Awaited<ReturnType<typeof readGenderPlanSnapshot>> };
          if (canSimulate) {
            const { data: settings, error: settingsError } = await db.from("app_settings")
              .select("lodging_manual_order").eq("season_id", season.id).maybeSingle();
            if (!settingsError) {
            const registered = groupRegisteredLodging(allPeople, labels);
            // A failed or absent homepage read is never presented as zero bookings.
            const homepage = await readHomepageLodgingSummary(db, season.id).catch(() => undefined);
            const rawGenderPlan = await readGenderPlanSnapshot(db,season.id).catch(()=>undefined);
            const genderPlan = rawGenderPlan ? {...rawGenderPlan,applyAvailable:role==="admin"&&rawGenderPlan.applyAvailable}:undefined;
            const actualUnassigned = groupRegisteredLodging(allPeople.filter(p => !p.lodging_id), labels).groups;
            simulation = {
              seasonId: season.id, seasonName: season.name,
              rooms: sortLodgings(lodgings, !!settings?.lodging_manual_order).map(l => {
                const inside = people.filter(p => p.lodging_id === l.id);
                const byChurch = new Map<string, number>();
                for (const p of inside) byChurch.set(p.church_id, (byChurch.get(p.church_id) ?? 0) + 1);
                return { ...l, occupied: inside.length, churches: [...byChurch].map(([churchId, count]) => ({ churchId, churchName: labels.get(churchId) ?? "", count })) };
              }),
              ...registered, actualUnassigned, homepage, genderPlan,
              actualAssigned: {
                M: allPeople.filter(p => p.lodging_id && p.gender === "M").length,
                F: allPeople.filter(p => p.lodging_id && p.gender === "F").length,
                unknown: allPeople.filter(p => p.lodging_id && p.gender !== "M" && p.gender !== "F").length,
              },
            };
            }
          }
          return {
            rooms: lodgings.filter(l => l.active).map((l) => {
              const inside = people.filter((p) => p.lodging_id === l.id);
              const byChurch = new Map<string, number>();
              for (const p of inside) byChurch.set(p.church_id, (byChurch.get(p.church_id) ?? 0) + 1);
              return {
                id: l.id,
                name: l.name,
                building: l.building,
                floor: l.floor,
                gender: l.gender,
                capacity: l.capacity,
                occupied: inside.length,
                churches: [...byChurch].map(([churchId, count]) => ({ churchId, churchName: names.get(churchId) ?? "", count })),
              };
            }),
            unassigned: [...groups.values()]
              .map((g) => ({ ...g, churchName: names.get(g.churchId) ?? "" }))
              .sort((a, b) => a.churchName.localeCompare(b.churchName, "ko") || a.gender.localeCompare(b.gender)),
            simulation,
          };
        },
      }),
      apiPost({
        name: "assignLodging",
        input: z.object({ lodgingId: z.uuid(), churchId: z.uuid(), gender: Gender }),
        output: z.object({ assigned: z.number() }),
        handler: async ({ input, userId }) => {
          // 현장접수 뒤 바로 배정할 수 있게 웹 현장접수처럼 모든 역할에 연다.
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const [{ data: room, error }, { data: church, error: cErr }] = await Promise.all([
            db.from("lodgings").select("id, gender").eq("id", input.lodgingId).eq("season_id", season.id).eq("active", true).maybeSingle(),
            db.from("churches").select("id").eq("id", input.churchId).eq("season_id", season.id).maybeSingle(),
          ]);
          if (error) throw error;
          if (cErr) throw cErr;
          if (!room || !church) throw apiError(404, "숙소 또는 교회를 찾을 수 없습니다.");
          if (room.gender && room.gender !== input.gender) throw apiError(409, "성별이 다른 숙소에는 배정할 수 없습니다.");
          // 웹 숙소배치와 같은 저장: 이 교회의 미배정 숙박 인원(해당 성별)을 그 방으로.
          const { data, error: uErr } = await db.from("people")
            .update({ lodging_id: room.id, lodging: true })
            .eq("church_id", church.id).eq("gender", input.gender).eq("lodging", true).is("lodging_id", null)
            .select("id");
          if (uErr) throw uErr;
          return { assigned: data?.length ?? 0 };
        },
      }),
      apiPatch({
        name: "unassignLodging",
        input: z.object({ lodgingId: z.uuid(), churchId: z.uuid() }),
        output: z.object({ released: z.number() }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data: church, error } = await db.from("churches").select("id").eq("id", input.churchId).eq("season_id", season.id).maybeSingle();
          if (error) throw error;
          if (!church) throw apiError(404, "교회를 찾을 수 없습니다.");
          // 웹 숙소배치의 "배치 해제"와 같이 방 배정만 비운다 (숙박 여부는 그대로).
          const { data, error: uErr } = await db.from("people")
            .update({ lodging_id: null })
            .eq("church_id", church.id).eq("lodging_id", input.lodgingId)
            .select("id");
          if (uErr) throw uErr;
          return { released: data?.length ?? 0 };
        },
      }),
    ),
  },
});
