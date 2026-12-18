import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { quickChurch } from "@/lib/mobile-quick.server";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { adminDb, readAll, readPeopleOfChurches, requireSeason, roleOf } from "@/lib/mobile-api.server";

const NewPerson = z.object({
  name: z.string().trim().min(1).max(60),
  note: z.string().trim().max(200).nullable().optional(),
  gender: z.enum(["M", "F"]),
  ageGroup: z.enum(["student", "adult"]),
  lodging: z.boolean(),
});

export const Route = createFileRoute("/api/public/mobile-onsite")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listOnsiteChurches",
        output: z.object({
          churches: z.array(z.object({
            id: z.string(),
            name: z.string(),
            createdAt: z.string(),
            total: z.number(),
            lodging: z.number(),
            unassigned: z.number(),
            paidTransfer: z.boolean(),
            paidCash: z.boolean(),
          })),
        }),
        handler: async ({ userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const churches = await readAll<{ id: string; name: string; created_at: string }>((from, to) =>
            db.from("churches").select("id, name, created_at").eq("season_id", season.id).eq("source", "onsite")
              .order("created_at", { ascending: false }).order("id").range(from, to),
          );
          const people = await readPeopleOfChurches<{ church_id: string; lodging: boolean; lodging_id: string | null }>(
            db, churches.map((c) => c.id), "church_id, lodging, lodging_id",
          );
          const pays = await readAll<{ church_id: string; paid_transfer: boolean; paid_cash: boolean }>((from, to) =>
            db.from("church_payments").select("church_id, paid_transfer, paid_cash").eq("season_id", season.id).order("id").range(from, to),
          );
          const pay = new Map(pays.map((p) => [p.church_id, p]));
          return {
            churches: churches.map((c) => {
              const mine = people.filter((p) => p.church_id === c.id);
              return {
                id: c.id,
                name: c.name,
                createdAt: c.created_at,
                total: mine.length,
                lodging: mine.filter((p) => p.lodging).length,
                unassigned: mine.filter((p) => p.lodging && !p.lodging_id).length,
                paidTransfer: pay.get(c.id)?.paid_transfer ?? false,
                paidCash: pay.get(c.id)?.paid_cash ?? false,
              };
            }),
          };
        },
      }),
      apiPost({
        name: "createOnsiteChurch",
        input: z.object({
          churchName: z.string().trim().min(1).max(100),
          contactName: z.string().trim().max(60).optional(),
          phone: z.string().trim().max(30).optional(),
          people: z.array(NewPerson).max(500),
          seasonId: z.uuid().optional(),
          quick: z.enum(["department", "adult"]).optional(),
          departmentId: z.uuid().optional(),
        }),
        output: z.object({ churchId: z.string(), count: z.number() }),
        handler: async ({ input, userId }) => {
          // 앱에서는 세 역할 모두 현장접수를 등록할 수 있다 (운영자 결정).
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          if (input.seasonId && season.id !== input.seasonId) throw apiError(409, "시즌이 바뀌었습니다. 새로고침해 주세요.");
          const first = input.people[0];
          if (!first) throw apiError(409, "참석자를 한 명 이상 입력해 주세요.");
          if (input.quick) {
            const adult = input.quick === "adult";
            if (!input.seasonId || input.people.length !== 1 || (adult ? !!input.departmentId : !input.departmentId) ||
                first.ageGroup !== (adult ? "adult" : "student") || (adult && first.lodging)) {
              throw apiError(409, "빠른 등록 구분과 숙박 정보를 확인해 주세요.");
            }
          }
          const churchFields = input.quick
            ? await quickChurch(db, season.id, input.departmentId, first.name)
            : { name: input.churchName, contact_name: input.contactName || null, phone: input.phone || null };
          // 웹 현장접수(/onsite)의 "교회 단위 등록"과 같은 값으로 저장한다.
          const { data: church, error } = await db
            .from("churches")
            .insert({
              season_id: season.id,
              ...churchFields,
              source: "onsite",
              is_checked_in: true,
              checked_in_at: new Date().toISOString(),
              actual_count: input.people.length,
            })
            .select("id")
            .single();
          if (error) throw error;
          if (input.people.length) {
            const { error: pErr } = await db.from("people").insert(
              input.people.map((p) => ({
                church_id: church.id,
                name: p.name,
                note: p.note || null,
                gender: p.gender,
                age_group: p.ageGroup,
                lodging: p.lodging,
              })),
            );
            if (pErr) {
              // 명단 저장이 실패하면 방금 만든 교회도 되돌린다 (빈 교회가 남지 않게).
              await db.from("churches").delete().eq("id", church.id).eq("season_id", season.id);
              throw pErr;
            }
          }
          return { churchId: church.id, count: input.people.length };
        },
      }),
    ),
  },
});
