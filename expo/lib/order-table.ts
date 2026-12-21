import type { ListHomepageOrdersOutput } from "./api.gen";
import { matches, phone } from "./format";
import { strToU8, zipSync } from "fflate";

export type Order = ListHomepageOrdersOutput["orders"][number];
export type Group = "lodging" | "nonlodging" | "unpaid" | "cancelled";
export type Filters = {
  group: Group | null;
  query: string;
  missing: boolean;
  hideCancelled: boolean;
  payment: "all" | "card" | "cash";
  sort: "recent" | "name" | "status";
};
export const defaults: Filters = {
  group: null,
  query: "",
  missing: false,
  hideCancelled: false,
  payment: "all",
  sort: "recent",
};
export const missingOrder = (o: Order) =>
  o.group !== "cancelled" && (o.missing ?? o.match === "missing");
const stay = (o: Order) =>
  o.lodging ?? (o.group === "lodging" ? "숙박" : o.group === "nonlodging" ? "비숙박" : "");
export function filteredOrders(rows: Order[], f: Filters) {
  return rows
    .filter((o) => {
      if (
        f.group === "cancelled"
          ? o.group !== "cancelled"
          : o.group === "cancelled" && (f.hideCancelled || f.group)
      )
        return false;
      if (f.group === "unpaid" && !o.unpaid) return false;
      if (
        (f.group === "lodging" || f.group === "nonlodging") &&
        o.group !== f.group &&
        stay(o) !== "숙박·비숙박"
      )
        return false;
      if (f.missing && !missingOrder(o)) return false;
      if (f.payment === "card" && !["card", "samsungpay"].includes(o.payType ?? "")) return false;
      if (f.payment === "cash" && o.payType !== "cash") return false;
      return matches(
        f.query,
        o.churchName,
        o.denomination,
        o.managerName,
        o.managerPhone,
        phone(o.managerPhone),
        o.orderNo,
        o.region,
      );
    })
    .sort((a, b) =>
      f.sort === "name"
        ? a.churchName.localeCompare(b.churchName, "ko")
        : f.sort === "status"
          ? a.match.localeCompare(b.match)
          : b.orderTime.localeCompare(a.orderTime),
    );
}
export const kst = (iso?: string | null) =>
  !iso || !Number.isFinite(Date.parse(iso))
    ? ""
    : new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
