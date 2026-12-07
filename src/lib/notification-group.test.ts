import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { notificationGroup, type NotificationGroupReg } from "./solapi-notification";

const r = (id: string, o: Partial<NotificationGroupReg> = {}): NotificationGroupReg => ({
  id, season_id: "s1", church_id: "c1", manager_phone: "010-1234-5678", status: "applied",
  applied_at: `2026-12-0${id.length}T00:00:00Z`, created_at: "2026-12-01T00:00:00Z", ...o,
});

describe("notificationGroup", () => {
  it("1건 교회는 자기 자신만", () => {
    assert.deepEqual(notificationGroup([r("a")], "a"), { representativeId: "a", memberIds: ["a"] });
  });
  it("같은 번호 2건은 1묶음, 대표는 먼저 확정된 접수", () => {
    const regs = [r("bb", { manager_phone: "01012345678" }), r("a")];
    assert.deepEqual(notificationGroup(regs, "bb"), { representativeId: "a", memberIds: ["a", "bb"] });
  });
  it("다른 번호 2건은 각각", () => {
    const regs = [r("a"), r("bb", { manager_phone: "01099998888" })];
    assert.deepEqual(notificationGroup(regs, "bb")?.memberIds, ["bb"]);
  });
  it("다른 시즌은 제외", () => {
    const regs = [r("a", { season_id: "s0" }), r("bb")];
    assert.deepEqual(notificationGroup(regs, "bb"), { representativeId: "bb", memberIds: ["bb"] });
  });
});
