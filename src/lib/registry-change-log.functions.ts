// 접수 명단(운영 명단)에서 교회 명단을 저장한 뒤, 건별 변경 이력을 남긴다 (방식 B).
// 이력 전용 INSERT만 수행하며 운영 데이터는 바꾸지 않는다. 수정 주체는 서버에서 비밀번호로 판별한다.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logRegistryEdit } from "./registry-change-log.server";

const person = z.object({
  id: z.string().nullable(),
  name: z.string(),
  note: z.string().nullable(),
  gender: z.string(),
  age_group: z.string(),
  lodging: z.boolean(),
  pre_registration_id: z.string().uuid().nullable(),
});

export const recordRegistryEdit = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      password: z.string().min(1),
      churchId: z.string().uuid(),
      before: z.array(person).max(2000),
      after: z.array(person).max(2000),
    }).parse(d),
  )
  .handler(async ({ data }): Promise<{ logged: number }> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: role } = await db.rpc("verify_password", { p: data.password });
    if (role !== "admin" && role !== "staff") throw new Error("접근 권한이 없습니다.");
    return logRegistryEdit(db, role, data);
  });
