import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { churchFeeTotal } from "./church-fee";
import { sumCategoryFees } from "./member-categories";

const fees = {};
const A = ["male_student", "female_student"];
const B = ["male_adult"];
const one = (c: string[]) => sumCategoryFees(c, fees, 20000);

describe("churchFeeTotal", () => {
  it("접수 1건이면 기존 계산과 같다", () => assert.equal(churchFeeTotal([A], fees, 20000), one(A)));
  it("접수 2건이면 합산한다", () => assert.equal(churchFeeTotal([A, B], fees, 20000), one(A) + one(B)));
  it("1건 삭제 시 남은 접수만, 복구 시 원래 합계", () => {
    assert.equal(churchFeeTotal([A], fees, 20000), one(A));
    assert.equal(churchFeeTotal([A, B], fees, 20000), one(A) + one(B));
  });
});
