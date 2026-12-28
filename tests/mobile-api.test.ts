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
        sort_order: 1,
        note: null,
      },
    ],
  };
});

const db = {
  rpc(name: string, { p }: { p: string }) {
    if (["claim_imweb_operation", "release_imweb_operation"].includes(name))
      return { data: true, error: null };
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
    "http://localhost/api/public/mobile-" +
      path +
      (method === "DELETE" ? "?input=" + encodeURIComponent(encoded) : ""),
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
  for (const role of ["staff", "user"])
    await call("session", "POST", { value: "onsite" }, role, 403);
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
  const adult = {
    ...group,
    quick: "adult",
    people: [{ ...student, ageGroup: "adult", lodging: false }],
  };
  await call("onsite", "POST", { ...group, people: [] }, "staff", 409);
  await call("onsite", "POST", { ...group, seasonId: old }, "user", 409);
  await call(
    "onsite",
    "POST",
    { ...adult, people: [{ ...student, ageGroup: "adult" }] },
    "user",
    409,
  );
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


test("숙소 가상 배치 조회: 실제 배정 보존, 닫힌 방·미확인 성별·현재 시즌 분리", async () => {
  const closed = randomUUID(), otherSeasonRoom = randomUUID();
  tables.lodgings.push(
    { id: closed, season_id: seasonId, name: "닫힌 방", building: "본관", floor: "2", gender: "M", capacity: 4, active: false, sort_order: 2, note: null },
    { id: otherSeasonRoom, season_id: old, name: "과거 방", building: "본관", floor: "3", gender: "F", capacity: 99, active: true, sort_order: 3, note: null },
  );
  tables.people = [
    {id: randomUUID(), church_id: dept, gender:"F", lodging:true, lodging_id:room},
    {id: randomUUID(), church_id: dept, gender:"M", lodging:true, lodging_id:closed},
    {id: randomUUID(), church_id: dept, gender:"?", lodging:true, lodging_id:null},
    {id: randomUUID(), church_id: dept, gender:"M", lodging:false, lodging_id:null},
    {id: randomUUID(), church_id: old, gender:"F", lodging:true, lodging_id:otherSeasonRoom},
  ];
  const before = structuredClone(tables);
  const legacy = await call("lodgings", "GET", undefined, "user");
  expect(legacy.simulation).toBeUndefined();
  expect(legacy.rooms.map((x: any) => x.id)).toEqual([room]);
  const response = await call("lodgings", "GET", undefined, "staff");
  expect(response.rooms.map((x: any) => x.id)).toEqual([room]);
  expect(response.rooms[0].occupied).toBe(1);
  const snap = response.simulation;
  expect(snap.seasonId).toBe(seasonId);
  expect(snap.rooms.map((x: any) => [x.id, x.occupied, x.active])).toEqual([[room,1,true],[closed,1,false]]);
  expect(snap.groups.map((x: any) => [x.gender,x.count])).toEqual([["F",1],["M",1],[null,1]]);
  expect(snap.actualUnassigned.map((x: any) => [x.gender,x.count])).toEqual([[null,1]]);
  expect(snap.actualAssigned).toEqual({M:1,F:1,unknown:0});
  expect(snap.nonLodging).toBe(1);
  expect(snap.homepage).toBeUndefined(); // a missing/failed homepage source must not invent zero bookings
  expect(tables).toEqual(before);
  // Existing user role cannot acquire new mutation permissions.
  await call("lodgings", "PATCH", {lodgingId:room,churchId:dept}, "user", 403);
});


test("홈페이지 숙소 가상 배치: 혼합 상품 분리, 미분류·취소 제외, 연결 확정 명단만 성별 근거", async()=>{
  const applied=randomUUID(),review=randomUUID(),cancelled=randomUUID(),unlinked=randomUUID(),past=randomUUID();
  const row=(order_no:string,quantity:number,prod_no:number[],status:string,season_id=seasonId)=>({order_no,quantity,prod_no,status,season_id,church_name:"가상교회"});
  tables.imweb_orders=[
    row("o1",5,[15],"PAY_WAIT"),row("o2",3,[15,15,16],"PAY_COMPLETE"),row("o3",4,[15,16],"PAY_COMPLETE"),
    row("o4",2,[16],"PAY_COMPLETE"),row("o5",99,[15],"CANCEL"),row("old-order",100,[15],"PAY_COMPLETE",old)
  ];
  tables.imweb_order_links=[
    {order_no:"o1",pre_registration_id:applied},{order_no:"o2",pre_registration_id:applied},
    {order_no:"o3",pre_registration_id:review},{order_no:"o5",pre_registration_id:cancelled},
    {order_no:"old-order",pre_registration_id:past}
  ];
  const reg=(id:string,status:string,season_id=seasonId,church_id=dept)=>({id,status,season_id,church_id});
  tables.pre_registrations=[reg(applied,"applied"),reg(review,"needs_review"),reg(cancelled,"applied"),reg(unlinked,"applied"),reg(past,"applied",old,old)];
  const person=(gender:string,pre_registration_id:string|null,lodging=true,church_id=dept)=>({id:randomUUID(),church_id,gender,pre_registration_id,lodging,lodging_id:null});
  tables.people=[
    person("M",applied),person("M",applied),person("F",applied),person("?",applied),person("F",applied,false),
    person("F",review),person("M",cancelled),person("F",unlinked),person("M",null),person("F",past,true,old),person("M",applied,true,old)
  ];
  const before=structuredClone(tables);
  const result=await call("lodgings","GET",undefined,"staff");
  expect(result.simulation.homepage).toEqual({orderCount:4,lodging:7,unclassified:4,confirmedMale:2,confirmedFemale:1,confirmedUnknown:1});
  expect(result.simulation.groups.reduce((n:number,g:any)=>n+g.count,0)).toBe(8);
  expect((await call("lodgings","GET",undefined,"user")).simulation).toBeUndefined();
  expect(tables).toEqual(before);
  tables.imweb_orders=[];
  const empty=await call("lodgings","GET",undefined,"staff");
  expect(empty.simulation.homepage).toEqual({orderCount:0,lodging:0,unclassified:0,confirmedMale:0,confirmedFemale:0,confirmedUnknown:0});
  delete tables.imweb_orders;
  expect((await call("lodgings","GET",undefined,"staff")).simulation.homepage).toBeUndefined();
});

test("목욕쿠폰 단가, 납부 변경, 삭제, 중복 삭제", async () => {
  await call("bath-coupons", "GET", undefined, "user", 403);
  const coupon = await call("bath-coupons", "POST", { name: "테스트", qty: 2 }, "staff");
  expect(coupon.amount).toBe(6000);
  const { id } = coupon;
  expect(
    (await call("bath-coupons", "PATCH", { id, paidTransfer: true }, "staff")).paidTransfer,
  ).toBe(true);
  expect(
    (await call("bath-coupons", "PATCH", { id, paidTransfer: false, paidCash: true }, "staff"))
      .paidCash,
  ).toBe(true);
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
  expect(await call("churches", "POST", { query: "학생" })).toEqual({
    churchIds: [tables.churches.at(-1)?.id],
  });
  await call("churches", "POST", { query: "학생" }, "invalid", 401);
  await call("churches", "POST", { query: "학" }, "staff", 400);
});

test("일반사용자의 QR 체크인 취소와 사전접수 납부 변경은 서버에서 차단", async () => {
  await call(
    "checkin",
    "PUT",
    { token: "test-token", checkedIn: false, actualCount: null },
    "user",
    403,
  );
  await call(
    "checkin",
    "PUT",
    { token: "test-token", checkedIn: true, actualCount: -1 },
    "staff",
    400,
  );
  await call("pre-registration-paid", "PATCH", { id: dept, paid: true }, "user", 403);
});

test("홈페이지 신청 조회와 발송 권한을 분리하고 빈 선택과 과거 시즌을 거절", async () => {
  await call("homepage-orders", "GET", undefined, "user", 403);
  for (const kind of ["roster", "fee"]) {
    const input = { kind, seasonId, includeSent: false };
    for (const role of ["user", "staff"]) {
      await call("homepage-orders", "POST", input, role, 403);
      await call("homepage-orders", "PUT", { ...input, version: "a".repeat(64) }, role, 403);
    }
    await call("homepage-orders", "POST", { ...input, orderNos: [] }, "admin", 400);
    await call(
      "homepage-orders",
      "PUT",
      { ...input, seasonId: old, version: "a".repeat(64) },
      "admin",
      409,
    );
    await call("homepage-orders", "PUT", input, "admin", 400);
  }
});

test("명단이 연결되고 납부되면 각각 표시와 재발송 대상에서 제외하고 기록 보존", async () => {
  for (const table of [
    "imweb_sync_state",
    "imweb_auto_payment_log",
    "imweb_send_contacts",
    "imweb_order_links",
    "pre_registration_members",
    "pre_registrations",
  ])
    tables[table] = [];
  const manager = { church_name: "가교회", manager_name: "김담당", manager_phone: "01012345678" };
  const key = { season_id: seasonId, order_no: "test" };
  tables.imweb_orders = [
    {
      ...key,
      ...manager,
      order_time: "2026-01-01",
      status: "PAY_WAIT",
      pay_type: "cash",
      quantity: 2,
      total_price: 40000,
      prod_no: [15],
    },
  ];
  tables.imweb_roster_attempts = [{ ...key, status: "sent", attempted_at: "2026-01-02" }];
  tables.imweb_fee_attempts = [{ ...key, status: "sent", attempted_at: "2026-01-02" }];
  const details = (role: string) =>
    call("order-tools", "POST", { seasonId, orderNo: "test" }, role);
  tables.imweb_send_contacts = [{ ...key, phone: "01000000001", manager_name: "관리자" }];
  Object.assign(tables.imweb_roster_attempts[0], { status: "failed", reason: "번호 오류" });
  Object.assign(tables.imweb_fee_attempts[0], { status: "failed", reason: "템플릿 오류" });
  const staff = await details("staff");
  expect(staff.contact).toBeNull();
  expect(staff.failures.map((f: { reason: string }) => f.reason)).toEqual([
    "번호 오류",
    "템플릿 오류",
  ]);
  expect((await details("admin")).contact.phone).toBe("01000000001");
  tables.imweb_send_contacts = [];
  tables.imweb_roster_attempts[0].status = "sent";
  tables.imweb_fee_attempts[0].status = "sent";
  const read = async () => (await call("homepage-orders", "GET", undefined, "staff")).orders[0];
  const preview = (kind: string, includeSent = true) =>
    call("homepage-orders", "POST", { seasonId, kind, includeSent, orderNos: ["test"] }, "admin");
  expect(await read()).toMatchObject({ rosterNotice: "sent", feeNotice: "sent", unpaid: true });
  for (const kind of ["fee", "roster"]) {
    expect((await preview(kind, false)).recipients).toHaveLength(0);
    const result = await preview(kind);
    expect(result.recipients).toHaveLength(1);
    expect(result.resendCount).toBe(1);
    expect(result.version).toHaveLength(64);
  }
  tables.pre_registrations = [
    {
      ...manager,
      id: randomUUID(),
      season_id: seasonId,
      status: "submitted",
      paid: false,
      expected_fee: 40000,
    },
  ];
  expect(await read()).toMatchObject({ rosterNotice: null, feeNotice: "sent" });
  expect((await preview("roster")).recipients).toHaveLength(0);
  tables.pre_registrations[0].paid = true;
  expect(await read()).toMatchObject({ rosterNotice: null, feeNotice: null, unpaid: false });
  expect((await preview("fee")).recipients).toHaveLength(0);
  tables.pre_registrations = [];
  tables.imweb_orders[0].status = "STANDBY";
  expect(await read()).toMatchObject({ rosterNotice: "sent", feeNotice: null, unpaid: false });
  tables.imweb_orders[0].status = "CANCEL";
  expect(await read()).toMatchObject({ rosterNotice: null, feeNotice: null });
  expect(tables.imweb_roster_attempts.length + tables.imweb_fee_attempts.length).toBe(2);
});

test("동명 교회의 같은 시즌 주소와 양쪽 명단을 비교하고 중복 이름을 한 명씩만 대응", async () => {
  const { loadChurchCandidates } = await import("../src/lib/pre-registration-confirm.server");
  const id = randomUUID();
  const church_id = randomUUID();
  tables.churches = [
    { id: church_id, season_id: seasonId, name: "가 교회" },
    { id: randomUUID(), season_id: old, name: "가교회" },
  ];
  tables.pre_registrations = [
    { id, season_id: seasonId, church_name: "가교회", road_address: "사랑로 12" },
    { id: randomUUID(), season_id: seasonId, church_id, road_address: "사랑로12" },
    { id: randomUUID(), season_id: old, church_id, road_address: "다른로 33" },
  ];
  tables.people = [
    { church_id, name: "김하늘" },
    { church_id, name: "가영" },
  ];
  tables.pre_registration_members = [
    { pre_registration_id: id, name: "김 하늘" },
    { pre_registration_id: id, name: "김하늘" },
  ];
  const read = () => loadChurchCandidates(db as any, id);
  const result = await read();
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({
    exact: true,
    peopleCount: 2,
    address: { verdict: "주소 일치" },
    names: { count: 1 },
  });
  tables.pre_registrations[1].road_address = "사랑로 15";
  expect((await read())[0].address.verdict).toBe("주소 다름");
  tables.pre_registrations[1].road_address = null;
  expect((await read())[0].address.verdict).toBe("주소 확인 불가");
});

test("모의 발송은 안내별 템플릿을 사용하고 변경된 미리보기와 중복 발송을 차단", async () => {
  const settings = {
    SOLAPI_API_KEY: "test",
    SOLAPI_API_SECRET: "test",
    SOLAPI_PF_ID: "test",
    SOLAPI_TEMPLATE_ID_ROSTER: "roster",
    SOLAPI_TEMPLATE_ID_FEE: "fee",
    IMWEB_API_KEY:"test", IMWEB_API_SECRET:"test",
    SOLAPI_ROSTER_ENABLED: "on",
    SOLAPI_FEE_ENABLED: "on",
  };
  const saved = new Map(Object.keys(settings).map((k) => [k, process.env[k]]));
  const previous = globalThis.fetch;
  const calls: string[] = [];
  let liveStatus = "PAY_WAIT";
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    if(_url instanceof URL && _url.pathname.endsWith("/auth"))return Response.json({code:200,access_token:"mock"});
    if(_url instanceof URL && _url.pathname.endsWith("/prod-orders"))return Response.json({code:200,data:[{status:liveStatus,items:[{prod_no:15}]}]});
    calls.push(JSON.parse(String(init.body)).messages[0].kakaoOptions.templateId);
    return Response.json({ messageList: [{ statusCode: "2000", messageId: "fake" }] });
  }) as typeof fetch;
  try {
    Object.assign(process.env, settings);
    for (const table of [
      "imweb_auto_payment_log",
      "imweb_send_contacts",
      "imweb_order_links",
      "pre_registration_members",
      "pre_registrations",
      "imweb_roster_attempts",
      "imweb_fee_attempts",
    ])
      tables[table] = [];
    tables.imweb_sync_state = [{ season_id: seasonId, synced_at: new Date().toISOString() }];
    const order = {
      season_id: seasonId,
      order_no: "mock",
      church_name: "가교회",
      manager_name: "김담당",
      manager_phone: "01012345678",
      order_time: "2026-01-01",
      status: "PAY_WAIT",
      pay_type: "cash",
      quantity: 2,
      total_price: 40000,
      prod_no: [15],
    };
    tables.imweb_orders = [order];
    for (const kind of ["roster", "fee"]) {
      const input = { seasonId, kind, includeSent: false };
      const { version } = await call("homepage-orders", "POST", input, "admin");
      order.status = "CANCEL";
      await call("homepage-orders", "PUT", { ...input, version }, "admin", 409);
      order.status = "PAY_WAIT";
      if(kind==="fee"){
        liveStatus="STANDBY";
        await call("homepage-orders","PUT",{...input,version},"admin",409);
        expect(calls).toEqual(["roster"]);
        expect(tables.imweb_fee_attempts).toHaveLength(0);
        liveStatus="PAY_WAIT";
      }
      expect(await call("homepage-orders", "PUT", { ...input, version }, "admin")).toEqual({
        sent: 1,
        failed: 0,
      });
      await call("homepage-orders", "PUT", { ...input, version }, "admin", 409);
    }
    expect(calls).toEqual(["roster", "fee"]);
  } finally {
    globalThis.fetch = previous;
    for (const [key, value] of saved)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});

test("홈페이지 신청 동기화는 활성 시즌의 담당자만 실행하고 최신 사본은 재사용", async () => {
  const input = { seasonId, onlyIfStale: true };
  tables.imweb_sync_state = [{ season_id: seasonId, synced_at: new Date().toISOString() }];
  await call("homepage-orders", "PATCH", input, "user", 403);
  await call("homepage-orders", "PATCH", { ...input, seasonId: old }, "staff", 409);
  await call("homepage-orders", "PATCH", { seasonId }, "admin", 400);
  for (const role of ["staff", "admin"]) {
    const result = await call("homepage-orders", "PATCH", input, role);
    expect(result.busy).toBe(false);
    expect(result.message).toContain("최근");
  }
});

test("모바일 신청 관리 권한, 활성 시즌, 발송 번호 보호", async () => {
  const key = { seasonId, orderNo: "mock" };
  await call("order-tools", "POST", key, "user", 403);
  await call("order-tools", "PATCH", { ...key, registrationId: null }, "user", 403);
  await call("order-tools", "PATCH", { ...key, registrationId: null, seasonId: old }, "staff", 409);
  await call("order-tools", "PATCH", key, "staff", 400);
  const contact = { ...key, phone: "", name: "모의", reset: false };
  await call("order-tools", "PUT", contact, "staff", 403);
  await call("order-tools", "PUT", contact, "admin", 400);
  await call("order-tools", "PUT", { ...contact, reset: true, seasonId: old }, "admin", 409);
});
test("모바일 엑셀은 스태프 전용, 현재 시즌에서만 집계", async () => {
  for (const kind of ["roster", "rooms", "places"])
    await call("table-export", "POST", { kind, ids: [] }, "user", 403);
  tables.pre_registrations = [];
  tables.lodgings = [
    { id: room, season_id: seasonId, name: "101호", building: "본관", gender: "F", active: true },
  ];
  tables.places = [
    { season_id: old, name: "지난 시즌" },
    { season_id: seasonId, name: "강당" },
  ];
  tables.people = [
    { church_id: dept, gender: "F", lodging_id: room, lodging: true },
    { church_id: dept, gender: "M", lodging: false },
    { church_id: old, gender: "M", lodging_id: room },
  ];
  const get = async (kind: string, ids: string[] = []) =>
    (await call("table-export", "POST", { kind, ids }, "staff")).rows;
  expect(await get("roster", [dept])).toEqual([
    ["세계로 중등부", "테스트", "", "담당 / 000", "1", "1", "2"],
  ]);
  await call("table-export", "POST", { kind: "roster", ids: [old] }, "admin", 409);
  expect(await get("rooms")).toEqual([["101호", "본관", "", "여", "세계로 중등부", "0", "1", "1"]]);
  expect(await get("places")).toEqual([
    ["숙소", "101호", "본관", ""],
    ["장소", "강당", "", ""],
  ]);
});

test("스태프 수동 연결·해제와 전체관리자 수신처 변경·복원은 주문 원본을 유지", async () => {
  const key = { seasonId, orderNo: "mock" };
  const original = {
    season_id: seasonId,
    order_no: "mock",
    manager_name: "원본",
    manager_phone: "01000000000",
  };
  tables.imweb_orders = [{ ...original }];
  tables.pre_registrations = [{ id: dept, season_id: seasonId }];
  tables.imweb_order_links = [{ order_no: "mock" }];
  tables.imweb_send_contacts = [{ order_no: "mock", season_id: seasonId }];
  await call("order-tools", "PATCH", { ...key, registrationId: dept }, "staff");
  expect(tables.imweb_order_links[0].pre_registration_id).toBe(dept);
  await call("order-tools", "PATCH", { ...key, registrationId: null }, "staff");
  expect(tables.imweb_order_links[0]).toMatchObject({ pre_registration_id: null, manual: true });
  const contact = { ...key, phone: "010-0000-0001", name: "발송담당", reset: false };
  await call("order-tools", "PUT", contact, "admin");
  expect(tables.imweb_send_contacts[0]).toMatchObject({
    phone: "01000000001",
    manager_name: "발송담당",
  });
  await call("order-tools", "PUT", { ...contact, reset: true }, "admin");
  expect(tables.imweb_send_contacts).toEqual([]);
  expect(tables.imweb_orders).toEqual([original]);
});

test("홈페이지 현황은 스태프와 관리자에게 현재 시즌의 집계만 제공", async () => {
  const row = { season_id: seasonId, church_name: "가교회", order_no: "101", quantity: 3, prod_no: [15], status: "PAY_WAIT" };
  tables.imweb_orders = [row, { ...row, season_id: old }];
  expect((await call("dashboard")).homepage).toBeUndefined();
  for (const role of ["staff", "admin"]) {
    expect((await call("dashboard", "GET", undefined, role)).homepage).toEqual({
      people: 3, churches: 1, lodging: 3, lodgingChurches: 1, nonLodging: 0,
      nonLodgingChurches: 0, external: 3, segye: 0, unclassified: 0,
    });
  }
});
