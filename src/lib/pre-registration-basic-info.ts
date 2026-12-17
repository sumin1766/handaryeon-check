// 관리자용 접수 기본 정보(교회명·교단·담당자명·연락처) 수정 — 입력 검증과 서버 처리.
// 처리 함수는 db를 주입받아 서버(*.functions.ts)와 테스트에서 함께 쓴다.
import { z } from "zod";
import { managerChanged } from "./pre-registration-handover";

export const basicInfoSchema = z.object({
  password: z.string().min(1),
  id: z.string().uuid(),
  churchName: z.string().max(100),
  denomination: z.string().max(100),
  managerName: z.string().max(50),
  managerPhone: z.string().max(30),
});
export type BasicInfoInput = z.infer<typeof basicInfoSchema>;

export type BasicInfoValues = { church_name: string; denomination: string | null; manager_name: string; manager_phone: string };

/** 검증·정규화. 실패 시 사용자 안내 문구로 throw. 연락처는 숫자 11자리(010…)로 저장(신청 화면과 동일). */
export function normalizeBasicInfo(d: Pick<BasicInfoInput, "churchName" | "denomination" | "managerName" | "managerPhone">): BasicInfoValues {
  const church_name = d.churchName.trim();
  const manager_name = d.managerName.trim();
  if (!church_name) throw new Error("교회명을 입력해 주세요.");
  if (!manager_name) throw new Error("담당자명을 입력해 주세요.");
  const digits = d.managerPhone.replace(/\D/g, "");
  if (!/^010\d{8}$/.test(digits)) throw new Error("연락처는 010으로 시작하는 11자리 휴대폰 번호만 입력할 수 있습니다.");
  const den = d.denomination.trim();
  return { church_name, denomination: den || null, manager_name, manager_phone: digits };
}

const LABELS: Record<keyof BasicInfoValues, string> = {
  church_name: "교회명", denomination: "교단", manager_name: "담당자명", manager_phone: "담당자 연락처",
};
export function basicInfoDiff(before: BasicInfoValues, after: BasicInfoValues): string[] {
  return (Object.keys(LABELS) as (keyof BasicInfoValues)[])
    .filter((k) => (before[k] ?? "") !== (after[k] ?? ""))
    .map((k) => `${LABELS[k]}: ${before[k] || "(없음)"} → ${after[k] || "(없음)"}`);
}

export type BasicInfoResult = { changed: boolean; churchUpdated: boolean; churchNote: string | null; historyLogged: boolean };
export const BUSY_MESSAGE = "처리 중입니다. 잠시 후 다시 시도해 주세요.";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** verifiedRole: 모바일 API 처럼 호출 전에 이미 역할을 확인한 경우에만 넘긴다 (그때는 비밀번호 재확인을 건너뛴다). */
export async function runBasicInfoEdit(db: Db, input: BasicInfoInput, verifiedRole?: "admin" | "staff"): Promise<BasicInfoResult> {
  let role: unknown = verifiedRole;
  if (!verifiedRole) {
    const { data, error: roleErr } = await db.rpc("verify_password", { p: input.password });
    if (roleErr) throw new Error("권한 확인에 실패했습니다.");
    role = data;
  }
  if (role !== "admin" && role !== "staff") throw Object.assign(new Error("접근 권한이 없습니다."), { status: 401 });
  const next = normalizeBasicInfo(input);

  const owner = crypto.randomUUID();
  const { data: claimed, error: claimErr } = await db.rpc("claim_registration_operation", { p_registration: input.id, p_owner: owner });
  if (claimErr) {
    const m = String(claimErr.message ?? "");
    if (m.includes("REGISTRATION_NOT_FOUND")) throw new Error("사전접수 건을 찾을 수 없습니다.");
    if (m.includes("ACTIVE_SEASON_REQUIRED")) throw new Error("활성 시즌 접수만 수정할 수 있습니다.");
    throw new Error(BUSY_MESSAGE);
  }
  if (claimed !== true) throw new Error(BUSY_MESSAGE);
  try {
    return await applyEdit(db, input.id, next, role);
  } finally {
    const { error } = await db.rpc("release_registration_operation", { p_owner: owner });
    if (error) console.error("[basic-info] lock release failed", error.code ?? "");
  }
}

