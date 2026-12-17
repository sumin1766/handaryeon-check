import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiDelete, apiGet, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { adminDb, readAll, requireSeason, requireStaff, type Db } from "@/lib/mobile-api.server";

const Coupon = z.object({
  id: z.string(),
  name: z.string(),
  qty: z.number(),
  amount: z.number(),
  weekday: z.string().nullable(),
  paidTransfer: z.boolean(),
  paidCash: z.boolean(),
  createdAt: z.string(),
});
type Row = { id: string; name: string; qty: number; amount: number; weekday: string | null; paid_transfer: boolean; paid_cash: boolean; created_at: string };
const COLUMNS = "id, name, qty, amount, weekday, paid_transfer, paid_cash, created_at";
const toCoupon = (r: Row) => ({
  id: r.id, name: r.name, qty: r.qty, amount: r.amount, weekday: r.weekday, paidTransfer: r.paid_transfer, paidCash: r.paid_cash, createdAt: r.created_at,
});

async function unitPrice(db: Db, seasonId: string) {
  const { data, error } = await db.from("app_settings").select("bath_unit_price").eq("season_id", seasonId).maybeSingle();
  if (error) throw error;
  return data?.bath_unit_price ?? 5000;
}

/** 웹 목욕쿠폰과 같은 요일 규칙(월·화·수·목, 그 밖은 월). 서버 시각이 아니라 한국 시각의 요일을 쓴다. */
function bathWeekday(now: number) {
  const day = ["일", "월", "화", "수", "목", "금", "토"][new Date(now + 9 * 60 * 60 * 1000).getUTCDay()]!;
  return ["월", "화", "수", "목"].includes(day) ? day : "월";
}

export const Route = createFileRoute("/api/public/mobile-bath-coupons")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listBathCoupons",
        output: z.object({ unitPrice: z.number(), coupons: z.array(Coupon) }),
        handler: async ({ userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const rows = await readAll<Row>((from, to) =>
            db.from("bath_coupons").select(COLUMNS).eq("season_id", season.id)
              .order("created_at", { ascending: false }).order("id").range(from, to),
          );
          return { unitPrice: await unitPrice(db, season.id), coupons: rows.map(toCoupon) };
        },
      }),
      apiPost({
        name: "addBathCoupon",
        input: z.object({ name: z.string().trim().min(1).max(60), qty: z.number().int().min(1).max(999) }),
        output: Coupon,
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const price = await unitPrice(db, season.id);
          const { data, error } = await db.from("bath_coupons")
            .insert({ season_id: season.id, name: input.name, qty: input.qty, amount: input.qty * price, weekday: bathWeekday(Date.now()) })
            .select(COLUMNS).single();
          if (error) throw error;
          return toCoupon(data);
        },
      }),
      apiPatch({
        name: "updateBathCoupon",
        input: z.object({ id: z.uuid(), paidTransfer: z.boolean().optional(), paidCash: z.boolean().optional() }),
        output: Coupon,
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const now = new Date().toISOString();
          const { data, error } = await db.from("bath_coupons")
            .update({
              ...(input.paidTransfer === undefined ? {} : { paid_transfer: input.paidTransfer, transfer_at: input.paidTransfer ? now : null }),
              ...(input.paidCash === undefined ? {} : { paid_cash: input.paidCash, cash_at: input.paidCash ? now : null }),
            })
            .eq("id", input.id).eq("season_id", season.id)
            .select(COLUMNS).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "쿠폰 기록을 찾을 수 없습니다.");
          return toCoupon(data);
        },
      }),
      apiDelete({
        name: "deleteBathCoupon",
        input: z.object({ id: z.uuid() }),
        output: z.object({ deleted: z.boolean() }),
        handler: async ({ input, userId }) => {
          requireStaff(userId);
          const db = await adminDb();
          const season = await requireSeason(db);
          const { data, error } = await db.from("bath_coupons").delete().eq("id", input.id).eq("season_id", season.id).select("id");
          if (error) throw error;
          return { deleted: (data?.length ?? 0) > 0 };
        },
      }),
    ),
  },
});
