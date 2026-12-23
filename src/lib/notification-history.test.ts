import assert from "node:assert/strict";
import test from "node:test";
import {
  checkinHistoryWindow, exactNoticeDestination, knownNoticeStatus, maskedNoticeRecipient, noticeHistoryInput, noticeHistoryOutput, noticeHistoryTypes,
  pageNoticeRows, type NoticeHistoryRow,
} from "./notification-history";

const records: NoticeHistoryRow[] = noticeHistoryTypes.map((type, i) => ({
  id: "log:" + i, type, source: i === 2 ? "unknown" : i % 2 ? "mobile" : "web",
  occurredAt: "2027-01-11T01:00:00.000Z", churchName: "시험 교회", recipientMasked: null,
  status: "accepted",
}));

test("all five notification categories separately", () => {
  assert.equal(pageNoticeRows(records, {}).items.length, 5);
  for (const type of noticeHistoryTypes)
    assert.deepEqual(pageNoticeRows(records, { type }).items.map((r) => r.type), [type]);
});
test("same timestamp pages never repeat or omit records", () => {
  const first = pageNoticeRows(records, {}, 2);
  const second = pageNoticeRows(records, { cursor: first.nextCursor! }, 2);
  const third = pageNoticeRows(records, { cursor: second.nextCursor! }, 2);
  assert.equal(third.nextCursor, null);
  assert.deepEqual([...first.items, ...second.items, ...third.items].map((x) => x.id), ["log:4", "log:3", "log:2", "log:1", "log:0"]);
  assert.equal(noticeHistoryInput.safeParse({ cursor: first.nextCursor }).success, true);
});
test("source filter never guesses legacy origin", () => {
  assert.equal(pageNoticeRows(records, { source: "unknown" }).items[0]?.id, "log:2");
  assert.equal(pageNoticeRows(records, { source: "mobile" }).items.length, 2);
});
test("acceptance is not delivery; only last four digits are exposed", () => {
  assert.equal(knownNoticeStatus("2000"), "accepted");
  assert.equal(knownNoticeStatus("sent"), "accepted");
  assert.equal(knownNoticeStatus("4000"), "delivered");
  assert.equal(knownNoticeStatus("3001"), "failed");
  assert.equal(knownNoticeStatus("sending"), "unknown");
  assert.equal(maskedNoticeRecipient("010-0000-1234"), "•••• 1234");
  assert.equal(maskedNoticeRecipient("1234"), null);
});
test("wire types reject arbitrary filters and drop private fields", () => {
  assert.equal(noticeHistoryInput.safeParse({ type: "SMS" }).success, false);
  assert.equal(noticeHistoryInput.safeParse({ seasonId: "different-season" }).success, false);
  assert.equal(noticeHistoryInput.safeParse({ cursor: "manual SQL" }).success, false);
  const page = noticeHistoryOutput.parse({ nextCursor: null, checkinAvailability: "unconfigured",
    items: [{ ...records[0], fullPhone: "01000000000", content: "never expose" }] });
  assert.equal(Object.hasOwn(page.items[0]!, "fullPhone"), false);
  assert.equal(Object.hasOwn(page.items[0]!, "content"), false);
});

test("check-in history starts at midnight of the first camp day in Seoul", () => {
  const start = "2027-01-11", end = "2027-01-14";
  assert.equal(checkinHistoryWindow(start, end, Date.parse("2027-01-10T14:59:59.999Z")).phase, "not_started");
  assert.deepEqual(checkinHistoryWindow(start, end, Date.parse("2027-01-10T15:00:00Z")), {
    phase: "available", start: Date.parse("2027-01-10T15:00:00Z"), end: Date.parse("2027-01-10T15:00:00Z"),
  });
  assert.equal(checkinHistoryWindow(null, end).phase, "unconfigured");
});

test("real recipient requires exact stored provider ID and an ATA message, never unrelated data", () => {
  const entry = { messageId: "idOne", type: "ATA", to: "010-0000-1234", kakaoOptions: { pfId: "camp" } };
  assert.equal(exactNoticeDestination(entry, "idOne", "camp"), "01000001234");
  assert.equal(exactNoticeDestination(entry, "idTwo", "camp"), null);
  assert.equal(exactNoticeDestination({ ...entry, type: "SMS" }, "idOne", "camp"), null);
  assert.equal(exactNoticeDestination(entry, "idOne", "other"), null);
  assert.equal(exactNoticeDestination({ ...entry, to: "010****1234" }, "idOne", "camp"), null);
});
