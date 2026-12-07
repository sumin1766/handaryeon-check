import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { normalizeHandover, type HandoverNote } from "./pre-registration-handover";

// db-gateway 미경유. verify_password로 admin/staff만 허용(그 외 401).
async function requireStaff(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin" && role !== "staff") {
    const { setResponseStatus } = await import("@tanstack/react-start/server");
    setResponseStatus(401);
    throw new Error("접근 권한이 없습니다.");
  }
  return supabaseAdmin;
}

/** 시즌 내 접수들의 보관 기록 목록. */
export const listHandoverNotes = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ password: z.string().min(1), seasonId: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<HandoverNote[]> => {
    const db = await requireStaff(data.password);
    const { data: regs } = await db.from("pre_registrations").select("id").eq("season_id", data.seasonId);
    const ids = (regs ?? []).map((r) => r.id);
    const out: HandoverNote[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data: rows, error } = await db.from("pre_registration_handover_notes")
        .select("pre_registration_id, original_manager_name, original_manager_phone, memo, updated_at")
        .in("pre_registration_id", ids.slice(i, i + 100));
      if (error) throw new Error("담당자 기록을 불러오지 못했습니다.");
      for (const r of rows ?? []) out.push({ preRegistrationId: r.pre_registration_id, name: r.original_manager_name, phone: r.original_manager_phone, memo: r.memo, updatedAt: r.updated_at });
    }
    return out;
  });

/** 보관 기록·메모 직접 수정(admin/staff). */
export const saveHandoverNote = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    password: z.string().min(1), preRegistrationId: z.string().uuid(),
    name: z.string().max(100), phone: z.string().max(30), memo: z.string().max(2000),
  }).parse(d))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const db = await requireStaff(data.password);
    const values = normalizeHandover(data);
    const { data: reg } = await db.from("pre_registrations").select("id").eq("id", data.preRegistrationId).maybeSingle();
    if (!reg) throw new Error("사전접수 건을 찾을 수 없습니다.");
    const { error } = await db.from("pre_registration_handover_notes")
      .upsert({ pre_registration_id: data.preRegistrationId, ...values, updated_at: new Date().toISOString() });
    if (error) throw new Error("저장에 실패했습니다.");
    return { ok: true };
  });
