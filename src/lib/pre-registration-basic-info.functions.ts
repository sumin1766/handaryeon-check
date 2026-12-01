import { createServerFn } from "@tanstack/react-start";
import { basicInfoSchema, runBasicInfoEdit, type BasicInfoResult } from "./pre-registration-basic-info";

/** 관리자(admin·staff)용 접수 기본 정보 수정. db-gateway 미사용, 상태·토큰·명단·회비·알림톡 불변. */
export const updatePreRegistrationBasicInfo = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => basicInfoSchema.parse(d))
  .handler(async ({ data }): Promise<BasicInfoResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      return await runBasicInfoEdit(supabaseAdmin, data);
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        const { setResponseStatus } = await import("@tanstack/react-start/server");
        setResponseStatus(401);
      }
      throw e;
    }
  });
