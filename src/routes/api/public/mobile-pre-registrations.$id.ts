import { hintStaffViews } from "@/lib/mobile-api.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { adminDb, friendly, requireSeason, requireStaff, type Db } from "@/lib/mobile-api.server";

const Names = z.array(z.object({ name: z.string(), overlap: z.boolean() }));

/** 활성 시즌 접수인지 먼저 확인한다 (과거 시즌은 앱에서 바꾸지 않는다). */
async function requireActiveRegistration(db: Db, id: string) {
  const season = await requireSeason(db);
  const { data, error } = await db.from("pre_registrations").select("id").eq("id", id).eq("season_id", season.id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, "사전접수 건을 찾을 수 없습니다.");
}

export const Route = createFileRoute("/api/public/mobile-pre-registrations/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getConfirmCandidates",
        input: z.object({ id: z.uuid() }),
        output: z.object({
          review:z.object({
            revision:z.string(), oldCount:z.number(),newCount:z.number(),
            fees:z.array(z.object({title:z.string(),value:z.string()})),
            rows:z.array(z.object({before:z.string(),after:z.string(),tag:z.string()})),
          }).nullable().optional(),
          candidates: z.array(z.object({
            id: z.string(), name: z.string(), denomination: z.string().nullable(), peopleCount: z.number(), exact: z.boolean(),
            address: z.object({ incoming: z.string(), existing: z.string(), verdict: z.string() }),
            names: z.object({ incoming: Names, existing: Names, count: z.number() }),
          })),
        }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          await requireActiveRegistration(db, input.id);
          const { loadChurchCandidates } = await import("@/lib/pre-registration-confirm.server");
          const {loadReview}=await import("@/lib/review-preview.server");
          const review=await friendly(()=>loadReview(db,input.id));
          return { review, candidates: await friendly(() => loadChurchCandidates(db, input.id)) };
        },
      }),
      apiPost({
        name: "confirmPreRegistration",
        input: z.object({ id: z.uuid(), mode: z.enum(["link", "new"]), churchId: z.uuid().optional(), revision:z.string().length(64).optional() }),
        output: z.object({
          churchId: z.string(),
          peopleCount: z.number(),
          amount: z.number(),
          // 첫 확정일 때만 알림톡 결과가 온다. 재확정은 null (발송하지 않음).
          notification: z.string().nullable(),
        }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          await requireActiveRegistration(db, input.id);
          // 웹의 확정·재확정과 같은 본문 (잠금, 취소 보관 확인, 운영 명단 반영, 첫 확정 알림톡).
          const { confirmWithLock } = await import("@/lib/pre-registration-confirm.server");
          const result = await friendly(() =>
            confirmWithLock(db, { id: input.id, revision:input.revision, mode: input.mode, ...(input.churchId ? { churchId: input.churchId } : {}) }),
          );
          await hintStaffViews(db);
          return {
            churchId: result.churchId,
            peopleCount: result.peopleCount,
            amount: result.amount,
            notification: result.notification ? String(result.notification.status) : null,
          };
        },
      }),
      apiPatch({
        name: "updatePreRegistrationContact",
        input: z.object({
          id: z.uuid(),
          churchName: z.string().max(100),
          denomination: z.string().max(100),
          managerName: z.string().max(50),
          managerPhone: z.string().max(30),
        }),
        output: z.object({ changed: z.boolean(), churchUpdated: z.boolean(), churchNote: z.string().nullable() }),
        handler: async ({ input, userId }) => {
          const role = requireStaff(userId);
          if (role === "user") throw apiError(403, "변경 권한이 없습니다.");
          const db = await adminDb();
          await requireActiveRegistration(db, input.id);
          // 웹 "담당자 수정"과 같은 본문 (잠금, 보관 기록, 교회 정보 동기화 규칙, 이력).
          const { runBasicInfoEdit } = await import("@/lib/pre-registration-basic-info");
          const r = await friendly(() => runBasicInfoEdit(db, { ...input, password: "-" }, role));
          if (r.changed) await hintStaffViews(db);
          return { changed: r.changed, churchUpdated: r.churchUpdated, churchNote: r.churchNote };
        },
      }),
    ),
  },
});
