import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { runBasicInfoEdit, normalizeBasicInfo, BUSY_MESSAGE } from "./pre-registration-basic-info";
import { computeAdditionalPayment } from "./additional-payment";

type Row = Record<string, any>;
function makeDb(opts: { role?: string; locked?: boolean; churchFail?: boolean } = {}) {
  const t: Record<string, Row[]> = {
    seasons: [{ id: "S", is_active: true }, { id: "OLD", is_active: false }],
    pre_registrations: [
      { id: "P1", season_id: "S", church_id: null, church_name: "가교회", denomination: null, manager_name: "김", manager_phone: "01011112222", head_count: 3, status: "submitted", applied_at: null, access_token: "T1", expected_fee: 60000 },
      { id: "P2", season_id: "S", church_id: "C1", church_name: "나교회", denomination: "예장합동", manager_name: "이", manager_phone: "01033334444", head_count: 2, status: "applied", applied_at: "x", access_token: "T2", expected_fee: 40000 },
      { id: "P3", season_id: "S", church_id: "C2", church_name: "다교회", denomination: null, manager_name: "박", manager_phone: "01055556666", head_count: 1, status: "applied", applied_at: "x", access_token: "T3", expected_fee: 20000 },
      { id: "P4", season_id: "S", church_id: "C2", church_name: "다교회", denomination: null, manager_name: "최", manager_phone: "01077778888", head_count: 1, status: "applied", applied_at: "x", access_token: "T4", expected_fee: 20000 },
      { id: "P9", season_id: "OLD", church_id: null, church_name: "옛", denomination: null, manager_name: "정", manager_phone: "01000000000", head_count: 1, status: "submitted" },
    ],
    churches: [
      { id: "C1", season_id: "S", source: "pre", primary_pre_registration_id: "P2", name: "나교회", denomination: "예장합동", contact_name: "이", phone: "01033334444", memo: "메모", is_checked_in: true },
      { id: "C2", season_id: "S", source: "pre", primary_pre_registration_id: "P3", name: "다교회", denomination: null, contact_name: "박", phone: "01055556666", memo: null, is_checked_in: false },
    ],
    pre_registration_changes: [], pre_registration_handover_notes: [], people: [{ id: "X", pre_registration_id: "P2" }],
  };
  const rpcCalls: string[] = [];
  const q = (table: string) => {
    let filters: [string, unknown][] = []; let op = "select"; let payload: Row = {};
    const rows = () => t[table]!.filter((r) => filters.every(([k, v]) => r[k] === v));
    const b: any = {
      select: () => b, eq: (k: string, v: unknown) => { filters.push([k, v]); return b; },
      update: (p: Row) => { op = "update"; payload = p; return b; },
      insert: (p: Row) => { t[table]!.push(p); return Promise.resolve({ error: null }); },
      upsert: (p: Row) => { if (!t[table]!.some((r) => r["pre_registration_id"] === p["pre_registration_id"])) t[table]!.push(p); return Promise.resolve({ error: null }); },
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null }),
      then: (res: any) => {
        if (op === "update") {
          if (table === "churches" && opts.churchFail) return Promise.resolve({ error: { code: "X" } }).then(res);
          rows().forEach((r) => Object.assign(r, payload));
          return Promise.resolve({ error: null }).then(res);
        }
        return Promise.resolve({ data: rows() }).then(res);
      },
    };
    return b;
  };
  const db = {
    from: q,
    rpc: async (name: string, a: Row) => {
      rpcCalls.push(name);
      if (name === "verify_password") return { data: opts.role ?? null, error: null };
      if (name === "claim_registration_operation") {
        const r = t.pre_registrations!.find((x) => x.id === a.p_registration);
        if (!r) return { data: null, error: { message: "REGISTRATION_NOT_FOUND" } };
        if (r.season_id !== "S") return { data: null, error: { message: "ACTIVE_SEASON_REQUIRED" } };
        return { data: !opts.locked, error: null };
      }
      if (name === "release_registration_operation") return { data: null, error: null };
      throw new Error("unexpected rpc " + name);
    },
  };
  return { db, t, rpcCalls };
}
const input = (id: string, over: Row = {}) => ({ password: "pw", id, churchName: "새교회", denomination: "기감 (기독교대한감리회)", managerName: "홍길동", managerPhone: "010-9999-8888", ...over });
const reg = (t: any, id: string) => t.pre_registrations.find((r: Row) => r.id === id);

