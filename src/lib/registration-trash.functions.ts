// 삭제 명단 휴지통 — 전체관리자 전용, 활성 시즌만 (방식 B: 서버에서 공유 비밀번호 재검증).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { buildRestorePayload, type TrashKind, type TrashSnapshot } from "./registration-trash";

async function requireAdminActive(password: string, seasonId: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: role } = await db.rpc("verify_password", { p: password });
  if (role !== "admin") throw new Error("전체관리자만 사용할 수 있습니다.");
  const { data: season } = await db.from("seasons").select("id, name, is_active").eq("id", seasonId).maybeSingle();
  if (!season) throw new Error("시즌을 찾을 수 없습니다.");
  if (!season.is_active) throw new Error("현재(활성) 시즌만 대상입니다.");
  return { db, season };
}

const base = z.object({ password: z.string().min(1), seasonId: z.string().uuid() });

export const countTrashTargets = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => base.parse(d))
  .handler(async ({ data }): Promise<{ pending: number; pendingPeople: number; confirmed: number; confirmedPeople: number }> => {
    const { db, season } = await requireAdminActive(data.password, data.seasonId);
    const { data: pend } = await db.from("pre_registrations").select("head_count").eq("season_id", season.id).is("church_id", null);
    const { data: ch } = await db.from("churches").select("id").eq("season_id", season.id);
    const ids = (ch ?? []).map((c) => c.id);
    let confirmedPeople = 0;
    if (ids.length) {
      const { count } = await db.from("people").select("id", { count: "exact", head: true }).in("church_id", ids);
      confirmedPeople = count ?? 0;
    }
    return {
      pending: pend?.length ?? 0,
      pendingPeople: (pend ?? []).reduce((s, r) => s + (r.head_count ?? 0), 0),
      confirmed: ids.length,
      confirmedPeople,
    };
  });

export const moveToTrash = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    base.extend({ kind: z.enum(["pending", "confirmed"]), confirmName: z.string(), confirmPassword: z.string() }).parse(d),
  )
  .handler(async ({ data }): Promise<{ moved: number }> => {
    const { db, season } = await requireAdminActive(data.password, data.seasonId);
    if (data.confirmName !== season.name) throw new Error("시즌 이름이 일치하지 않습니다.");
    const { data: r2 } = await db.rpc("verify_password", { p: data.confirmPassword });
    if (r2 !== "admin") throw new Error("관리자 비밀번호가 올바르지 않습니다.");
    const { data: moved, error } = await db.rpc("trash_season_registrations", { p_season: season.id, p_kind: data.kind });
    if (error) throw new Error("휴지통 이동에 실패했습니다.");
    return { moved: (moved as number) ?? 0 };
  });

export type TrashItem = {
  id: string;
  original_status: TrashKind;
  church_name: string;
  manager_name: string | null;
  head_count: number;
  deleted_at: string;
  single?: boolean;
  members: { name: string; category: string; lodging_type: string }[];
};

export const listTrash = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => base.parse(d))
  .handler(async ({ data }): Promise<TrashItem[]> => {
    const { db, season } = await requireAdminActive(data.password, data.seasonId);
    const { data: rows, error } = await db
      .from("registration_trash")
      .select("*")
      .eq("season_id", season.id)
      .order("deleted_at", { ascending: false });
    if (error) throw new Error("휴지통을 불러오지 못했습니다.");
    return (rows ?? []).map((r) => {
      const snap = r.snapshot as { kind?: string; members?: { name?: string; category?: string; lodging_type?: string }[] };
      if (snap.kind === "single") {
        return {
          id: r.id, original_status: r.original_status as TrashKind, church_name: r.church_name,
          manager_name: r.manager_name, head_count: r.head_count, deleted_at: r.deleted_at, single: true,
          members: (snap.members ?? []).map((m) => ({ name: m.name ?? "", category: m.category ?? "", lodging_type: m.lodging_type ?? "none" })),
        };
      }
      const p = buildRestorePayload(r.snapshot as TrashSnapshot, season.id);
      return {
        id: r.id,
        original_status: r.original_status as TrashKind,
        church_name: r.church_name,
        manager_name: r.manager_name,
        head_count: r.head_count,
        deleted_at: r.deleted_at,
        members: p.members.map(({ name, category, lodging_type }) => ({ name, category, lodging_type })),
      };
    });
  });

