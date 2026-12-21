// 4-2 단계 — 사전접수 확정(운영 이관) · 재확정 · 납부 체크 서버 함수.
// 모든 처리는 서버에서 공유 비밀번호(admin/staff)를 재검증한 뒤 실행한다.
// 활성 시즌 건만 대상으로 하며, 과거 시즌 데이터는 조회·수정하지 않는다.
// 처리 본문은 pre-registration-confirm.server.ts 에 있고 모바일 API 와 함께 쓴다.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  confirmInputSchema,
  confirmWithLock,
  loadChurchCandidates,
  savePreRegistrationPaid,
  type ChurchCandidate,
  type ConfirmResult,
} from "./pre-registration-confirm.server";

export type { ChurchCandidate };

const authSchema = z.object({ password: z.string().min(1) });

async function requireStaff(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
  return supabaseAdmin;
}

/** 확정 시 '기존 교회 연결' 후보 (활성 시즌 churches 유사검색). */
export const findChurchCandidates = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<ChurchCandidate[]> => {
    const db = await requireStaff(data.password);
    return loadChurchCandidates(db, data.id);
  });

const confirmSchema = authSchema.extend(confirmInputSchema.shape);

/** 확정/재확정 — 상태 applied 전환 + 운영 테이블(churches/people) 등록·갱신을 한 처리로 묶는다. */
export const confirmPreRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => confirmSchema.parse(d))
  .handler(async ({ data }): Promise<ConfirmResult> => {
    const db = await requireStaff(data.password);
    return confirmWithLock(db, { id: data.id, revision:data.revision, mode: data.mode, ...(data.churchId ? { churchId: data.churchId } : {}) });
  });

/** 회비 납부 완료 여부 토글 (표시 전용 값). */
export const setPreRegistrationPaid = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.extend({ id: z.string().uuid(), paid: z.boolean() }).parse(d))
  .handler(async ({ data }): Promise<{ paid: boolean }> => {
    const db = await requireStaff(data.password);
    return savePreRegistrationPaid(db, data.id, data.paid);
  });

async function requireAdmin(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin") throw new Error("전체관리자만 사용할 수 있습니다.");
  return supabaseAdmin;
}

export type StaleOperationLock = { owner: string; resourceKeys: string[]; startedAt: string };

/** 5분 이상 지난 확정 처리 잠금 목록 (전체관리자 전용, 조회만). */
export const listStaleOperationLocks = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.parse(d))
  .handler(async ({ data }): Promise<StaleOperationLock[]> => {
    const db = await requireAdmin(data.password);
    const { data: rows, error } = await db.rpc("stale_registration_operation_locks");
    if (error) throw new Error("잠금 목록을 불러오지 못했습니다.");
    return (rows ?? []).map((r) => ({ owner: r.owner, resourceKeys: r.resource_keys ?? [], startedAt: r.started_at }));
  });

/** 남은 잠금 수동 해제 (전체관리자 전용, 5분 이상 지난 잠금만 DB가 허용). */
export const forceReleaseOperationLock = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.extend({ owner: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<{ released: number }> => {
    const db = await requireAdmin(data.password);
    const { data: n, error } = await db.rpc("force_release_registration_operation", { p_owner: data.owner });
    if (error) {
      if (error.message.includes("LOCK_TOO_RECENT")) throw new Error("시작한 지 5분이 지나지 않은 잠금은 해제할 수 없습니다.");
      throw new Error("잠금 해제에 실패했습니다.");
    }
    return { released: n ?? 0 };
  });

export const previewReconfirmation = createServerFn({method:"POST"})
 .inputValidator((d:unknown)=>authSchema.extend({id:z.string().uuid()}).parse(d))
 .handler(async({data})=>(await import("./review-preview.server")).loadReview(await requireStaff(data.password),data.id));
