// 교회 회비(church_payments.amount) 재계산 — amount만 갱신하고 납부 여부·시각은 건드리지 않는다.
import { parseCategoryFees } from "./member-categories";
import { churchFeeTotal } from "./church-fee";

type Db = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

/** current: 아직 church_id가 저장되기 전인 확정 중 접수(그 명단으로 대체). */
export async function recomputeChurchFee(
  db: Db, churchId: string, seasonId: string, current?: { id: string; categories: string[] },
): Promise<number> {
  const { data: settings } = await db.from("app_settings").select("pre_reg_fee, category_fees").eq("season_id", seasonId).maybeSingle();
  const preRegFee = (settings as { pre_reg_fee?: number } | null)?.pre_reg_fee ?? 20000;
  const fees = parseCategoryFees((settings as { category_fees?: unknown } | null)?.category_fees);
  const { data: regs, error } = await db.from("pre_registrations").select("id")
    .eq("church_id", churchId).eq("season_id", seasonId).in("status", ["applied", "needs_review"]);
  if (error) throw new Error("교회 회비 계산에 실패했습니다.");
  const ids = (regs ?? []).map((r) => r.id).filter((id) => id !== current?.id);
  const groups: string[][] = current ? [current.categories] : [];
  if (ids.length) {
    const { data: ms, error: mErr } = await db.from("pre_registration_members").select("pre_registration_id, category").in("pre_registration_id", ids);
    if (mErr) throw new Error("교회 회비 계산에 실패했습니다.");
    for (const id of ids) groups.push((ms ?? []).filter((m) => m.pre_registration_id === id).map((m) => m.category));
  }
  const amount = churchFeeTotal(groups, fees, preRegFee);
  const { data: pay } = await db.from("church_payments").select("id").eq("church_id", churchId).eq("season_id", seasonId).maybeSingle();
  if (pay) await db.from("church_payments").update({ amount }).eq("id", pay.id);
  else await db.from("church_payments").insert({ church_id: churchId, season_id: seasonId, amount });
  return amount;
}
