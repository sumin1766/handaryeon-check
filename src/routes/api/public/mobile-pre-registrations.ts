import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { adminDb, roleOf } from "@/lib/mobile-api.server";

const Member = z.object({ id: z.string(), name: z.string(), category: z.string(), lodgingType: z.string() });
const PreRegistration = z.object({
  id: z.string(),
  churchName: z.string(),
  denomination: z.string().nullable(),
  managerName: z.string(),
  managerPhone: z.string(),
  region: z.string(),
  headCount: z.number(),
  expectedFee: z.number(),
  status: z.string(),
  paid: z.boolean(),
  createdAt: z.string(),
  appliedAt: z.string().nullable(),
  needsAdditionalPayment: z.boolean(),
  cancelled: z.boolean(),
  // 이미 운영 교회에 연결된 접수인지 (연결된 접수의 확정은 재확정).
  linked: z.boolean(),
  members: z.array(Member),
});

export const Route = createFileRoute("/api/public/mobile-pre-registrations")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listPreRegistrations",
        output: z.object({ rows: z.array(PreRegistration) }),
        handler: async ({ userId }) => {
          // 앱에서는 일반사용자도 사전접수를 조회만 할 수 있다 (운영자 결정). 참석자 연락처는 내려보내지 않는다.
          roleOf(userId);
          const db = await adminDb();
          const { loadPreRegistrations } = await import("@/lib/pre-registration-admin-list.server");
          const { rows } = await loadPreRegistrations(db);
          return {
            rows: rows.map((r) => ({
              id: r.id,
              churchName: r.church_name,
              denomination: r.denomination,
              managerName: r.manager_name,
              managerPhone: r.manager_phone,
              region: r.region,
              headCount: r.head_count,
              expectedFee: r.expected_fee,
              status: r.status,
              paid: r.paid,
              createdAt: r.created_at,
              appliedAt: r.applied_at,
              needsAdditionalPayment: r.needs_additional_payment,
              cancelled: !!r.cancelled_at || r.status === "homepage_cancelled",
              linked: !!r.church_id,
              members: r.members.map((m) => ({ id: m.id, name: m.name, category: m.category, lodgingType: m.lodging_type })),
            })),
          };
        },
      }),
    ),
  },
});
