import { tableWorkbook } from "./order-table";
export const reports = {
  roster: {
    title: "교회별 명단",
    headers: ["교회명", "교단명", "주소", "담당자 연락처", "숙박 인원", "비숙박 인원", "전체 인원"],
    widths: [28, 18, 26, 36, 14, 16, 14],
    numeric: 4,
  },
  rooms: {
    title: "숙소별 배치",
    headers: ["숙소", "건물", "층", "성별", "교회", "남", "여", "인원"],
    widths: [22, 22, 12, 10, 28, 10, 10, 10],
    numeric: 5,
  },
  places: {
    title: "공간 통합 리포트",
    headers: ["구분", "이름", "용도 / 세부", "비고"],
    widths: [12, 24, 34, 40],
    numeric: 4,
  },
};
export type Report = keyof typeof reports;
export function reportFile(kind: Report, rows: string[][]) {
  const { headers, title, widths, numeric } = reports[kind];
  return tableWorkbook(
    [headers, ...rows.map((row) => row.map((value, i) => (i >= numeric ? Number(value) : value)))],
    title,
    widths,
  );
}
