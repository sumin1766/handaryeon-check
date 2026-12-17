import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { inOrderGroup, orderGroupTotals, paymentLabel } from "@/lib/imweb-orders";
import { adminDb, requireSeason, requireStaff } from "@/lib/mobile-api.server";

const Total = z.object({ count: z.number(), people: z.number(), amount: z.number() });
const total = (t: { count: number; people: number; amount: number }) => ({ count: t.count, people: t.people, amount: t.amount });

export const Route = createFileRoute("/api/public/mobile-homepage-orders")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listHomepageOrders",
        output: z.object({
          syncedAt: z.string().nullable(),
          totals: z.object({ lodging: Total, nonlodging: Total, cancelled: Total, unpaid: Total }),
          orders: z.array(z.object({
            orderNo: z.string(),
            orderTime: z.string(),
            churchName: z.string(),
            managerName: z.string(),
            managerPhone: z.string(),
            quantity: z.number(),
            totalPrice: z.number(),
            payment: z.string(),
            group: z.enum(["lodging", "nonlodging", "cancelled", "other"]),
            unpaid: z.boolean(),
            // 명단 연결 상태: 연결됨 / 명단 미제출 / 확인 필요.
            match: z.enum(["linked", "missing", "review"]),
          })),
        }),
        handler: async ({ userId }) => {
          // 조회 전용. 동기화·연결·안내 발송은 웹의 홈페이지 신청 관리에서만 한다.
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { imwebDashboard } = await import("@/lib/imweb-orders.server");
          const board = await imwebDashboard(db, season.id);
          return {
            syncedAt: board.syncedAt,
            totals: {
              lodging: total(orderGroupTotals(board.rows, "lodging")),
              nonlodging: total(orderGroupTotals(board.rows, "nonlodging")),
              cancelled: total(orderGroupTotals(board.rows, "cancelled")),
              unpaid: total(orderGroupTotals(board.rows, "unpaid")),
            },
            orders: board.rows.map((o) => ({
              orderNo: o.order_no,
              orderTime: o.order_time,
              churchName: o.church_name,
              managerName: o.manager_name,
              managerPhone: o.manager_phone,
              quantity: Number.isFinite(o.quantity) ? o.quantity : 0,
              totalPrice: Number.isFinite(o.total_price) ? o.total_price : 0,
              payment: paymentLabel(o),
              group: inOrderGroup(o, "cancelled") ? "cancelled" as const
                : inOrderGroup(o, "lodging") ? "lodging" as const
                : inOrderGroup(o, "nonlodging") ? "nonlodging" as const : "other" as const,
              unpaid: inOrderGroup(o, "unpaid"),
              match: o.match_status,
            })),
          };
        },
      }),
    ),
  },
});
