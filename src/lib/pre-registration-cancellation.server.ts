import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { homepageCancellation, homepageCancellationOrderState } from "./imweb-orders";
import { recomputeChurchFee } from "./church-fee.server";

type DB = SupabaseClient<Database>;
type CancellationOrder = { order_no: string; status: string };
type ArchiveResult = {
  archived?: boolean;
  reason?: string;
  people?: number;
  church_id?: string | null;
  removed_church?: boolean;
};

function checked<T>(result: { data: T; error: unknown }, message: string): T {
  if (result.error) throw new Error(message);
  return result.data;
}

export type HomepageCancellationRun = {
  archived: { id: string; churchName: string; people: number }[];
  checkedIn: number;
  errors: string[];
};

/** Runs only after a successful order-copy sync. No Imweb calls or notification writes. */
export async function runHomepageCancellationArchive(db: DB, seasonId: string): Promise<HomepageCancellationRun> {
  const [regRows, orderRows, archiveRows] = await Promise.all([
    checked(await db.from("pre_registrations").select("id,church_name,status").eq("season_id", seasonId), "취소 대상 접수 조회 실패"),
    checked(await db.from("imweb_orders").select("order_no,status").eq("season_id", seasonId), "취소 대상 주문 조회 실패"),
    checked(await db.from("pre_registration_cancellations").select("pre_registration_id,restored_at,restored_order_state").eq("season_id", seasonId), "취소 보관 상태 조회 실패"),
  ]);
  const regs = regRows ?? [], orders = orderRows ?? [], archives = archiveRows ?? [];
  const links: { order_no: string; pre_registration_id: string | null }[] = [];
  const ids = regs.map((reg) => reg.id);
  for (let i = 0; i < ids.length; i += 100) {
    links.push(...(checked(await db.from("imweb_order_links").select("order_no,pre_registration_id")
      .in("pre_registration_id", ids.slice(i, i + 100)), "취소 대상 연결 조회 실패") ?? []));
  }
  const orderMap = new Map(orders.map((order) => [order.order_no, order]));
  const ordersByReg = new Map<string, CancellationOrder[]>();
  for (const link of links) {
    if (!link.pre_registration_id) continue;
    const order = orderMap.get(link.order_no);
    if (!order) continue;
    const list = ordersByReg.get(link.pre_registration_id) ?? [];
    list.push(order);
    ordersByReg.set(link.pre_registration_id, list);
  }
  const archiveMap = new Map(archives.map((archive) => [archive.pre_registration_id, archive]));
  const result: HomepageCancellationRun = { archived: [], checkedIn: 0, errors: [] };

  for (const reg of regs) {
    const linkedOrders = ordersByReg.get(reg.id) ?? [];
    const state = homepageCancellationOrderState(linkedOrders);
    const previous = archiveMap.get(reg.id);
    try {
      // A restored registration is suppressed only until any linked order state changes.
      if (previous?.restored_at && previous.restored_order_state && previous.restored_order_state !== state) {
        checked(await db.from("pre_registration_cancellations").update({ restored_order_state: null })
          .eq("pre_registration_id", reg.id).eq("season_id", seasonId), "취소 주문 상태 갱신 실패");
      }
      if (homepageCancellation(linkedOrders.map((order) => order.status)) !== "all") continue;
      if (previous && !previous.restored_at) continue;
      if (previous?.restored_at && previous.restored_order_state === state) continue;
      const rpc = await db.rpc("archive_homepage_cancellation", { p_season: seasonId, p_id: reg.id });
      if (rpc.error) throw new Error(archiveErrorReason(rpc.error));
      const raw = rpc.data as unknown as ArchiveResult;
      if (raw.reason === "checked_in") {
        result.checkedIn++;
        continue;
      }
      if (!raw.archived) continue;
      result.archived.push({ id: reg.id, churchName: reg.church_name, people: raw.people ?? 0 });
      if (raw.church_id && !raw.removed_church) await recomputeChurchFee(db, raw.church_id, seasonId);
    } catch (error) {
      result.errors.push(error instanceof Error ? `${reg.church_name}: ${error.message}` : `${reg.church_name}: 취소 보관 실패`);
    }
  }
  return result;
}

export async function restoreHomepageCancellation(db: DB, seasonId: string, registrationId: string) {
  const raw = checked(await db.rpc("restore_homepage_cancellation", { p_season: seasonId, p_id: registrationId }),
    "취소 보관 복원 실패") as unknown as { restored?: boolean; people?: number; church_id?: string | null };
  if (!raw.restored) throw new Error("취소 보관 복원에 실패했습니다.");
  if (raw.church_id) await recomputeChurchFee(db, raw.church_id, seasonId);
  return { id: registrationId, people: raw.people ?? 0 };
}

// One-line, PII-free reason from a DB error (message + SQLSTATE only, never details).
function archiveErrorReason(error: { message?: string; code?: string }): string {
  const code = error.code ? ` (${error.code})` : "";
  if (error.code === "23514") return `상태 값 제약 위반으로 보관하지 못했습니다${code}`;
  return `${error.message ?? "알 수 없는 DB 오류"}${code}`;
}
