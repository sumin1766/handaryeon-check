// 사전접수 관리 — 조회 전용 서버 함수 (방식 B).
// 익명에게 테이블을 열지 않고, 공유 비밀번호를 서버에서 재검증한 뒤
// 활성 시즌의 사전접수 데이터만 반환한다. 쓰기/삭제 기능은 없다.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { CategoryFeeMap } from "./member-categories";
import type { NotificationResult } from "./solapi-notification";
import type { HomepageCancellation } from "./imweb-orders";

export type PreRegStatus = "submitted" | "applied" | "needs_review";

export type AdminMember = {
  id: string;
  name: string;
  phone: string | null;
  category: string;
  lodging_type: string;
};

export type AdminPreRegistration = {
  id: string;
  church_name: string;
  denomination: string | null;
  manager_name: string;
  manager_phone: string;
  region: string;
  head_count: number;
  expected_fee: number;
  status: string;
  access_token: string;
  created_at: string;
  updated_at: string;
  applied_at: string | null;
  church_id: string | null;
  paid: boolean;
  paid_at: string | null;
  members: AdminMember[];
  /** operating = 확정 건, 접수 명단(people)에서 읽은 값 */
  source: "operating" | "pre";
  notification: NotificationResult | null;
  /** 같은 담당자 번호 묶음의 다른 접수로 이미 발송됨 (표시 전용) */
  notification_represented: boolean;
  /** 확정 후 자가 수정으로 회비가 늘어 추가 납부가 필요한지 (표시 전용) */
  needs_additional_payment: boolean;
  homepage_cancellation: HomepageCancellation;
  cancelled_at: string | null;
  cancel_restore_needed: boolean;
  cancel_checked_in: boolean;
};

export type AdminChange = {
  id: string;
  change_type: string;
  before_count: number;
  after_count: number;
  fee_delta: number;
  resolved: boolean;
  note: string | null;
  created_at: string;
  actor: string | null;
  details: string[];
};

const authSchema = z.object({ password: z.string().min(1) });

async function requireStaff(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
  return supabaseAdmin;
}

async function requireAdmin(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin") throw new Error("전체관리자만 사용할 수 있습니다.");
  return supabaseAdmin;
}

export const listPreRegistrations = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.parse(d))
  .handler(async ({ data }): Promise<{ seasonId: string | null; rows: AdminPreRegistration[]; preRegFee: number; categoryFees: CategoryFeeMap }> => {
    const db = await requireStaff(data.password);
    const { loadPreRegistrations } = await import("./pre-registration-admin-list.server");
    return loadPreRegistrations(db);
  });

export const getPreRegistrationChanges = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<AdminChange[]> => {
    const db = await requireStaff(data.password);
    const { data: rows } = await db
      .from("pre_registration_changes")
      .select("*")
      .eq("pre_registration_id", data.id)
      .order("created_at", { ascending: true });
    return (rows ?? []).map((r: any) => ({
      ...r,
      actor: r.actor ?? null,
      details: Array.isArray(r.details) ? r.details.filter((x: unknown) => typeof x === "string") : [],
    })) as AdminChange[];
  });

export const restoreHomepageCancelledRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => authSchema.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const db = await requireAdmin(data.password);
    const { data: season, error } = await db.from("seasons").select("id").eq("is_active", true)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error || !season) throw new Error("활성 시즌을 확인하지 못했습니다.");
    const { restoreHomepageCancellation } = await import("./pre-registration-cancellation.server");
    return restoreHomepageCancellation(db, season.id, data.id);
  });
