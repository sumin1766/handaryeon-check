import { expect, test } from "bun:test";

import { parseNames } from "./onsite";

test("names split on spaces, commas and new lines", () => {
  expect(parseNames("김하늘, 이바다\n박산")).toEqual([{ name: "김하늘" }, { name: "이바다" }, { name: "박산" }]);
});

test("brackets become a note and may hold spaces", () => {
  expect(parseNames("홍길동(인솔 교사) 김철수")).toEqual([{ name: "홍길동", note: "인솔 교사" }, { name: "김철수" }]);
});
