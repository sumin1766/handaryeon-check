import { hintStaffViews } from "@/lib/mobile-api.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPatch, apiPost, apiPut, apiError } from "@/lib/api-route";
import { isMissingRoster, orderLodging, inOrderGroup, orderGroupTotals, paymentLabel, visibleNotices } from "@/lib/imweb-orders";
import {
  adminDb,
  friendly,
  requireAdmin,
  requireSeason,
  requireStaff,
} from "@/lib/mobile-api.server";

const NoticeInput = z.object({
  seasonId: z.uuid(),
  kind: z.enum(["roster", "fee", "paid"]),
  includeSent: z.boolean(),
  orderNos: z.array(z.string().min(1).max(80)).min(1).max(5000).optional(),
});
function selectedPaidOrders(orderNos: string[] | undefined) {
  if (!orderNos?.length) throw apiError(400, "입금확인 안내를 보낼 주문을 선택해 주세요.");
  return orderNos;
}
async function noticeDb(userId: string | null, seasonId: string) {
  requireAdmin(userId);
  const db = await adminDb();
  if ((await requireSeason(db)).id !== seasonId)
    throw apiError(409, "시즌이 바뀌었습니다. 새로고침해 주세요.");
  return db;
}

const Total = z.object({ count: z.number(), people: z.number(), amount: z.number() });
const total = (t: { count: number; people: number; amount: number }) => ({
  count: t.count,
  people: t.people,
  amount: t.amount,
});

