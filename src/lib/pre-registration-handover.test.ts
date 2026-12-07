import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { managerChanged, normalizeHandover } from "./pre-registration-handover";

describe("normalizeHandover", () => {
  it("연락처는 숫자만 저장하고 빈 값을 허용한다", () => {
    assert.deepEqual(normalizeHandover({ name: " 김목사 ", phone: "010-1234-5678", memo: "" }),
      { original_manager_name: "김목사", original_manager_phone: "01012345678", memo: null });
    assert.equal(normalizeHandover({ name: "", phone: "", memo: "" }).original_manager_phone, null);
  });
  it("010 11자리가 아니거나 메모가 500자를 넘으면 거부한다", () => {
    assert.throws(() => normalizeHandover({ name: "", phone: "02-123-4567", memo: "" }));
    assert.throws(() => normalizeHandover({ name: "", phone: "", memo: "가".repeat(501) }));
  });
});

describe("managerChanged", () => {
  it("이름 또는 연락처가 바뀔 때만 참", () => {
    const a = { manager_name: "A", manager_phone: "01011112222" };
    assert.equal(managerChanged(a, { ...a }), false);
    assert.equal(managerChanged(a, { ...a, manager_phone: "01033334444" }), true);
  });
});
