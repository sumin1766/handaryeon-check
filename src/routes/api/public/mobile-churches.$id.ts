import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { personToMember } from "@/lib/change-diff";
import { adminDb, readAll, requireSeason, requireStaff, roleOf } from "@/lib/mobile-api.server";

const Person = z.object({
  id: z.string(),
  name: z.string(),
  gender: z.string(),
  ageGroup: z.string(),
  lodging: z.boolean(),
  lodgingName: z.string().nullable(),
  note: z.string().nullable(),
  // 명단 수정 화면용 (웹 명단 수정과 같은 풀이): 구분 · 숙박 형태 · 연락처 · 시스템 표시를 뺀 비고.
  category: z.string(),
  lodgingType: z.enum(["church", "external", "none"]),
  phone: z.string(),
  memo: z.string(),
});
const ChurchDetail = z.object({
  id: z.string(),
  name: z.string(),
  denomination: z.string().nullable(),
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  memo: z.string().nullable(),
  source: z.string(),
  isCheckedIn: z.boolean(),
  checkedInAt: z.string().nullable(),
  actualCount: z.number().nullable(),
  payment: z.object({ amount: z.number(), paidTransfer: z.boolean(), paidCash: z.boolean() }).nullable(),
  people: z.array(Person),
});

function memberView(p: { gender: string; age_group: string; lodging: boolean; note: string | null }) {
  const m = personToMember(p);
  const lodgingType = m.lodging_type === "church" || m.lodging_type === "external" ? m.lodging_type : "none";
  return { category: m.category, lodgingType: lodgingType as "church" | "external" | "none", phone: m.phone ?? "", memo: m.note ?? "" };
}

export const Route = createFileRoute("/api/public/mobile-churches/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getChurch",
        input: z.object({ id: z.uuid() }),
        output: ChurchDetail,
        handler: async ({ input, userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data: church, error } = await db
            .from("churches")
            .select("id, name, denomination, contact_name, phone, memo, source, is_checked_in, checked_in_at, actual_count")
            .eq("id", input.id).eq("season_id", season.id).maybeSingle();
          if (error) throw error;
          if (!church) throw apiError(404, "교회를 찾을 수 없습니다.");
          const people = await readAll<{
            id: string; name: string; gender: string; age_group: string; lodging: boolean; lodging_id: string | null; note: string | null;
          }>((from, to) =>
            db.from("people").select("id, name, gender, age_group, lodging, lodging_id, note")
              .eq("church_id", church.id).order("created_at").order("id").range(from, to),
          );
          const lodgingIds = Array.from(new Set(people.map((p) => p.lodging_id).filter((v): v is string => !!v)));
          const lodgingNames = new Map<string, string>();
          if (lodgingIds.length) {
            const { data: ls, error: lErr } = await db.from("lodgings").select("id, name").in("id", lodgingIds);
            if (lErr) throw lErr;
            for (const l of ls ?? []) lodgingNames.set(l.id, l.name);
          }
          const { data: pay } = await db
            .from("church_payments").select("amount, paid_transfer, paid_cash")
            .eq("church_id", church.id).eq("season_id", season.id).maybeSingle();
          return {
            id: church.id,
            name: church.name,
            denomination: church.denomination,
            contactName: church.contact_name,
            phone: church.phone,
            memo: church.memo,
            source: church.source,
            isCheckedIn: church.is_checked_in,
            checkedInAt: church.checked_in_at,
            actualCount: church.actual_count,
            payment: pay ? { amount: pay.amount, paidTransfer: pay.paid_transfer, paidCash: pay.paid_cash } : null,
            people: people.map((p) => ({
              id: p.id,
              name: p.name,
              gender: p.gender,
              ageGroup: p.age_group,
              lodging: p.lodging,
              lodgingName: p.lodging_id ? lodgingNames.get(p.lodging_id) ?? null : null,
              note: p.note,
              ...memberView(p),
            })),
          };
        },
      }),
      apiPatch({
        name: "setChurchCheckin",
        input: z.object({ id: z.uuid(), checkedIn: z.boolean(), actualCount: z.number().int().min(0).max(99999).nullable() }),
        output: z.object({ isCheckedIn: z.boolean(), actualCount: z.number().nullable() }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          // 웹 QR 체크인 저장과 같은 세 칸만 바꾼다.
          const { data, error } = await db
            .from("churches")
            .update({
              is_checked_in: input.checkedIn,
              checked_in_at: input.checkedIn ? new Date().toISOString() : null,
              actual_count: input.checkedIn ? input.actualCount : null,
            })
            .eq("id", input.id).eq("season_id", season.id)
            .select("is_checked_in, actual_count").maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "교회를 찾을 수 없습니다.");
          return { isCheckedIn: data.is_checked_in, actualCount: data.actual_count };
        },
      }),
    ),
  },
});
