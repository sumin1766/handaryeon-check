import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { ALL_MEMBER_CATEGORIES, isPhoneOptional } from "@/lib/member-categories";
import { adminDb, readAll, requireSeason, requireStaff } from "@/lib/mobile-api.server";
import { isPhoneComplete } from "@/lib/phone-format";
import { rowToPersonFields } from "@/lib/roster-edit";

const Row = z.object({
  name: z.string().trim().min(1).max(60),
  phone: z.string().max(30),
  category: z.enum(ALL_MEMBER_CATEGORIES),
  lodgingType: z.enum(["church", "external", "none"]),
  note: z.string().max(200),
});
type RowInput = z.infer<typeof Row>;
const fields = (r: RowInput) => rowToPersonFields({ name: r.name, phone: r.phone, category: r.category, lodging_type: r.lodgingType, note: r.note });

type PersonRow = {
  id: string; name: string; note: string | null; gender: string; age_group: string; lodging: boolean; pre_registration_id: string | null;
};

export const Route = createFileRoute("/api/public/mobile-church-roster")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "saveChurchRoster",
        input: z.object({
          churchId: z.uuid(),
          updates: z.array(Row.extend({ id: z.uuid() })).max(2000),
          removes: z.array(z.uuid()).max(2000),
          adds: z.array(Row).max(500),
        }),
        output: z.object({ updated: z.number(), removed: z.number(), added: z.number(), historyLogged: z.boolean() }),
        handler: async ({ input, userId }) => {
          const role = requireStaff(userId);
          if (role === "user") throw apiError(403, "변경 권한이 없습니다.");
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data: church, error } = await db.from("churches").select("id").eq("id", input.churchId).eq("season_id", season.id).maybeSingle();
          if (error) throw error;
          if (!church) throw apiError(404, "교회를 찾을 수 없습니다.");

          for (const r of [...input.updates, ...input.adds]) {
            if (!isPhoneOptional(r.category) && r.phone && !isPhoneComplete(r.phone)) {
              throw apiError(409, `${r.name}: 전화번호 뒤 8자리를 모두 입력해 주세요.`);
            }
          }

          const columns = "id, name, note, gender, age_group, lodging, pre_registration_id";
          const read = () =>
            readAll<PersonRow>((from, to) =>
              db.from("people").select(columns).eq("church_id", church.id).order("created_at").order("id").range(from, to),
            );
          const before = await read();
          const own = new Map(before.map((p) => [p.id, p]));
          if ([...input.updates.map((u) => u.id), ...input.removes].some((id) => !own.has(id))) {
            throw apiError(409, "명단이 다른 곳에서 바뀌었습니다. 새로 고친 뒤 다시 시도해 주세요.");
          }

          // 웹 "명단 수정"과 같은 순서·같은 값: 바뀐 행만 수정 → 삭제 → 추가.
          const removing = new Set(input.removes);
          let updated = 0;
          for (const u of input.updates) {
            if (removing.has(u.id)) continue;
            const next = fields(u);
            const cur = own.get(u.id)!;
            if (cur.name === next.name && cur.gender === next.gender && cur.age_group === next.age_group && cur.lodging === next.lodging && (cur.note ?? null) === next.note) continue;
            const { error: uErr } = await db.from("people").update(next).eq("id", u.id).eq("church_id", church.id);
            if (uErr) throw uErr;
            updated += 1;
          }
          if (removing.size) {
            const { error: dErr } = await db.from("people").delete().in("id", [...removing]).eq("church_id", church.id);
            if (dErr) throw dErr;
          }
          if (input.adds.length) {
            // 추가 인원은 확정된 접수가 하나뿐일 때만 그 접수에 묶는다 (웹과 같은 기준).
            const { data: regs, error: rErr } = await db.from("pre_registrations").select("id")
              .eq("church_id", church.id).eq("season_id", season.id).in("status", ["applied", "needs_review"]);
            if (rErr) throw rErr;
            const batch = regs?.length === 1 ? regs[0]!.id : null;
            const { error: iErr } = await db.from("people").insert(
              input.adds.map((a) => ({ church_id: church.id, ...fields(a), ...(batch ? { pre_registration_id: batch } : {}) })),
            );
            if (iErr) throw iErr;
          }

          let historyLogged = true;
          try {
            const { logRegistryEdit } = await import("@/lib/registry-change-log.server");
            await logRegistryEdit(db, role, { churchId: church.id, before, after: await read() });
          } catch (e) {
            console.error("[mobile roster] change log failed", e instanceof Error ? e.message : "");
            historyLogged = false;
          }
          return { updated, removed: removing.size, added: input.adds.length, historyLogged };
        },
      }),
    ),
  },
});
