import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { DENOMINATIONS, denominationOptions } from "./denominations";

describe("교단 선택", () => {
  test("요청한 23개 교단을 지정 순서로 제공", () => {
    assert.deepEqual(DENOMINATIONS, [
      "예장합동", "예장통합", "예장고신", "예장백석", "예장합신",
      "예장대신", "예장개혁", "예장호헌", "예장합동보수",
      "기장 (한국기독교장로회)", "기감 (기독교대한감리회)",
      "예감 (예수교대한감리회)", "기성 (기독교대한성결교회)",
      "예성 (예수교대한성결교회)", "나성 (대한기독교나사렛성결회)",
      "기침 (기독교한국침례회)", "기하성 (기독교대한하나님의성회)",
      "예하성 (예수교대한하나님의성회)", "복음교회 (기독교대한복음교회)",
      "KAICAM (한국독립교회선교단체연합회)", "WAIC (국제독립교회연합회)",
      "독립교회·초교파", "기타 교단",
    ]);
  });
  test("기존 자유 입력값은 바꾸지 않고 선택 목록에 보존", () => {
    assert.deepEqual(denominationOptions("기존 교단 입력"), ["기존 교단 입력", ...DENOMINATIONS]);
  });
  test("빈 값과 목록 안 값은 항목을 추가하지 않음", () => {
    assert.deepEqual(denominationOptions(""), DENOMINATIONS);
    assert.deepEqual(denominationOptions("예장합동"), DENOMINATIONS);
  });
});