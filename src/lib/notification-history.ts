import { z } from "zod/v4";

export const noticeHistoryTypes = [
  "registration_confirmed", "roster_reminder", "checkin_notice", "fee_reminder", "fee_paid",
] as const;
export const noticeHistoryLabels = {
  registration_confirmed: "사전접수 확정",
  roster_reminder: "명단 제출 안내",
  checkin_notice: "캠프 당일 체크인 안내",
  fee_reminder: "회비 납부 안내",
  fee_paid: "회비 납부 완료 안내",
} as const;
export const noticeHistoryInput = z.object({
  seasonId: z.uuid().optional(),
  type: z.enum(["all", ...noticeHistoryTypes]).optional(),
  source: z.enum(["all", "web", "mobile", "unknown"]).optional(),
  cursor: z.string().max(240).regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\|[a-z0-9:_-]+$/i).optional(),
}).strict();
export const noticeHistoryRow = z.object({
  id: z.string(),
  type: z.enum(noticeHistoryTypes),
  source: z.enum(["web", "mobile", "unknown"]),
  occurredAt: z.string(),
  churchName: z.string().nullable(),
  recipientMasked: z.string().nullable(),
  managerName: z.string().nullable().optional(),
  recipientPhone: z.string().nullable().optional(),
  status: z.enum(["accepted", "delivered", "failed", "unknown"]),
});
export const noticeHistoryOutput = z.object({
  items: z.array(noticeHistoryRow),
  nextCursor: z.string().nullable(),
  checkinAvailability: z.enum(["available", "not_started", "unconfigured", "unavailable"]),
  recipientLookupPartial: z.boolean().optional(),
  recipientLookupIssue: z.enum(["access", "service", "no_match"]).optional(),
});
export type NoticeHistoryInput = z.infer<typeof noticeHistoryInput>;
export type NoticeHistoryRow = z.infer<typeof noticeHistoryRow>;
export type NoticeHistoryPage = z.infer<typeof noticeHistoryOutput>;
export type NoticeHistoryType = NoticeHistoryRow["type"];

export function knownNoticeStatus(status: string): NoticeHistoryRow["status"] {
  if (status === "4000") return "delivered";
  if (status === "sent" || status === "2000") return "accepted";
  if (status === "failed" || /^[123][0-9]{3}$/.test(status)) return "failed";
  return "unknown";
}

export function maskedNoticeRecipient(value: unknown) {
  const digits = typeof value === "string" ? value.replace(/\D/g, "") : "";
  return digits.length >= 10 && digits.length <= 13 ? `•••• ${digits.slice(-4)}` : null;
}

const cursorFor = (row: NoticeHistoryRow) => `${row.occurredAt}|${row.id}`;
export function pageNoticeRows<T extends NoticeHistoryRow>(rows: T[], input: NoticeHistoryInput, pageSize = 50) {
  const selected = rows
    .filter((r) => !input.type || input.type === "all" || r.type === input.type)
    .filter((r) => !input.source || input.source === "all" || r.source === input.source)
    .filter((r) => !input.cursor || cursorFor(r) < input.cursor)
    .sort((a, b) => cursorFor(a) > cursorFor(b) ? -1 : cursorFor(a) < cursorFor(b) ? 1 : 0);
  const items = selected.slice(0, pageSize);
  return { items, nextCursor: selected.length > pageSize ? cursorFor(items[items.length - 1]!) : null };
}

export function checkinHistoryWindow(startDate: string | null, endDate: string | null, now = Date.now()) {
  if (!startDate || !endDate) return { phase: "unconfigured" } as const;
  const start = Date.parse(startDate + "T00:00:00+09:00");
  const end = Date.parse(endDate + "T23:59:59.999+09:00");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end)
    return { phase: "unconfigured" } as const;
  if (now < start) return { phase: "not_started" } as const;
  return { phase: "available", start, end: Math.min(end, now) } as const;
}

export type NoticeProviderMessage = {
  messageId?: string;
  type?: string;
  to?: string;
  statusCode?: string;
  dateCreated?: string;
  kakaoOptions?: { pfId?: string; templateId?: string; variables?: Record<string, string> };
};
/** Match the actual ATA record, never an SMS fallback or a current contact field. */
export function exactNoticeDestination(message: NoticeProviderMessage | undefined, requestedId: string, profile: string) {
  if (!message || message.messageId !== requestedId || message.type !== "ATA") return null;
  if (message.kakaoOptions?.pfId && message.kakaoOptions.pfId !== profile) return null;
  if (typeof message.to !== "string" || !/^\+?[0-9 ()-]+$/.test(message.to.trim())) return null;
  const phone = message.to.trim().replace(/[ ()-]/g, "");
  return /^\+?\d{7,15}$/.test(phone) ? phone : null;
}
