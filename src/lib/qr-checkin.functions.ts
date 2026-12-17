// QR 체크인 — 토큰으로 활성 시즌 사전접수 1건 조회 + 현장 체크인 저장 (방식 B).
// 공유 비밀번호를 서버에서 재검증(전체관리자·접수담당자)한 뒤에만 처리한다.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CATEGORY_PEOPLE_MAP, type AnyMemberCategory } from "./member-categories";

/** 접수 명단(registry) 화면과 동일한 8칸 구분/순서 */
export const CHECKIN_CAT_KEYS = [
  "ms_l",
  "ms_n",
  "fs_l",
  "fs_n",
  "ma_l",
  "ma_n",
  "fa_l",
  "fa_n",
] as const;
export type CheckinCatKey = (typeof CHECKIN_CAT_KEYS)[number];

export const CHECKIN_CAT_LABELS: Record<CheckinCatKey, string> = {
  ms_l: "남학(숙)",
  ms_n: "남학(비)",
  fs_l: "여학(숙)",
  fs_n: "여학(비)",
  ma_l: "남어(숙)",
  ma_n: "남어(비)",
  fa_l: "여어(숙)",
  fa_n: "여어(비)",
};

/** 사전접수 분류 + 숙박유형 → 접수 명단 8칸 키 (registry 집계와 동일 규칙) */
export function checkinCatKey(category: string, lodgingType: string): CheckinCatKey | null {
  const map = CATEGORY_PEOPLE_MAP[category as AnyMemberCategory];
  if (!map) return null;
  const lodging = lodgingType === "church";
  const g = map.gender === "M" ? "m" : "f";
  const a = map.age_group === "adult" ? "a" : "s";
  return `${g}${a}_${lodging ? "l" : "n"}` as CheckinCatKey;
}

export type CheckinDetail = {
  id: string;
  churchName: string;
  denomination: string | null;
  managerName: string;
  managerPhone: string;
  headCount: number;
  status: string;
  paid: boolean;
  expectedFee: number;
  linkedRegistrationCount: number;
  counts: Record<CheckinCatKey, number>;
  lodgings: string[];
  churchId: string | null;
  isCheckedIn: boolean;
  actualCount: number | null;
};

const baseSchema = z.object({
  password: z.string().min(1),
  token: z.string().trim().min(4).max(120),
});

async function requireStaff(password: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("권한 확인에 실패했습니다.");
  if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
  return supabaseAdmin;
}

export const getCheckinByToken = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => baseSchema.parse(d))
  .handler(async ({ data }): Promise<CheckinDetail> => {
    const db = await requireStaff(data.password);
    const { loadCheckinByToken } = await import("./qr-checkin.server");
    return loadCheckinByToken(db, data.token);
  });

export const saveCheckin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    baseSchema
      .extend({
        checkedIn: z.boolean(),
        actualCount: z.number().int().min(0).max(99999).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const db = await requireStaff(data.password);
    const { saveCheckinByToken } = await import("./qr-checkin.server");
    return saveCheckinByToken(db, data);
  });
