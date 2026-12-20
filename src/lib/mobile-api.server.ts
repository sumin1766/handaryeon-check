// 모바일 앱 API 공용 도우미. 권한은 supabase-auth-api.server.ts 에서 확인된 역할을 그대로 쓴다.
// 웹의 보안 통로(db-gateway)와 같은 방식으로, 역할 확인 뒤 서버 키로 활성 시즌 데이터만 다룬다.
import { apiError } from "./api-route";

export type MobileRole = "admin" | "staff" | "user";

export function roleOf(userId: string | null): MobileRole {
  if (userId === "admin" || userId === "staff" || userId === "user") return userId;
  throw apiError(401, "Sign-in required");
}

export function requireStaff(userId: string | null): MobileRole {
  const role = roleOf(userId);
  if (role === "user") throw apiError(403, "변경 권한이 없습니다.");
  return role;
}

export function requireAdmin(userId: string | null): MobileRole {
  const role = roleOf(userId);
  if (role !== "admin") throw apiError(403, "전체관리자만 사용할 수 있습니다.");
  return role;
}

export async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type Db = Awaited<ReturnType<typeof adminDb>>;

export async function activeSeason(db: Db) {
  const { data, error } = await db
    .from("seasons")
    .select("id, name, start_date, end_date")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function requireSeason(db: Db) {
  const season = await activeSeason(db);
  if (!season) throw apiError(409, "활성 시즌이 없습니다.");
  return season;
}

/** 1,000행 제한을 넘는 목록을 끝까지 읽는다. page(from, to)는 고유 키로 정렬된 쿼리를 돌려준다. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await page(offset, offset + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/** 교회 ID 묶음별로 people 을 읽는다 (in 필터 길이 제한 회피). */
export async function readPeopleOfChurches<T>(db: Db, churchIds: string[], columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < churchIds.length; i += 100) {
    const chunk = churchIds.slice(i, i + 100);
    const rows = await readAll<T>((from, to) =>
      db.from("people").select(columns).in("church_id", chunk).order("id").range(from, to) as never,
    );
    out.push(...rows);
  }
  return out;
}

/**
 * 웹과 함께 쓰는 처리 본문은 안내 문구가 담긴 일반 Error 를 던진다.
 * 그 문구를 앱 화면에 그대로 보여 줄 수 있게 409 응답으로 바꾼다 (DB 오류는 그대로 둔다).
 */
export async function friendly<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Error && e.constructor === Error && e.message) {
      const status = (e as { status?: number }).status === 401 ? 403 : 409;
      throw apiError(status, e.message);
    }
    throw e;
  }
}

// Mobile API operations have no browser socket. Only send an empty hint after
// a successful write. A notification failure must not turn a success into a retry.
export async function hintStaffViews(db: Db) {
  try {
    await db.channel("camp-refresh-v1").httpSend("changed", {}, { timeout: 700 });
  } catch { /* The active views still revalidate on focus and on a timer. */ }
}
