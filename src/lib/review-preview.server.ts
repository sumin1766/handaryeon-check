import { reviewPreview } from "./review-preview";
import { personToMember } from "./change-diff";
import { parseCategoryFees, sumCategoryFees } from "./member-categories";
type DB = typeof import("@/integrations/supabase/client.server").supabaseAdmin;
export async function loadReview(db: DB, id: string) {
  const { data: r, error } = await db
    .from("pre_registrations")
    .select("church_id,season_id,expected_fee,paid,status,updated_at")
    .eq("id", id)
    .single();
  if (error || !r) throw new Error("접수 조회 실패");
  if (!r.church_id) return null;
  const [ms, people, changes, settings, links, season] = await Promise.all([
    db
      .from("pre_registration_members")
      .select("id,name,person_id,category,lodging_type")
      .eq("pre_registration_id", id)
      .order("created_at")
      .order("id"),
    db
      .from("people")
      .select("id,name,gender,age_group,lodging,note")
      .eq("church_id", r.church_id)
      .eq("pre_registration_id", id)
      .order("created_at")
      .order("id"),
    db
      .from("pre_registration_changes")
      .select("before_count,fee_delta,details")
      .eq("pre_registration_id", id)
      .eq("resolved", false)
      .order("created_at"),
    db
      .from("app_settings")
      .select("pre_reg_fee,category_fees")
      .eq("season_id", r.season_id)
      .maybeSingle(),
    db.from("imweb_order_links").select("order_no").eq("pre_registration_id", id),
    db.from("seasons").select("is_active").eq("id", r.season_id).single(),
  ]);
  if (
    [ms, people, changes, settings, links, season].some((x) => x.error) ||
    !season.data?.is_active ||
    !ms.data?.length ||
    !people.data ||
    !changes.data ||
    !links.data
  )
    throw new Error("재확정 비교 자료를 확인할 수 없습니다.");
  const orders = links.data.length
    ? await db
        .from("imweb_orders")
        .select("status,total_price")
        .eq("season_id", r.season_id)
        .in(
          "order_no",
          links.data.map((x) => x.order_no),
        )
    : { data: [], error: null };
  if (orders.error || !orders.data) throw new Error("납부 내역 확인 실패");
  const amount = orders.data
    .filter((o) => o.status === "STANDBY")
    .reduce((s, o) => s + o.total_price, 0);
  const unsure =
    orders.data.length !== links.data.length ||
    orders.data.some((o) => !["STANDBY", "CANCEL", "PAY_WAIT"].includes(o.status)) ||
    (r.paid && !amount);
  const old = people.data.map((p) => ({ ...personToMember(p), name: p.name, person_id: p.id }));
  const fee = sumCategoryFees(
    ms.data.map((m) => m.category),
    parseCategoryFees(settings.data?.category_fees),
    settings.data?.pre_reg_fee ?? 20000,
  );
  const preview = reviewPreview(
    ms.data,
    old,
    changes.data,
    r.expected_fee,
    fee,
    unsure ? null : amount,
  );
  const revision = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([id, r, ms.data, preview])),
      ),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  return { ...preview, revision };
}
