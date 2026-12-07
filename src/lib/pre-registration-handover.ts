// "명단 제출 시 담당자" 보관 + 접수별 메모 — 입력 검증(순수 함수).
export const HANDOVER_MEMO_MAX = 500;

export type HandoverNote = { preRegistrationId: string; name: string | null; phone: string | null; memo: string | null; updatedAt: string };

/** 검증·정규화. 연락처는 숫자만, 010 시작 11자리 또는 빈 값. 메모 500자 이하. */
export function normalizeHandover(d: { name: string; phone: string; memo: string }): { original_manager_name: string | null; original_manager_phone: string | null; memo: string | null } {
  const name = d.name.trim();
  const phone = d.phone.replace(/\D/g, "");
  const memo = d.memo.trim();
  if (phone && !/^010\d{8}$/.test(phone)) throw new Error("연락처는 010으로 시작하는 11자리만 저장할 수 있습니다.");
  if (memo.length > HANDOVER_MEMO_MAX) throw new Error(`메모는 ${HANDOVER_MEMO_MAX}자 이하로 입력해 주세요.`);
  if (name.length > 50) throw new Error("이름은 50자 이하로 입력해 주세요.");
  return { original_manager_name: name || null, original_manager_phone: phone || null, memo: memo || null };
}

/** 담당자 이름 또는 연락처가 바뀌는지. */
export function managerChanged(before: { manager_name: string; manager_phone: string }, after: { manager_name: string; manager_phone: string }): boolean {
  return before.manager_name !== after.manager_name || before.manager_phone !== after.manager_phone;
}

export function formatHandoverPhone(p: string | null): string {
  if (!p) return "";
  return p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p;
}