export const restoreFromTrash = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => base.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<{ preRegistrationId: string; single?: boolean }> => {
    const { db, season } = await requireAdminActive(data.password, data.seasonId);
    const { data: item } = await db
      .from("registration_trash")
      .select("*")
      .eq("id", data.id)
      .eq("season_id", season.id)
      .maybeSingle();
    if (!item) throw new Error("휴지통 항목을 찾을 수 없습니다.");
    if ((item.snapshot as { kind?: string } | null)?.kind === "single") {
      // 접수 1건 삭제분 — 같은 교회·같은 id·토큰으로 되돌린다(한 트랜잭션).
      const { data: res, error: rErr } = await db.rpc("restore_single_registration", { p_season: season.id, p_trash: item.id });
      if (rErr) {
        const m = rErr.message ?? "";
        if (m.includes("church missing")) throw new Error("원래 교회가 삭제되어 복구할 수 없습니다.");
        if (m.includes("already restored")) throw new Error("이미 복구된 접수입니다.");
        throw new Error("복구에 실패했습니다. 아무것도 바뀌지 않았습니다.");
      }
      const r = res as { id: string; church_id: string };
      const { recomputeChurchFee } = await import("./church-fee.server");
      await recomputeChurchFee(db, r.church_id, season.id);
      return { preRegistrationId: r.id, single: true };
    }

    const payload = buildRestorePayload(item.snapshot as TrashSnapshot, season.id);
    // access_token은 DB 기본값으로 새로 발급된다.
    const { data: reg, error } = await db.from("pre_registrations").insert(payload.registration).select("id").single();
    if (error || !reg) throw new Error("복구(새 접수 생성)에 실패했습니다.");
    if (payload.members.length) {
      const { error: mErr } = await db
        .from("pre_registration_members")
        .insert(payload.members.map((m) => ({ ...m, pre_registration_id: reg.id })));
      if (mErr) {
        await db.from("pre_registrations").delete().eq("id", reg.id);
        throw new Error("참석자 명단 복구에 실패했습니다.");
      }
    }
    await db.from("registration_trash").delete().eq("id", item.id).eq("season_id", season.id);
    return { preRegistrationId: reg.id };
  });

/** 사전접수 관리의 개별 삭제 — 설정 초기화와 같은 휴지통 이동 함수를 해당 건만 대상으로 호출한다. */
export const trashPreRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ password: z.string().min(1), id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<{ kind: TrashKind; moved: number; single?: boolean; people?: number }> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: role } = await db.rpc("verify_password", { p: data.password });
    if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
    const { data: reg } = await db.from("pre_registrations").select("id, season_id, church_id").eq("id", data.id).maybeSingle();
    if (!reg) throw new Error("사전접수 건을 찾을 수 없습니다.");
    const { data: season } = await db.from("seasons").select("is_active").eq("id", reg.season_id).maybeSingle();
    if (!season?.is_active) throw new Error("활성 시즌 데이터만 삭제할 수 있습니다.");
    const kind: TrashKind = reg.church_id ? "confirmed" : "pending";
    if (reg.church_id) {
      // 교회에 다른 접수나 직접 추가 인원이 남으면 이 접수만 휴지통으로(한 트랜잭션).
      const { data: res, error: sErr } = await db.rpc("trash_single_registration", { p_season: reg.season_id, p_id: reg.id });
      if (sErr) throw new Error("휴지통 이동에 실패했습니다. 아무것도 삭제되지 않았습니다.");
      const r = res as { mode?: string; people?: number } | null;
      if (r?.mode === "single") {
        const { recomputeChurchFee } = await import("./church-fee.server");
        await recomputeChurchFee(db, reg.church_id, reg.season_id);
        return { kind, moved: 1, single: true, people: r.people ?? 0 };
      }
    }
    const { data: moved, error } = await db.rpc("trash_season_registrations", {
      p_season: reg.season_id,
      p_kind: kind,
      p_ids: [reg.church_id ?? reg.id],
    });
    if (error) throw new Error("휴지통 이동에 실패했습니다.");
    return { kind, moved: (moved as number) ?? 0 };
  });

/** 삭제 재확인 문구용 — 접수 1건만 빠지는지(남는 접수·직접 추가 인원 여부)와 인원 수. 조회 전용. */
export const previewPreRegistrationDelete = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ password: z.string().min(1), id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<{ single: boolean; people: number }> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: role } = await db.rpc("verify_password", { p: data.password });
    if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
    const { data: reg } = await db.from("pre_registrations").select("id, church_id").eq("id", data.id).maybeSingle();
    if (!reg?.church_id) return { single: false, people: 0 };
    const [{ count: others }, { count: manual }, { count: mine }] = await Promise.all([
      db.from("pre_registrations").select("id", { count: "exact", head: true }).eq("church_id", reg.church_id).neq("id", reg.id),
      db.from("people").select("id", { count: "exact", head: true }).eq("church_id", reg.church_id).is("pre_registration_id", null),
      db.from("people").select("id", { count: "exact", head: true }).eq("pre_registration_id", reg.id),
    ]);
    return { single: (others ?? 0) > 0 || (manual ?? 0) > 0, people: mine ?? 0 };
  });
