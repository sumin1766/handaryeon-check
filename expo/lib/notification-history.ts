import "./api.gen"; // Initialize the shared mobile session token provider.
import { api } from "./lovable-api";

export const HISTORY_TYPES = [
  { value: "all", label: "전체" },
  { value: "registration_confirmed", label: "사전접수 확정" },
  { value: "roster_reminder", label: "명단 제출 안내" },
  { value: "checkin_notice", label: "캠프 당일 체크인 안내" },
  { value: "fee_reminder", label: "회비 납부 안내" },
  { value: "fee_paid", label: "회비 납부 완료 안내" },
] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number]["value"];
export interface HistoryRecord {
  id: string;
  type: Exclude<HistoryType, "all">;
  churchName: string | null;
  managerName?: string | null;
  recipientPhone?: string | null;
  recipientMasked?: string | null;
  status: "accepted" | "delivered" | "failed" | "unknown";
}
export interface HistoryPage {
  items: HistoryRecord[];
  nextCursor: string | null;
  checkinAvailability?: "available" | "not_started" | "unconfigured" | "unavailable";
}

export function listNotificationHistory(input: {
  seasonId?: string;
  type: HistoryType;
  cursor?: string;
}) {
  const { seasonId, type, cursor } = input;
  const query = {
    seasonId,
    type: type === "all" ? undefined : type,
    cursor,
  };
  return api.get<HistoryPage>(`/api/public/mobile-notification-history?input=${encodeURIComponent(JSON.stringify(query))}`);
}