const headers = [
  "번호",
  "교회이름",
  "교단",
  "지역",
  "담당자이름",
  "전화번호",
  "신청숫자",
  "회비납부여부",
  "결제금액",
  "결제수단",
  "결제시각",
  "주문시각",
  "명단 제출 상태",
  "명단 안내 발송 시각",
  "주문번호",
  "참고사항",
  "숙박 구분",
  "회비 안내 발송 시각",
];
const types: Record<string, string> = {
  card: "신용카드",
  samsungpay: "삼성페이",
  cash: "무통장입금",
};
export function orderTable(rows: Order[]) {
  return [
    headers,
    ...rows.map((o, i) => [
      i + 1,
      o.churchName,
      o.denomination ?? "",
      o.region ?? "",
      o.managerName,
      phone(o.managerPhone),
      o.quantity,
      o.payment === "카드결제"
        ? "카드결제 완료"
        : o.payment === "입금완료"
          ? "입금 완료"
          : o.payment,
      o.totalPrice,
      types[o.payType ?? ""] ?? o.payType ?? "",
      kst(o.paymentTime),
      kst(o.orderTime),
      o.match === "linked" ? "명단 제출됨" : o.match === "review" ? "확인 필요" : "명단 미제출",
      kst(o.rosterSentAt),
      o.orderNo,
      "",
      stay(o),
      kst(o.feeSentAt),
    ]),
  ];
}
type Cell = string | number;
const clean = (v: Cell) => String(v).replace(/[\u0000-\u001f\u007f]/g, " ");
const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function clipboardTable(rows: Order[], csv = false) {
  const data = orderTable(rows).map((row) =>
    row.map((v, j) => {
      const s = clean(v);
      return typeof v === "string" && (/^\s*[=+@-]/.test(s) || (j === 14 && /^\d+$/.test(s)))
        ? "'" + s
        : s;
    }),
  );
  const plain = data
    .map((row) =>
      row.map((s) => (csv ? '"' + s.replace(/"/g, '""') + '"' : s)).join(csv ? "," : "\t"),
    )
    .join("\r\n");
  const html =
    '<html><head><meta charset="utf-8"></head><body><table style="border-collapse:collapse">' +
    data
      .map(
        (row, i) =>
          "<tr>" +
          row
            .map(
              (v, j) =>
                '<td style="border:1px solid #ddd6ef;padding:6px;' +
                (!i
                  ? "background-color:#513b8d;color:white;font-weight:bold;"
                  : i % 2 === 0
                    ? "background-color:#f6f3ff;"
                    : "") +
                (j === 8 || j === 6 ? "text-align:right;" : "") +
                '">' +
                escapeXml(v) +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table></body></html>";
  return { plain, html };
}
export function workbook(rows: Order[]) {
  return tableWorkbook(
    orderTable(rows),
    "홈페이지 신청",
    [8, 26, 18, 22, 16, 19, 12, 18, 16, 17, 24, 24, 18, 25, 30, 20, 16, 25],
    8,
  );
}
export function tableWorkbook(grid: Cell[][], title: string, widths: number[], amount = -1) {
  if (!widths.length || widths.length > 26 || grid.some((row) => row.length !== widths.length))
    throw Error("표 열 수 오류");
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s);
  const links = (types: string[], targets: string[]) =>
    xml(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        types
          .map(
            (t, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${t}" Target="${targets[i]}"/>`,
          )
          .join("") +
        "</Relationships>",
    );
  const cells = grid
    .map(
      (row, i) =>
        `<row r="${i + 1}" ht="${i ? 21 : 27}" customHeight="1">` +
        row
          .map((v, j) => {
            const ref = String.fromCharCode(65 + j) + (i + 1),
              style = i === 0 ? 1 : (i % 2 ? 2 : 4) + (j === amount ? 1 : 0);
            return (
              `<c r="${ref}" s="${style}" ` +
              (typeof v === "number"
                ? `t="n"><v>${v}</v>`
                : `t="inlineStr"><is><t xml:space="preserve">${escapeXml(clean(v))}</t></is>`) +
              "</c>"
            );
          })
          .join("") +
        "</row>",
    )
    .join("");

  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");
  const styles = [
    [0, 0, 0],
    [1, 2, 0],
    [0, 0, 0],
    [0, 0, 3],
    [0, 3, 0],
    [0, 3, 3],
  ]
    .map(
      ([font, fill, num]) =>
        `<xf fontId="${font}" fillId="${fill}" numFmtId="${num}" borderId="0" xfId="0" applyFill="1" applyFont="1" applyNumberFormat="1"/>`,
    )
    .join("");
  return zipSync(
    {
      "[Content_Types].xml": xml(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          ["workbook", "styles", "worksheets/sheet1"]
            .map(
              (p, i) =>
                `<Override PartName="/xl/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${["sheet.main", "styles", "worksheet"][i]}+xml"/>`,
            )
            .join("") +
          "</Types>",
      ),
      "_rels/.rels": links(["officeDocument"], ["xl/workbook.xml"]),
      "xl/workbook.xml": xml(
        `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${escapeXml(title)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
      "xl/_rels/workbook.xml.rels": links(
        ["worksheet", "styles"],
        ["worksheets/sheet1.xml", "styles.xml"],
      ),
      "xl/styles.xml": xml(
        `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF513B8D"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF6F3FF"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${styles}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
      ),
      "xl/worksheets/sheet1.xml": xml(
        `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${cells}</sheetData><autoFilter ref="A1:${String.fromCharCode(64 + widths.length)}${grid.length}"/></worksheet>`,
      ),
    },
    { level: 1 },
  );
}