async function applyEdit(db: Db, id: string, next: BasicInfoValues, role: string): Promise<BasicInfoResult> {
  const { data: reg } = await db.from("pre_registrations")
    .select("id, season_id, church_id, church_name, denomination, manager_name, manager_phone, head_count").eq("id", id).maybeSingle();
  if (!reg) throw new Error("사전접수 건을 찾을 수 없습니다.");
  const { data: season } = await db.from("seasons").select("id, is_active").eq("id", reg.season_id).maybeSingle();
  if (!season?.is_active) throw new Error("활성 시즌 접수만 수정할 수 있습니다.");

  const before: BasicInfoValues = { church_name: reg.church_name, denomination: reg.denomination ?? null, manager_name: reg.manager_name, manager_phone: reg.manager_phone };
  const details = basicInfoDiff(before, next);
  if (!details.length) return { changed: false, churchUpdated: false, churchNote: null, historyLogged: false };

  // 교회 동기화 대상: 사전접수 파생 교회(source='pre')이고, 이 접수가 대표이거나 유일한 연결 접수일 때만 (확정 동기화 규칙과 동일).
  let church: { id: string; name: string; denomination: string | null; contact_name: string | null; phone: string | null } | null = null;
  let churchNote: string | null = null;
  if (reg.church_id) {
    const { data: c } = await db.from("churches")
      .select("id, season_id, source, primary_pre_registration_id, name, denomination, contact_name, phone").eq("id", reg.church_id).maybeSingle();
    const { data: linked } = await db.from("pre_registrations").select("id").eq("church_id", reg.church_id);
    const sole = (linked ?? []).every((r: { id: string }) => r.id === reg.id);
    if (c && c.season_id === reg.season_id && c.source === "pre" && (c.primary_pre_registration_id === reg.id || sole)) church = c;
    else churchNote = "교회 정보는 변경되지 않음";
  }

  // 담당자 변경 시: 보관 기록이 없을 때만 바꾸기 직전 값을 저장(맨 처음 값 유지). 실패하면 변경하지 않는다.
  if (managerChanged(before, next)) {
    const { error: hoErr } = await db.from("pre_registration_handover_notes").upsert(
      { pre_registration_id: reg.id, original_manager_name: reg.manager_name, original_manager_phone: String(reg.manager_phone ?? "").replace(/\D/g, "") || null },
      { onConflict: "pre_registration_id", ignoreDuplicates: true },
    );
    if (hoErr) throw new Error("명단 제출 시 담당자 기록 저장에 실패해 담당자를 변경하지 않았습니다.");
  }

  const { error: regErr } = await db.from("pre_registrations").update(next).eq("id", reg.id);
  if (regErr) throw new Error("접수 정보 저장에 실패했습니다.");
  let churchUpdated = false;
  if (church) {
    const { error: cErr } = await db.from("churches")
      .update({ name: next.church_name, denomination: next.denomination, contact_name: next.manager_name, phone: next.manager_phone })
      .eq("id", church.id);
    if (cErr) {
      // 교회 갱신 실패 → 접수 행을 원래 값으로 되돌려 둘 다 반영되지 않게 한다.
      const { error: rbErr } = await db.from("pre_registrations").update(before).eq("id", reg.id);
      if (rbErr) console.error("[basic-info] rollback failed", rbErr.code ?? "");
      throw new Error("교회 정보 저장에 실패해 수정 내용을 되돌렸습니다.");
    }
    churchUpdated = true;
  }

  // 이력: resolved=true, fee_delta=0, 인원 동일 → 추가 납부 판정·재검토 표시에 영향 없음.
  const { error: hErr } = await db.from("pre_registration_changes").insert({
    pre_registration_id: reg.id, change_type: "edit", before_count: reg.head_count ?? 0, after_count: reg.head_count ?? 0, fee_delta: 0,
    resolved: true, note: "관리자 수정", actor: role, details,
  });
  if (hErr) console.error("[basic-info] history insert failed", hErr.code ?? "");
  return { changed: true, churchUpdated, churchNote, historyLogged: !hErr };
}
