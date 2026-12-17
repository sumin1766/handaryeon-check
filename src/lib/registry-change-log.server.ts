// 접수 명단 수정의 변경 이력 기록 본문 (이력 전용 INSERT). 웹 서버 함수와 모바일 API 가 함께 쓴다.
import { diffMembers, personToMember } from "./change-diff";
import { parseCategoryFees, sumCategoryFees } from "./member-categories";
import type { supabaseAdmin } from "@/integrations/supabase/client.server";

export type LoggedPerson = {
  id: string | null;
  name: string;
  note: string | null;
  gender: string;
  age_group: string;
  lodging: boolean;
  pre_registration_id: string | null;
};

export async function logRegistryEdit(
  db: typeof supabaseAdmin,
  role: "admin" | "staff",
  data: { churchId: string; before: LoggedPerson[]; after: LoggedPerson[] },
): Promise<{ logged: number }> {
    const { data: regs } = await db.from("pre_registrations").select("id, season_id").eq("church_id", data.churchId).eq("status", "applied");
    if (!regs?.length) return { logged: 0 };
    const { data: settings } = await db.from("app_settings").select("pre_reg_fee, category_fees").eq("season_id", regs[0]!.season_id).maybeSingle();
    const preRegFee = (settings as any)?.pre_reg_fee ?? 0;
    const fees = parseCategoryFees((settings as any)?.category_fees);
    const conv = (p: LoggedPerson) => {
      const m = personToMember(p);
      return { key: p.id, name: p.name, phone: m.phone ?? "", category: m.category, lodging: m.lodging_type, note: m.note ?? "" };
    };
    const rows = [];
    for (const r of regs) {
      const b = data.before.filter((p) => p.pre_registration_id === r.id);
      const a = data.after.filter((p) => p.pre_registration_id === r.id);
      const details = diffMembers(b.map(conv), a.map(conv));
      if (!details.length) continue;
      const fb = sumCategoryFees(b.map((p) => conv(p).category), fees, preRegFee);
      const fa = sumCategoryFees(a.map((p) => conv(p).category), fees, preRegFee);
      rows.push({
        pre_registration_id: r.id,
        change_type: a.length > b.length ? "increase" : a.length < b.length ? "decrease" : "edit",
        before_count: b.length,
        after_count: a.length,
        fee_delta: fa - fb,
        resolved: true,
        note: "접수 명단에서 수정",
        actor: role,
        details,
      });
    }
    if (rows.length) {
      const { error } = await db.from("pre_registration_changes").insert(rows);
      if (error) throw new Error("변경 이력 기록에 실패했습니다.");
    }
    return { logged: rows.length };
}
