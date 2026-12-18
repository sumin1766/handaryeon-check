import { beforeEach, expect, mock, test } from "bun:test";

// Run the real request validator and handler against an isolated role resolver.
let role: string | null;
let calls: string[];
let fields: string;
const db = {
  rpc: async (name: string) => {
    expect(name).toBe("verify_password");
    return { data: role, error: null };
  },
  from(table: string) {
    calls.push(table);
    const q = {
      select(value: string) {
        fields = value;
        return q;
      },
      insert: () => q,
      update: () => q,
      delete: () => q,
      upsert: () => q,
      eq: () => q,
      neq: () => q,
      in: () => q,
      not: () => q,
      order: () => q,
    };
    return q;
  },
};
mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
mock.module("@tanstack/react-start", () => ({
  createServerFn: () => ({
    inputValidator: (parse: (data: unknown) => unknown) => ({
      handler:
        (fn: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          fn({ data: parse(data) }),
    }),
  }),
}));
const { dbGateway } = await import("../src/lib/db-gateway.functions");
beforeEach(() => {
  calls = [];
  fields = "";
  role = "staff";
});
const run = (table: string, action: string, values?: unknown, params = {}) =>
  dbGateway({ data: { password: "mock-only", table, action, values, ...params } as any });
const season_id = crypto.randomUUID();
const byId = { filters: [{ op: "eq", col: "id", val: crypto.randomUUID() }] };

test("인증 실패 및 알 수 없는 역할은 조회도 거부", async () => {
  for (role of [null, "other"]) await expect(run("people", "select")).rejects.toThrow();
  expect(calls).toEqual([]);
});
test("일반 사용자는 명단을 보지만 역할 위조 및 공통 경로 저장은 거부", async () => {
  role = "user";
  await run("people", "select", undefined, { selectCols: "id, name", order: [{ col: "id" }] });
  expect(fields).toBe("id,name");
  await expect(run("people", "update", { name: "모의" }, { ...byId, role: "admin" })).rejects.toThrow();
  await expect(run("bath_coupons", "select")).rejects.toThrow();
  expect(calls).toEqual(["people"]);
});
test("담당자의 숙소 정렬, 장소 메모, 명단 수정, 도착 처리, 현장 등록, 쿠폰 납부 유지", async () => {
  await run("app_settings", "upsert", { season_id, lodging_manual_order: false }, { onConflict: "season_id" });
  await run("lodgings", "update", { sort_order: 1 }, byId);
  await run("places", "update", { purpose: "교육", note: null }, byId);
  await run("people", "update", { name: "모의", lodging: true, age_group: "adult" }, byId);
  await run("churches", "update", { is_checked_in: true, checked_in_at: new Date().toISOString() }, byId);
  await run("churches", "insert", { season_id, name: "가상", source: "onsite", actual_count: 1 }, { selectCols: "id" });
  await run("bath_coupons", "update", { paid_cash: true, amount: 100 }, byId);
  expect(calls).toHaveLength(7);
});
test("담당자는 설정, 시즌, 영수증 양식, 숙소 정원, 장소명 변경 불가", async () => {
  for (const key of [
    "nav_menu_order",
    "nav_menu_hidden",
    "settings_card_order",
    "mobile_intake_default",
    "bath_unit_price",
    "ocr_enabled",
    "pre_reg_fee",
    "dashboard_section_order",
  ]) {
    await expect(
      run("app_settings", "upsert", { season_id, lodging_manual_order: true, [key]: true }),
    ).rejects.toThrow();
  }
  await expect(
    run("app_settings", "upsert", [
      { season_id, lodging_manual_order: true },
      { season_id, nav_menu_order: [] },
    ]),
  ).rejects.toThrow();
  await expect(run("app_settings", "delete", undefined, byId)).rejects.toThrow();
  await expect(run("seasons", "update", { is_active: true }, byId)).rejects.toThrow();
  await expect(run("receipt_layout", "upsert", { id: 1, layout: {} })).rejects.toThrow();
  await expect(run("lodgings", "update", { capacity: 12 }, byId)).rejects.toThrow();
  await expect(run("places", "update", { name: "가상" }, byId)).rejects.toThrow();
  expect(calls).toEqual([]);
});
test("관리자 메뉴, 시즌 활성화, 행사 모드, 영수증 설정 저장 허용", async () => {
  role = "admin";
  await run("app_settings", "upsert", { season_id, nav_menu_order: [], nav_menu_hidden: [] });
  await run("app_settings", "upsert", { season_id, mobile_intake_default: "pre" }, { onConflict: "season_id" });
  await run("seasons", "update", { is_active: false }, { filters: [{ op: "neq", col: "id", val: season_id }] });
  await run("seasons", "update", { is_active: true }, byId);
  await run("receipt_layout", "upsert", { id: 1, layout: {} });
  expect(calls).toHaveLength(5);
});
test("허용하지 않은 조회, 정렬, 필터, 충돌 기준 및 보호 필드 저장은 관리자라도 거부", async () => {
  role = "admin";
  for (const params of [
    { selectCols: "unknown_column" },
    { order: [{ col: "unknown_column" }] },
    { filters: [{ op: "eq", col: "unknown_column", val: 1 }] },
  ])
    await expect(run("people", "select", undefined, params)).rejects.toThrow();
  await expect(
    run("app_settings", "upsert", { season_id, ocr_enabled: true }, { onConflict: "created_at" }),
  ).rejects.toThrow();
  await expect(run("churches", "update", { primary_pre_registration_id: null }, byId)).rejects.toThrow();
  await expect(run("people", "insert", [{ name: "모의" }, { created_at: "모의" }])).rejects.toThrow();
  await expect(run("people", "delete")).rejects.toThrow();
  expect(calls).toEqual([]);
});
test("숙박 배정 조회와 일괄 해제, 전체 열 요청 시 검토한 열만 허용", async () => {
  await run("people", "select", undefined, {
    selectCols: "*",
    filters: [{ op: "not", col: "lodging_id", val: "is", val2: null }],
  });
  expect(fields.split(",")).toContain("lodging_id");
  expect(fields).not.toContain("*");
  await run(
    "people",
    "update",
    { lodging_id: null },
    { filters: [{ op: "in", col: "id", val: [crypto.randomUUID()] }] },
  );
  expect(calls).toHaveLength(2);
});
