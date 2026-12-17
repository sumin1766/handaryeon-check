import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { adminDb, requireSeason, roleOf } from "@/lib/mobile-api.server";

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
      apiPost({
        name: "createOnsiteChurch",
        input: z.object({
          churchName: z.string().trim().min(1).max(100),
          contactName: z.string().trim().max(60).optional(),
          phone: z.string().trim().max(30).optional(),
          people: z.array(NewPerson).max(500),
        }),
        output: z.object({ churchId: z.string(), count: z.number() }),
        handler: async ({ input, userId }) => {
          // 앱에서는 세 역할 모두 현장접수를 등록할 수 있다 (운영자 결정).
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          // 웹 현장접수(/onsite)의 "교회 단위 등록"과 같은 값으로 저장한다.
          const { data: church, error } = await db
            .from("churches")
            .insert({
              season_id: season.id,
              name: input.churchName,
              contact_name: input.contactName || null,
              phone: input.phone || null,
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
