import type { AndroidSymbol, SFSymbol } from "expo-symbols";

import type { IntakeMode } from "./session";

export type AppTab = {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
  web: AndroidSymbol;
};

/**
 * The five tabs, shared by the phone and Quick view layouts.
 * The fourth tab's name and icon follow the admin's "행사 기간" switch, so staff see what will open.
 */
export function appTabs(intake: IntakeMode): AppTab[] {
  return [
    { name: "index", title: "대시보드", sf: { default: "chart.bar", selected: "chart.bar.fill" }, md: "bar_chart", web: "bar_chart" },
    { name: "roster", title: "명단", sf: { default: "person.3", selected: "person.3.fill" }, md: "groups", web: "groups" },
    { name: "checkin", title: "QR체크인", sf: { default: "qrcode.viewfinder", selected: "qrcode.viewfinder" }, md: "qr_code_scanner", web: "qr_code_scanner" },
    intake === "onsite"
      ? { name: "intake", title: "현장접수", sf: { default: "person.badge.plus", selected: "person.fill.badge.plus" }, md: "person_add", web: "person_add" }
      : { name: "intake", title: "사전접수", sf: { default: "doc.text", selected: "doc.text.fill" }, md: "description", web: "description" },
    { name: "more", title: "더보기", sf: { default: "ellipsis.circle", selected: "ellipsis.circle.fill" }, md: "more_horiz", web: "more_horiz" },
  ];
}
