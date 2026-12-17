import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { adminDb, requireStaff, roleOf } from "@/lib/mobile-api.server";

const Token = z.string().trim().min(4).max(300);
const Counts = z.object({
  ms_l: z.number(), ms_n: z.number(), fs_l: z.number(), fs_n: z.number(),
  ma_l: z.number(), ma_n: z.number(), fa_l: z.number(), fa_n: z.number(),
});
const CheckinDetail = z.object({
  churchName: z.string(),
  denomination: z.string().nullable(),
  managerName: z.string(),
  managerPhone: z.string(),
  headCount: z.number(),
  status: z.string(),
  paid: z.boolean(),
  expectedFee: z.number(),
  linkedRegistrationCount: z.number(),
  counts: Counts,
  lodgings: z.array(z.string()),
  confirmed: z.boolean(),
  isCheckedIn: z.boolean(),
  actualCount: z.number().nullable(),
});

// 공용 본문이 던지는 안내 문구(접수 없음, 미확정 등)는 그대로 앱에 보여 준다.
async function withMessage<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && /[가-힣]/.test(error.message)) throw apiError(400, error.message);
    throw error;
  }
}

export const Route = createFileRoute("/api/public/mobile-checkin")({
  server: {
    handlers: apiHandlers(
      // 조회지만 QR 토큰을 주소에 남기지 않도록 POST 로 받는다.
      apiPost({
        name: "lookupCheckin",
        input: z.object({ token: Token }),
        output: CheckinDetail,
        handler: async ({ input, userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const { loadCheckinByToken } = await import("@/lib/qr-checkin.server");
          const d = await withMessage(() => loadCheckinByToken(db, input.token));
          return { ...d, confirmed: !!d.churchId };
        },
      }),
      apiPut({
        name: "saveCheckin",
        input: z.object({ token: Token, checkedIn: z.boolean(), actualCount: z.number().int().min(0).max(99999).nullable() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, userId }) => {
          // 앱에서는 일반사용자도 QR 체크인을 할 수 있다 (운영자 결정).
          // 체크인 해제는 웹과 같이 접수담당자 이상만.
          if (input.checkedIn) roleOf(userId);
          else requireStaff(userId);
          const db = await adminDb();
          const { saveCheckinByToken } = await import("@/lib/qr-checkin.server");
          return withMessage(() => saveCheckinByToken(db, input));
        },
      }),
    ),
  },
});