export const Route = createFileRoute("/api/public/mobile-homepage-orders")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listHomepageOrders",
        output: z.object({
          seasonId: z.string(),
          syncedAt: z.string().nullable(),
          supportsPaidNotice: z.boolean().optional(),
          totals: z.object({ lodging: Total, nonlodging: Total, cancelled: Total, unpaid: Total }),
          orders: z.array(
            z.object({
              orderNo: z.string(),
              orderTime: z.string(),
              denomination: z.string().optional(),
              region: z.string().optional(),
              payType: z.string().optional(),
              paymentTime: z.string().nullable().optional(),
              rosterSentAt: z.string().nullable().optional(),
              feeSentAt: z.string().nullable().optional(),
              missing: z.boolean().optional(),
              lodging: z.string().optional(),
              churchName: z.string(),
              managerName: z.string(),
              managerPhone: z.string(),
              quantity: z.number(),
              totalPrice: z.number(),
              payment: z.string(),
              group: z.enum(["lodging", "nonlodging", "cancelled", "other"]),
              unpaid: z.boolean(),
              rosterNotice: z.string().nullable(),
              feeNotice: z.string().nullable(),
              paidNotice: z.string().nullable().optional(),
              // 명단 연결 상태: 연결됨 / 명단 미제출 / 확인 필요.
              match: z.enum(["linked", "missing", "review"]),
            }),
          ),
        }),
        handler: async ({ userId }) => {
          const role = requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { imwebDashboard } = await import("@/lib/imweb-orders.server");
          const board = await imwebDashboard(db, season.id);
          return {
            seasonId: season.id,
            syncedAt: board.syncedAt,
            supportsPaidNotice: role === "admin",
            totals: {
              lodging: total(orderGroupTotals(board.rows, "lodging")),
              nonlodging: total(orderGroupTotals(board.rows, "nonlodging")),
              cancelled: total(orderGroupTotals(board.rows, "cancelled")),
              unpaid: total(orderGroupTotals(board.rows, "unpaid")),
            },
            orders: board.rows.map((o) => ({
              orderNo: o.order_no,
              orderTime: o.order_time,
              denomination: o.denomination ?? "",
              region: o.region ?? "",
              payType: o.pay_type ?? "",
              paymentTime: o.payment_time ?? null,
              rosterSentAt: o.notice?.status==="sent" ? o.notice.attempted_at : null,
              feeSentAt: o.fee_notice?.status==="sent" ? o.fee_notice.attempted_at : null,
              missing: isMissingRoster(o),
              lodging: orderLodging(o),
              churchName: o.church_name,
              managerName: o.manager_name,
              managerPhone: o.manager_phone,
              quantity: Number.isFinite(o.quantity) ? o.quantity : 0,
              totalPrice: Number.isFinite(o.total_price) ? o.total_price : 0,
              payment: paymentLabel(o),
              group: inOrderGroup(o, "cancelled")
                ? ("cancelled" as const)
                : inOrderGroup(o, "lodging")
                  ? ("lodging" as const)
                  : inOrderGroup(o, "nonlodging")
                    ? ("nonlodging" as const)
                    : ("other" as const),
              unpaid: inOrderGroup(o, "unpaid"),
              match: o.match_status,
              rosterNotice: visibleNotices(o).roster?.status ?? null,
              feeNotice: visibleNotices(o).fee?.status ?? null,
              paidNotice: role === "admin" ? o.fee_paid_notice?.status ?? null : null,
            })),
          };
        },
      }),
      apiPatch({
        name: "syncHomepageOrders",
        input: z.object({ seasonId: z.uuid(), onlyIfStale: z.boolean() }),
        output: z.object({ busy: z.boolean(), message: z.string() }),
        handler: async ({ userId, input }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          if (season.id !== input.seasonId)
            throw apiError(409, "시즌이 바뀌었습니다. 다시 확인해 주세요.");
          // 자동 호출(onlyIfStale)은 더 이상 동기화하지 않는다. 설치된 예전 앱의 주기 호출도 여기서 멈춘다.
          if (input.onlyIfStale) return { busy: false, message: "최근 동기화 사본을 사용합니다." };
          const { syncImweb } = await import("@/lib/imweb-orders.server");
          const result = await friendly(() => syncImweb(db, season.id, false));
          if (!result.busy && !result.cached) await hintStaffViews(db);
          return result;
        },
      }),
      apiPost({
        name: "previewHomepageNotice",
        input: NoticeInput,
        output: z.object({
          version: z.string(),
          templateReady: z.boolean(),
          resendCount: z.number(),
          recipients: z.array(
            z.object({
              church: z.string(),
              manager: z.string(),
              phone: z.string(),
              amount: z.number().nullable(),
              review: z.boolean(),
              quantity: z.number().optional(),
            }),
          ),
          excluded: z.array(z.object({ church: z.string(), reason: z.string() })),
        }),
        handler: async ({ userId, input }) => {
          const db = await noticeDb(userId, input.seasonId);
          const { rosterPreview, feePreview, feePaidPreview } = await import("@/lib/imweb-orders.server");
          if (input.kind === "paid") {
            const orderNos = selectedPaidOrders(input.orderNos);
            const p = await friendly(() => feePaidPreview(db, input.seasonId, input.includeSent, orderNos));
            return {
              version: p.version,
              templateReady: p.templateReady,
              resendCount: p.resendCount,
              recipients: p.recipients.map(r => ({
                church: r.church_name, manager: r.manager_name, phone: r.phone,
                amount: r.total_price, quantity: r.quantity, review: false,
              })),
              excluded: p.excludedRows.map(r => ({ church: r.church_name, reason: r.reason })),
            };
          }
          const preview = input.kind === "fee" ? feePreview : rosterPreview;
          const p = await friendly(
            async () => await preview(db, input.seasonId, input.includeSent, input.orderNos),
          );
          const review = new Set(
            "reviewCount" in p
              ? p.targets.valid.flatMap((g) =>
                  g.orders.some((o) => o.match_status === "review") ? [g.orders[0]?.order_no] : [],
                )
              : [],
          );
          return {
            version: p.version,
            templateReady: p.templateReady,
            resendCount: p.resendCount,
            recipients: p.recipients.map((r) => ({
              church: r.church_name,
              manager: r.manager_name,
              phone: r.phone,
              amount:
                "total_price" in r && typeof r.total_price === "number" ? r.total_price : null,
              review: review.has(r.order_no),
            })),
            excluded: p.excludedRows.map((r) => ({ church: r.church_name, reason: r.reason })),
          };
        },
      }),
      apiPut({
        name: "sendHomepageNotice",
        input: NoticeInput.extend({ version: z.string().regex(/^[a-f0-9]{64}$/) }),
        output: z.object({ sent: z.number(), failed: z.number() }),
        handler: async ({ userId, input }) => {
          const db = await noticeDb(userId, input.seasonId);
          const { sendRosterNotices, sendFeeNotices, sendFeePaidNotices } = await import("@/lib/imweb-orders.server");
          const { seasonId, includeSent, version, orderNos } = input;
          const result = await friendly(() => {
            if (input.kind === "paid") return sendFeePaidNotices(db, seasonId, includeSent, version, selectedPaidOrders(orderNos));
            const send = input.kind === "fee" ? sendFeeNotices : sendRosterNotices;
            return send(db, seasonId, includeSent, version, orderNos);
          });
          await hintStaffViews(db);
          return result;
        },
      }),
    ),
  },
});
