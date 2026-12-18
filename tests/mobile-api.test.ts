// Run with bun test --isolate tests. No network, production credentials or live rows.
import { beforeEach, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { authenticateApiRequest } from "../src/lib/supabase-auth-api.server";

const seasonId = randomUUID(),
  old = randomUUID(),
  dept = randomUUID(),
  room = randomUUID();
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let failPeople = false;
beforeEach(() => {
  failPeople = false;
  tables = {
    seasons: [{ id: seasonId, name: "테스트", is_active: true }],
    app_settings: [{ season_id: seasonId, mobile_intake_default: "pre", bath_unit_price: 3000 }],
    churches: [
      {
        id: dept,
        season_id: seasonId,
        name: "세계로 중등부",
        denomination: "테스트",
        contact_name: "담당",
        phone: "000",
      },
      { id: randomUUID(), season_id: seasonId, name: "세계로교회", denomination: null },
      { id: old, season_id: old, name: "세계로 과거", denomination: null },
    ],
    people: [],
    church_payments: [],
    bath_coupons: [],
    pre_registrations: [],
    places: [{ id: room, season_id: seasonId, name: "강당", purpose: null, note: null }],
    lodgings: [
      {
        id: room,
        season_id: seasonId,
        name: "101",
        building: "본관",
        floor: "1",
        gender: "F",
        capacity: 4,
        active: true,
      },
    ],
  };
});

const db = {
  rpc(name: string, { p }: { p: string }) {
    if (name !== "verify_password") throw Error("unexpected RPC");
    return { data: ["admin", "user", "staff"].includes(p) ? p : null, error: null };
  },
  from(table: string) {
    let rows = tables[table].slice(),
      patch: Row | undefined,
      remove = false,
      failed = false;
    function result(single = false) {
      if (failed) return { error: new Error("insert failed"), data: null };
      if (patch) rows.forEach((r) => Object.assign(r, patch));
      if (remove) tables[table] = tables[table].filter((r) => !rows.includes(r));
      return { error: null, data: single ? (rows[0] ?? null) : rows };
    }
    const q = {
      select() {
        return q;
      },
      order() {
        return q;
      },
      eq(k: string, v: unknown) {
        rows = rows.filter((r) => r[k] === v);
        return q;
      },
      is(k: string, v: unknown) {
        return q.eq(k, v);
      },
      in(k: string, v: unknown[]) {
        rows = rows.filter((r) => v.includes(r[k]));
        return q;
      },
      ilike(k: string, v: string) {
        rows = rows.filter((r) => String(r[k]).includes(v.replaceAll("%", "")));
        return q;
      },
      limit(n: number) {
        rows = rows.slice(0, n);
        return q;
      },
      range(a: number, b: number) {
        rows = rows.slice(a, b + 1);
        return q;
      },
      update(v: Row) {
        patch = v;
        return q;
      },
      upsert(v: Row) {
        return q.eq("season_id", v.season_id).update(v);
      },
      delete() {
        remove = true;
        return q;
      },
      insert(v: Row | Row[]) {
        if (table === "people" && failPeople) {
          failed = true;
          return q;
        }
        rows = (Array.isArray(v) ? v : [v]).map((r) => ({
          id: randomUUID(),
          paid_cash: false,
          paid_transfer: false,
          created_at: new Date().toISOString(),
          lodging_id: null,
          denomination: null,
          ...r,
        }));
        tables[table].push(...rows);
        return q;
      },
      maybeSingle() {
        return result(true);
      },
      single() {
        return result(true);
      },
      then(resolve: (v: unknown) => void) {
        resolve(result());
      },
    };
    return q;
  },
};
process.env.SUPABASE_URL = "https://test.invalid";
process.env.SUPABASE_PUBLISHABLE_KEY = "test-only";
mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
class ApiAuthError extends Error {}
mock.module("../src/lib/api-auth.server", () => ({
  ApiAuthError,
  async authenticateApiRequest(request: Request) {
    const identity = await authenticateApiRequest(request, false);
    if (!identity) throw new ApiAuthError("Sign-in required");
    return identity;
  },
}));

async function call(path: string, method = "GET", input?: Row, role = "user", status = 200) {
  const { Route } = await import("../src/routes/api/public/mobile-" + path + ".ts");
  const encoded = JSON.stringify(input);
  const request = new Request(
    "http://localhost/api/public/mobile-" + path + (method === "DELETE" ? "?input=" + encodeURIComponent(encoded) : ""),
    {
      method,
      headers: { Authorization: "Bearer " + role },
      body: method === "DELETE" ? undefined : encoded,
    },
  );
  const response = await Route.options.server.handlers[method]({ request });
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  return body;
}
const student = { name: "학생", gender: "F", ageGroup: "student", lodging: true };
const group = { churchName: "테스트", people: [student], seasonId };
const quick = { ...group, quick: "department", departmentId: dept };

test("권한과 시즌이 맞을 때만 행사 모드 변경", async () => {
  await call("session", "GET", undefined, "invalid", 401);
  for (const role of ["staff", "user"]) await call("session", "POST", { value: "onsite" }, role, 403);
  await call("session", "POST", { value: "onsite", seasonId: old }, "admin", 409);
  expect((await call("session")).intakeDefault).toBe("pre");
  await call("session", "POST", { value: "onsite", seasonId }, "admin");
  expect((await call("session")).intakeDefault).toBe("onsite");
  expect(tables.app_settings[0].bath_unit_price).toBe(3000);
});

test("세계로 부서별 등록, 담당자 상속, 다른 시즌 차단, 재등록 목록 분리", async () => {
  const options = await call("quick-onsite");
  expect(options.adultAvailable).toBe(true);
  expect(options.departments).toHaveLength(2);
  expect(options.departments[0].phone).toBeUndefined();
  await call("onsite", "POST", { ...quick, departmentId: old }, "user", 409);
  await call("onsite", "POST", quick);
  expect(tables.churches.at(-1)).toMatchObject({
    name: "세계로 중등부(학생)",
    phone: "000",
    contact_name: "담당",
    actual_count: 1,
    is_checked_in: true,
  });
  expect((await call("quick-onsite")).departments).toHaveLength(2);
  expect((await call("onsite")).churches[0].unassigned).toBe(1);
  expect((await call("dashboard")).actualTotal).toBe(1);
});

test("어른성도는 비숙박 1명, 빈 명단과 지난 시즌 차단", async () => {
  const adult = { ...group, quick: "adult", people: [{ ...student, ageGroup: "adult", lodging: false }] };
  await call("onsite", "POST", { ...group, people: [] }, "staff", 409);
  await call("onsite", "POST", { ...group, seasonId: old }, "user", 409);
  await call("onsite", "POST", { ...adult, people: [{ ...student, ageGroup: "adult" }] }, "user", 409);
  await call("onsite", "POST", adult);
  expect(tables.churches.at(-1)?.name).toBe("세계로교회(학생)");
  expect(tables.people[0]).toMatchObject({ lodging: false, age_group: "adult" });
});

test("명단 저장 실패 시 방금 만든 교회만 제거", async () => {
  failPeople = true;
  await call("onsite", "POST", group, "staff", 500);
  expect(tables.churches).toHaveLength(3);
});

test("숙소 배정, 성별 검사, 담당자 배정 해제 후 숙박 유지", async () => {
  const { churchId } = await call("onsite", "POST", group);
  const assign = { lodgingId: room, churchId };
  await call("lodgings", "POST", { ...assign, gender: "M" }, "user", 409);
  expect((await call("lodgings", "POST", { ...assign, gender: "F" })).assigned).toBe(1);
  expect((await call("lodgings")).rooms[0].occupied).toBe(1);
  await call("lodgings", "PATCH", assign, "user", 403);
  expect((await call("lodgings", "PATCH", assign, "staff")).released).toBe(1);
  expect((await call("lodgings")).unassigned[0].count).toBe(1);
});

test("목욕쿠폰 단가, 납부 변경, 삭제, 중복 삭제", async () => {
  await call("bath-coupons", "GET", undefined, "user", 403);
  const coupon = await call("bath-coupons", "POST", { name: "테스트", qty: 2 }, "staff");
  expect(coupon.amount).toBe(6000);
  const { id } = coupon;
  expect((await call("bath-coupons", "PATCH", { id, paidTransfer: true }, "staff")).paidTransfer).toBe(true);
  expect((await call("bath-coupons", "PATCH", { id, paidTransfer: false, paidCash: true }, "staff")).paidCash).toBe(
    true,
  );
  for (const deleted of [true, false])
    expect((await call("bath-coupons", "DELETE", { id }, "admin")).deleted).toBe(deleted);
});

test("장소 저장 권한과 현장 교회 납부 구분", async () => {
  const info = { id: room, purpose: "강의", note: "오전" };
  await call("places", "PATCH", info, "user", 403);
  await call("places", "PATCH", info, "staff");
  expect((await call("places", "GET", undefined, "staff")).places[0].purpose).toBe("강의");
  await call("church-payment", "PATCH", { churchId: dept, paidCash: true }, "user", 403);
  const { churchId } = await call("onsite", "POST", group);
  expect((await call("church-payment", "PATCH", { churchId, paidCash: true })).paidCash).toBe(true);
});

test("괄호가 있는 부서도 선택할 수 있고 참가자 이름 검색은 현재 시즌 교회 ID만 반환", async () => {
  tables.churches[0].name = "세계로교회(중등부)";
  expect((await call("quick-onsite")).departments[0].id).toBe(dept);
  await call("onsite", "POST", quick);
  tables.people.push({ church_id: old, name: "학생" });
  expect(await call("churches", "POST", { query: "학생" })).toEqual({ churchIds: [tables.churches.at(-1)?.id] });
  await call("churches", "POST", { query: "학생" }, "invalid", 401);
  await call("churches", "POST", { query: "학" }, "staff", 400);
});

test("일반사용자의 QR 체크인 취소와 사전접수 납부 변경은 서버에서 차단", async () => {
  await call("checkin", "PUT", { token: "test-token", checkedIn: false, actualCount: null }, "user", 403);
  await call("checkin", "PUT", { token: "test-token", checkedIn: true, actualCount: -1 }, "staff", 400);
  await call("pre-registration-paid", "PATCH", { id: dept, paid: true }, "user", 403);
});
