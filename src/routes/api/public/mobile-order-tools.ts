import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";
import { apiError, apiHandlers, apiPost, apiPut, apiPatch } from "@/lib/api-route";
import {
  adminDb,
  requireSeason,
  requireStaff,
  requireAdmin,
  friendly,
  hintStaffViews,
} from "@/lib/mobile-api.server";
import { visibleNotices } from "@/lib/imweb-orders";

const key = { seasonId: z.uuid(), orderNo: z.string().trim().min(1).max(80) };
async function active(id: string) {
  const db = await adminDb();
  if ((await requireSeason(db)).id !== id)
    throw apiError(409, "시즌이 변경되었습니다. 목록을 다시 확인해 주세요.");
  return db;
}
export const Route = createFileRoute("/api/public/mobile-order-tools")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "getOrderTools",
        input: z.object(key),
        output: z.object({
          church: z.string(),
          original: z.string(),
          linked: z.string().nullable(),
          contact: z.object({ phone: z.string(), name: z.string() }).nullable(),
          failures: z.array(z.object({ kind: z.string(), reason: z.string(), time: z.string() })),
          registrations: z.array(
            z.object({
              id: z.string(),
              church: z.string(),
              manager: z.string(),
              phone: z.string(),
              count: z.number(),
              reason: z.string(),
            }),
          ),
        }),
        handler: async ({ userId, input }) => {
          const role = requireStaff(userId),
            db = await active(input.seasonId);
          const { imwebDashboard } = await import("@/lib/imweb-orders.server");
          const board = await imwebDashboard(db, input.seasonId),
            o = board.rows.find((r) => r.order_no === input.orderNo);
          if (!o) throw apiError(404, "신청을 찾을 수 없습니다.");
          let contact = null;
          if (role === "admin") {
            const { data, error } = await db
              .from("imweb_send_contacts")
              .select("phone,manager_name")
              .eq("season_id", input.seasonId)
              .eq("order_no", input.orderNo)
              .maybeSingle();
            if (error) throw error;
            if (data) contact = { phone: data.phone, name: data.manager_name ?? "" };
          }
          const notices = visibleNotices(o);
          const candidates = new Map(o.candidates.map((r) => [r.id, r.match_reason || "추천"]));
          return {
            church: o.church_name,
            original: [o.manager_name, o.manager_phone].filter(Boolean).join(" · "),
            linked: o.registration_id,
            contact,
            failures: [notices.roster, notices.fee].flatMap((n, i) =>
              n && !["sent", "sending"].includes(n.status)
                ? [
                    {
                      kind: i ? "회비" : "명단",
                      time: n.attempted_at,
                      reason: n.reason?.trim() || "상세 사유가 기록되지 않았습니다.",
                    },
                  ]
                : [],
            ),
            registrations: board.registrations
              .map((r) => ({
                id: r.id,
                church: r.church_name,
                manager: r.manager_name,
                phone: r.manager_phone,
                count: r.head_count,
                reason: candidates.get(r.id) ?? "",
              }))
              .sort(
                (a, b) =>
                  Number(!!b.reason) - Number(!!a.reason) || a.church.localeCompare(b.church, "ko"),
              ),
          };
        },
      }),
      apiPatch({
        name: "setOrderLink",
        input: z.object({ ...key, registrationId: z.uuid().nullable() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId, input }) => {
          requireStaff(userId);
          const db = await active(input.seasonId);
          const { linkImwebOrder } = await import("@/lib/imweb-orders.server");
          await friendly(() =>
            linkImwebOrder(db, input.seasonId, input.orderNo, input.registrationId),
          );
          await hintStaffViews(db);
          return { ok: true };
        },
      }),
      apiPut({
        name: "setOrderContact",
        input: z.object({
          ...key,
          phone: z.string().max(20),
          name: z.string().trim().max(40),
          reset: z.boolean(),
        }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId, input }) => {
          requireAdmin(userId);
          const db = await active(input.seasonId);
          if (
            !input.reset &&
            (!/^[0-9 -]+$/.test(input.phone) || !/^010\d{8}$/.test(input.phone.replace(/\D/g, "")))
          )
            throw apiError(400, "010으로 시작하는 휴대전화 번호 11자리를 입력해 주세요.");
          const { saveSendContacts } = await import("@/lib/imweb-orders.server");
          await friendly(() =>
            saveSendContacts(db, input.seasonId, [
              {
                order_no: input.orderNo,
                phone: input.reset ? "" : input.phone,
                manager_name: input.name,
              },
            ]),
          );
          await hintStaffViews(db);
          return { ok: true };
        },
      }),
    ),
  },
});