describe("관리자 접수 기본 정보 수정", () => {
  it("무인증·일반 사용자는 401", async () => {
    for (const role of [undefined, "user"]) {
      const { db, rpcCalls } = makeDb({ role });
      await assert.rejects(runBasicInfoEdit(db, input("P1")), (e: any) => e.status === 401);
      assert.ok(!rpcCalls.includes("claim_registration_operation"));
    }
  });
  it("잘못된 연락처·빈 이름 거부", () => {
    assert.throws(() => normalizeBasicInfo(input("P1", { managerPhone: "011-1234-5678" })));
    assert.throws(() => normalizeBasicInfo(input("P1", { managerPhone: "010-123-456" })));
    assert.throws(() => normalizeBasicInfo(input("P1", { churchName: "  " })));
    assert.throws(() => normalizeBasicInfo(input("P1", { managerName: " " })));
    assert.equal(normalizeBasicInfo(input("P1")).manager_phone, "01099998888");
  });
  it("담당자 변경 시 직전 담당자를 처음 한 번만 보관", async () => {
    const { db, t } = makeDb({ role: "staff" });
    await runBasicInfoEdit(db, { ...input("P1"), managerName: "새담당", managerPhone: "01099998888" });
    await runBasicInfoEdit(db, { ...input("P1"), managerName: "또담당", managerPhone: "01012121212" });
    const notes = t["pre_registration_handover_notes"]!;
    assert.equal(notes.length, 1);
    assert.equal(notes[0]!["original_manager_name"], "김");
    assert.equal(notes[0]!["original_manager_phone"], "01011112222");
  });
  it("검토대기 수정: 상태 유지, 이력은 해소 상태로 기록", async () => {
    const { db, t } = makeDb({ role: "staff" });
    const r = await runBasicInfoEdit(db, input("P1"));
    const p = reg(t, "P1");
    assert.equal(p.status, "submitted"); assert.equal(p.church_name, "새교회"); assert.equal(p.manager_phone, "01099998888");
    assert.equal(r.churchUpdated, false);
    const h = t.pre_registration_changes![0]!;
    assert.equal(h.resolved, true); assert.equal(h.fee_delta, 0); assert.equal(h.note, "관리자 수정");
  });
  it("대표 확정 건: 교회 동기화, 상태·토큰·회비·다른 교회 열 불변, 알림톡 RPC 없음, 추가 납부 미발생", async () => {
    const { db, t, rpcCalls } = makeDb({ role: "admin" });
    const r = await runBasicInfoEdit(db, input("P2"));
    const p = reg(t, "P2"); const c = t.churches!.find((x) => x.id === "C1")!;
    assert.equal(r.churchUpdated, true);
    assert.deepEqual([c.name, c.denomination, c.contact_name, c.phone], ["새교회", "기감 (기독교대한감리회)", "홍길동", "01099998888"]);
    assert.deepEqual([c.memo, c.is_checked_in], ["메모", true]);
    assert.deepEqual([p.status, p.applied_at, p.church_id, p.access_token, p.expected_fee], ["applied", "x", "C1", "T2", 40000]);
    assert.ok(!rpcCalls.some((n) => n.includes("notification")));
    const deltas = t.pre_registration_changes!.filter((h) => !h.resolved).map((h) => h.fee_delta);
    assert.equal(computeAdditionalPayment({ status: p.status, expectedFee: p.expected_fee, unresolvedFeeDeltas: deltas, members: [] }), null);
  });
  it("대표가 아닌 접수: 교회 정보 불변", async () => {
    const { db, t } = makeDb({ role: "admin" });
    const r = await runBasicInfoEdit(db, input("P4"));
    assert.equal(r.churchNote, "교회 정보는 변경되지 않음");
    assert.equal(t.churches!.find((x) => x.id === "C2")!.contact_name, "박");
    assert.equal(reg(t, "P4").manager_name, "홍길동");
  });
  it("교회 갱신 실패 시 접수 행도 되돌림", async () => {
    const { db, t } = makeDb({ role: "admin", churchFail: true });
    await assert.rejects(runBasicInfoEdit(db, input("P2")));
    assert.equal(reg(t, "P2").church_name, "나교회");
  });
  it("잠금 중·과거 시즌 거부", async () => {
    await assert.rejects(runBasicInfoEdit(makeDb({ role: "admin", locked: true }).db, input("P1")), { message: BUSY_MESSAGE });
    const { db, t } = makeDb({ role: "admin" });
    await assert.rejects(runBasicInfoEdit(db, input("P9")), /활성 시즌/);
    assert.equal(reg(t, "P9").church_name, "옛");
  });
});
