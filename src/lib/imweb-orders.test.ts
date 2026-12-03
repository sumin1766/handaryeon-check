import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import {
  matchOrder,
  paymentSummary,
  autoPaidCandidates,
  rosterTargets,
  type OrderView,
  type OrderRegistration,
} from "./imweb-orders";
const reg: OrderRegistration = {
  id: "a",
  church_name: "가교회",
  manager_name: "김 담당",
  manager_phone: "010-1234-5678",
  expected_fee: 60000,
  paid: false,
};
const order: OrderView = {
  order_no: "1",
  season_id: "s",
  order_time: "2026-12-03",
  status: "STANDBY",
  pay_type: "card",
  payment_time: null,
  total_price: 40000,
  prod_no: [15],
  quantity: 2,
  church_name: "가교회",
  denomination: "",
  manager_name: "김담당",
  manager_phone: "01012345678",
  synced_at: "",
  registration_id: null,
  match_status: "missing",
  candidates: [],
  notice: null,
};
describe("주문 연결", () => {
  it("공백 없는 이름과 숫자 전화가 모두 같으면 연결", () =>
    assert.equal(matchOrder(order, [reg]).registration_id, "a"));
  it("이름만 같으면 확인 필요", () =>
    assert.equal(
      matchOrder({ ...order, manager_phone: "01099999999" }, [reg]).match_status,
      "review",
    ));
  it("번호만 같으면 확인 필요", () =>
    assert.equal(
      matchOrder({ ...order, manager_name: "다른 이름" }, [reg]).match_status,
      "review",
    ));
  it("동일 담당자 접수 두 건은 자동 연결하지 않음", () =>
    assert.equal(matchOrder(order, [reg, { ...reg, id: "b" }]).registration_id, null));
  it("직접 해제는 자동 연결을 막음", () =>
    assert.equal(
      matchOrder(order, [reg], { order_no: "1", pre_registration_id: null, manual: true })
        .registration_id,
      null,
    ));
});
describe("납부 판정", () => {
  it("카드·삼성페이 결제완료 합계 60000 이상만 대상", () =>
    assert.deepEqual(
      autoPaidCandidates(
        [
          { ...order, registration_id: "a" },
          {
            ...order,
            order_no: "2",
            pay_type: "samsungpay",
            total_price: 20000,
            registration_id: "a",
          },
        ],
        [reg],
      ).map((r) => r.id),
      ["a"],
    ));
  it("40000 결제와 60000 회비 차이 표시", () => {
    const s = paymentSummary([order], 60000);
    assert.equal(s.amount, 40000);
    assert.equal(s.difference, true);
    assert.equal(s.eligible, false);
  });
  it("입금·취소·카드 입금대기는 자동 납부 제외", () =>
    assert.equal(
      paymentSummary(
        [
          { ...order, pay_type: "cash" },
          { ...order, status: "CANCEL" },
          { ...order, status: "PAY_WAIT" },
        ],
        40000,
      ).eligible,
      false,
    ));
  it("이미 납부한 접수는 대상 제외", () =>
    assert.deepEqual(
      autoPaidCandidates(
        [{ ...order, total_price: 60000, registration_id: "a" }],
        [{ ...reg, paid: true }],
      ),
      [],
    ));
});
describe("안내 대상 선정", () => {
  it("취소·연결·확인 필요 제외, 연락처 중복 합침", () =>
    assert.equal(
      rosterTargets(
        [
          order,
          { ...order, order_no: "2" },
          { ...order, order_no: "3", status: "CANCEL" },
          { ...order, order_no: "4", registration_id: "a" },
          { ...order, order_no: "5", match_status: "review" },
        ],
        false,
      ).valid.length,
      1,
    ));
  it("010 11자리 이외는 번호 오류", () =>
    assert.equal(
      rosterTargets([{ ...order, manager_phone: "01112345678" }], false).invalid.length,
      1,
    ));
  it("발송 이력 번호는 기본 제외, 포함 선택시 재발송 대상", () => {
    assert.equal(rosterTargets([order], false, ["01012345678"]).valid.length, 0);
    assert.equal(rosterTargets([order], true, ["01012345678"]).valid.length, 1);
  });
});
