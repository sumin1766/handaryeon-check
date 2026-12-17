import { expect, test } from "bun:test";

import { type EditRow, newEditRow, rosterChanges } from "./roster-edit";

const row = (over: Partial<EditRow>): EditRow => ({
  key: "a", id: "a", name: "홍길동", phone: "", category: "male_adult", lodgingType: "church", memo: "", removed: false, ...over,
});

test("only changed, removed and named new rows are sent", () => {
  const original = [row({}), row({ key: "b", id: "b", name: "김영희" }), row({ key: "c", id: "c", name: "이철수" })];
  const edited = [
    original[0]!,
    { ...original[1]!, lodgingType: "none" as const },
    { ...original[2]!, removed: true },
    { ...newEditRow(), name: " 박새롬 " },
    newEditRow(),
  ];
  const c = rosterChanges(original, edited);
  expect(c.updates.map((u) => u.id)).toEqual(["b"]);
  expect(c.removes).toEqual(["c"]);
  expect(c.adds.map((a) => a.name)).toEqual(["박새롬"]);
  expect(c.count).toBe(3);
});

test("an existing attendee with an emptied name blocks the save", () => {
  const original = [row({})];
  expect(rosterChanges(original, [{ ...original[0]!, name: " " }]).unnamed).toBe(true);
  expect(rosterChanges(original, [{ ...original[0]!, name: " ", removed: true }]).unnamed).toBe(false);
});
