// QR 체크인 조회·저장 본문 — 웹 서버 함수와 모바일 앱 API가 함께 쓴다.
// 권한 확인은 호출하는 쪽에서 먼저 끝낸다.
import { CHECKIN_CAT_KEYS, checkinCatKey, type CheckinCatKey, type CheckinDetail } from "./qr-checkin.functions";

async function activeSeasonId(db: any): Promise<string | null> {
  const { data } = await db
    .from("seasons")
    .select("id")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

/** QR/수동 입력 값에서 토큰만 뽑아낸다 (URL 형태도 허용). */
function normalizeToken(raw: string): string {
  const t = raw.trim();
  const m = t.match(/apply\/([A-Za-z0-9_-]+)/);
  if (m?.[1]) return m[1];
  return t.replace(/^\/+|\/+$/g, "");
}


export async function loadCheckinByToken(db: any, rawToken: string): Promise<CheckinDetail> {
  const data = { token: rawToken };
  const seasonId = await activeSeasonId(db);
  if (!seasonId) throw new Error("활성 시즌이 없습니다.");

  const token = normalizeToken(data.token);
  const { data: reg } = await db
    .from("pre_registrations")
    .select("*")
    .eq("season_id", seasonId)
    .eq("access_token", token)
    .maybeSingle();
  if (!reg) throw new Error("해당 접수를 찾을 수 없습니다.");

  let linkedRegistrations = [{ id: reg.id, head_count: reg.head_count, expected_fee: reg.expected_fee }];
  if (reg.church_id) {
    const linked: typeof linkedRegistrations = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: page, error } = await db
        .from("pre_registrations")
        .select("id, head_count, expected_fee")
        .eq("church_id", reg.church_id)
        .eq("season_id", seasonId)
        .order("id")
        .range(offset, offset + 999);
      if (error) throw new Error("병합 접수 조회에 실패했습니다.");
      linked.push(...(page ?? []));
      if ((page?.length ?? 0) < 1000) break;
    }
    if (linked.length > 1) linkedRegistrations = linked;
  }
  const merged = linkedRegistrations.length > 1;
  const { data: originalMembers } = !merged ? await db
    .from("pre_registration_members")
    .select("category, lodging_type")
    .eq("pre_registration_id", reg.id) : { data: null };
  const members = originalMembers ?? [];
  if (merged) {
    for (let offset = 0; ; offset += 1000) {
      const { data: page, error } = await db
        .from("pre_registration_members")
        .select("category, lodging_type")
        .in("pre_registration_id", linkedRegistrations.map((r) => r.id))
        .order("id")
        .range(offset, offset + 999);
      if (error) throw new Error("병합 인원 조회에 실패했습니다.");
      members.push(...(page ?? []));
      if ((page?.length ?? 0) < 1000) break;
    }
  }

  const counts = Object.fromEntries(CHECKIN_CAT_KEYS.map((k) => [k, 0])) as Record<
    CheckinCatKey,
    number
  >;
  for (const m of members ?? []) {
    const k = checkinCatKey(m.category, m.lodging_type);
    if (k) counts[k] += 1;
  }

  let lodgings: string[] = [];
  let isCheckedIn = false;
  let actualCount: number | null = null;
  if (reg.church_id) {
    const { data: church } = await db
      .from("churches")
      .select("is_checked_in, actual_count")
      .eq("id", reg.church_id)
      .maybeSingle();
    isCheckedIn = !!church?.is_checked_in;
    actualCount = church?.actual_count ?? null;

    const { data: people } = await db
      .from("people")
      .select("lodging_id")
      .eq("church_id", reg.church_id)
      .not("lodging_id", "is", null);
    const ids = Array.from(new Set((people ?? []).map((p: any) => p.lodging_id)));
    if (ids.length) {
      const { data: ls } = await db.from("lodgings").select("name").in("id", ids);
      lodgings = (ls ?? []).map((l: any) => l.name).filter(Boolean);
    }
  }

  return {
    id: reg.id,
    churchName: reg.church_name,
    denomination: reg.denomination ?? null,
    managerName: reg.manager_name,
    managerPhone: reg.manager_phone,
    headCount: linkedRegistrations.reduce((sum, r) => sum + (r.head_count ?? 0), 0),
    status: reg.status,
    paid: !!reg.paid,
    expectedFee: linkedRegistrations.reduce((sum, r) => sum + (r.expected_fee ?? 0), 0),
    linkedRegistrationCount: linkedRegistrations.length,
    counts,
    lodgings,
    churchId: reg.church_id ?? null,
    isCheckedIn,
    actualCount,
  };
}

export async function saveCheckinByToken(
  db: any, input: { token: string; checkedIn: boolean; actualCount: number | null },
): Promise<{ ok: true }> {
  const data = input;
  const seasonId = await activeSeasonId(db);
  if (!seasonId) throw new Error("활성 시즌이 없습니다.");

  const token = normalizeToken(data.token);
  const { data: reg } = await db
    .from("pre_registrations")
    .select("id, church_id")
    .eq("season_id", seasonId)
    .eq("access_token", token)
    .maybeSingle();
  if (!reg) throw new Error("해당 접수를 찾을 수 없습니다.");
  if (!reg.church_id) {
    throw new Error("아직 확정(이관)되지 않은 접수입니다. 사전접수 관리에서 먼저 확정해 주세요.");
  }

  const { error } = await db
    .from("churches")
    .update({
      is_checked_in: data.checkedIn,
      checked_in_at: data.checkedIn ? new Date().toISOString() : null,
      actual_count: data.checkedIn ? data.actualCount : null,
    })
    .eq("id", reg.church_id)
    .eq("season_id", seasonId);
  if (error) throw new Error("체크인 저장에 실패했습니다.");

  return { ok: true };
}
