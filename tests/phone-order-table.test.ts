import { test, expect } from "bun:test";
import ExcelJS from "exceljs";
import {
  filteredOrders,
  defaults,
  clipboardTable,
  workbook,
  orderTable,
  type Order,
} from "../expo/lib/order-table";
const a: Order = {
  orderNo: "123456789012345678901",
  orderTime: "2026-12-20T16:30:00Z",
  churchName: "테스트,교회",
  region: "경남",
  denomination: "예장",
  managerName: "예시",
  managerPhone: "01000000000",
  quantity: 2,
  totalPrice: 40000,
  unpaid: true,
  match: "missing",
  payment: "입금대기",
  group: "lodging",
  feeNotice: null,
  rosterNotice: null,
  payType: "cash",
};
const b: Order = {
  ...a,
  orderNo: "002",
  churchName: "나",
  payType: "samsungpay",
  unpaid: false,
  match: "linked",
  group: "nonlodging",
};
const c: Order = { ...a, orderNo: "003", group: "cancelled", unpaid: false };
const rows = [a, b, c];
test("missing roster excludes cancelled, ambiguous and linked registrations", () => {
  expect(
    filteredOrders([...rows, { ...a, match: "review" }], { ...defaults, missing: true }),
  ).toEqual([a]);
  expect(filteredOrders(rows, { ...defaults, payment: "card" })).toEqual([b]);
  expect(
    filteredOrders(rows, { ...defaults, hideCancelled: true, payment: "cash", query: "010-0000" }),
  ).toEqual([a]);
  expect(filteredOrders(rows, { ...defaults, group: "unpaid", query: "경남" })).toEqual([a]);
  expect(filteredOrders(rows, { ...defaults, group: "cancelled" })).toEqual([c]);
  expect(filteredOrders(rows, { ...defaults, group: "nonlodging", missing: true })).toHaveLength(0);
});
test("TSV, CSV and rich table escape control characters, formulas and mark-up", () => {
  const bad = { ...a, managerName: '=1+1\t\n<abc>"' };
  const { plain, html } = clipboardTable([bad]);
  expect(plain.split("\n")).toHaveLength(2);
  expect(plain.split("\n")[1]?.split("\t")).toHaveLength(18);
  expect(plain).toContain("'=1+1");
  expect(plain).toContain("010-0000-0000");
  expect(html).toContain("&lt;abc&gt;");
  expect(html).toContain("background-color:");
  expect(clipboardTable([bad], true).plain).toContain('"테스트,교회"');
  expect(orderTable([a])[1]?.[11]).toBe("2026-12-21 01:30:00");
});
test("open exported XLSX with independent reader, check styles and values", async () => {
  const bytes = workbook([a, b, { ...c, churchName: "=2+3" }]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(bytes));
  const ws = book.worksheets[0]!;
  expect(ws.rowCount).toBe(4);
  expect(ws.columnCount).toBe(18);
  expect(ws.getCell("F2").value).toEqual("010-0000-0000");
  expect(ws.getCell("I2").value).toEqual(40000);
  expect(ws.getCell("O2").value).toEqual(a.orderNo);
  expect(ws.getCell("B4").value).toBe("=2+3");
  expect(ws.getCell("A1").font.bold).toBe(true);
  expect(ws.views[0]?.state).toBe("frozen");
  expect(ws.autoFilter).toBe("A1:R4");
});

import { reportFile, reports } from "../expo/lib/report-table";
test("세 보고서의 한글, 숫자, 수식 문자열과 필터 범위 유지", async () => {
  for (const kind of ["roster", "rooms", "places"] as const) {
    const { title, headers, numeric } = reports[kind];
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(
      Buffer.from(reportFile(kind, [headers.map((_, i) => (i >= numeric ? "12" : "=1+2"))])),
    );
    const sheet = book.getWorksheet(title)!;
    expect(sheet.columnCount).toBe(headers.length);
    expect(sheet.getCell("A2").value).toBe("=1+2");
    expect(sheet.getCell(2, headers.length).value).toBe(kind === "places" ? "=1+2" : 12);
    expect(sheet.autoFilter).toBe("A1:" + String.fromCharCode(headers.length + 64) + "2");
  }
});
