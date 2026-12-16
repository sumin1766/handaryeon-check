import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { selfFeeDisplay } from "./self-fee-display";

describe("selfFeeDisplay", () => {
  it("미납 -> 예상 회비 그대로", () => {
    assert.deepEqual(selfFeeDisplay({ paid: false, total: 80000, paidFee: 60000 }), { mode: "unpaid", total: 80000 });
  });
  it("납부 + 추가 없음(차액 0 이하 포함)", () => {
    assert.deepEqual(selfFeeDisplay({ paid: true, total: 60000, paidFee: 60000 }), { mode: "paid", total: 60000 });
    assert.deepEqual(selfFeeDisplay({ paid: true, total: 40000, paidFee: 60000 }), { mode: "paid", total: 40000 });
  });
  it("납부 + 추가 필요 -> 납부 회비 고정, 차액만 표시", () => {
    assert.deepEqual(selfFeeDisplay({ paid: true, total: 80000, paidFee: 60000 }), { mode: "paid_additional", paidFee: 60000, additional: 20000 });
  });
});
