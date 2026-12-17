// 모바일 앱 API의 호출자 확인.
// 이 프로젝트는 계정이 아니라 공유 비밀번호 3종(전체관리자·접수담당자·일반사용자)으로 권한을 정한다.
// 앱은 비밀번호를 Authorization 헤더(Bearer, URL 인코딩)로 보내고, 여기서 매 요청마다 서버가 다시 확인한다.
// userId 자리에는 계정 ID 대신 확인된 역할("admin" | "staff" | "user")을 돌려준다.
// 파일 이름은 src/lib/api-auth.server.ts 가 찾는 경로라서 그대로 둔다.

interface ApiAuthContext {
  userId: string | null;
  getDataAccessToken(): Promise<string | null>;
}

const noToken = async () => null;

export async function authenticateApiRequest(request: Request, allowAnonymous: boolean): Promise<ApiAuthContext | null> {
  const anonymous = allowAnonymous ? { userId: null, getDataAccessToken: noToken } : null;
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("Authorization") ?? "");
  if (!match?.[1]) return anonymous;
  let password: string;
  try {
    password = decodeURIComponent(match[1]);
  } catch {
    return anonymous;
  }
  if (!password || password.length > 200) return anonymous;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await supabaseAdmin.rpc("verify_password", { p: password });
  if (error) throw new Error("verify_password failed");
  if (role === "admin" || role === "staff" || role === "user") return { userId: role, getDataAccessToken: noToken };
  return anonymous;
}
