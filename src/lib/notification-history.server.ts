import { type Db, readAll } from "./mobile-api.server";
import { readSolapiConfig, solapiAuthorization } from "./solapi-notification.server";
import {
  checkinHistoryWindow, exactNoticeDestination, knownNoticeStatus, maskedNoticeRecipient, pageNoticeRows,
  type NoticeHistoryInput, type NoticeHistoryPage, type NoticeHistoryRow, type NoticeProviderMessage,
} from "./notification-history";

type Season = { id: string; start_date: string | null; end_date: string | null };
type Attempt = { id: string; status: string; attempted_at: string; message_id: string | null };
type StoredRow = NoticeHistoryRow & { providerId?: string | null };
type ProviderResult = { messageList?: Record<string, NoticeProviderMessage>; nextKey?: string };
const historyName = (value?: string | null) => {
  const s = value?.trim() ?? "";
  return s && s.length <= 80 && !/^\+?[\d ()-]+$/.test(s) && s !== "-" ? s : null;
};
const orderKinds = {
  roster_reminder: "imweb_roster_attempts",
  fee_reminder: "imweb_fee_attempts",
  fee_paid: "imweb_fee_paid_attempts",
} as const;
type OrderKind = keyof typeof orderKinds;
const chunks = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) => ids.slice(i * 90, (i + 1) * 90));

function applicationAttempt(a: Attempt, type: NoticeHistoryRow["type"], rec?: { church_name: string; manager_name: string }): StoredRow {
  return {
    id: `${type}:${a.id}`, type, source: "unknown",
    occurredAt: new Date(a.attempted_at).toISOString(), churchName: historyName(rec?.church_name),
    managerName: historyName(rec?.manager_name), providerId: a.message_id,
    // A current order phone may not be the number used for an earlier send.
    recipientMasked: null, status: knownNoticeStatus(a.status),
  };
}

async function orderAttempts(db: Db, seasonId: string, types: OrderKind[]) {
  const orders = await readAll<{ order_no: string; church_name: string; manager_name: string }>((f, t) =>
    db.from("imweb_orders").select("order_no,church_name,manager_name").eq("season_id", seasonId)
      .order("order_no").range(f, t));
  const church = new Map(orders.map((o) => [o.order_no, o]));
  const rows = await Promise.all(types.map(async (kind) => {
    const logs = await readAll<Attempt & { order_no: string; message_id: string | null }>((f, t) =>
      db.from(orderKinds[kind]).select("id,order_no,attempted_at,status,message_id")
        .eq("season_id", seasonId).neq("status", "unsent").order("id").range(f, t));
    const byMessage = new Map<string, { row: StoredRow; churches: Set<string>; managers: Set<string> }>();
    for (const attempt of logs) {
      const row = applicationAttempt(attempt, kind, church.get(attempt.order_no));
      const key = attempt.message_id ? "provider:" + attempt.message_id : row.id;
      const group = byMessage.get(key) ?? { row, churches: new Set<string>(), managers: new Set<string>() };
      if (row.churchName) group.churches.add(row.churchName);
      if (row.managerName) group.managers.add(row.managerName);
      byMessage.set(key, group);
    }
    return [...byMessage.values()].map(({ row, churches, managers }) => ({
      ...row,
      managerName: managers.size === 1 ? [...managers][0] : null,
      churchName: [...churches].sort((a, b) => a.localeCompare(b, "ko")).join(" · ") || null,
    }));
  }));
  return rows.flat();
}

async function confirmationAttempts(db: Db, seasonId: string) {
  const registrations = await readAll<{ id: string; church_name: string; manager_name: string }>((f, t) =>
    db.from("pre_registrations").select("id,church_name,manager_name").eq("season_id", seasonId).order("id").range(f, t));
  const church = new Map(registrations.map((r) => [r.id, r]));
  const rows: StoredRow[] = [];
  for (const chunk of chunks([...church.keys()])) {
    const logs = await readAll<Attempt & { pre_registration_id: string }>((f, t) =>
      db.from("pre_registration_notification_attempts")
        .select("id,pre_registration_id,attempted_at,status,message_id")
        .in("pre_registration_id", chunk).neq("status", "unsent").order("id").range(f, t));
    rows.push(...logs.map((a) => applicationAttempt(a, "registration_confirmed", church.get(a.pre_registration_id))));
  }
  return rows;
}

export function mapCheckinProvider(
  messages: NoticeProviderMessage[], template: string, profile: string, from: number, to: number,
): NoticeHistoryRow[] {
  return messages.flatMap((m) => {
    const time = Date.parse(m?.dateCreated ?? "");
    if (m?.type !== "ATA" || !m.messageId || !/^[a-z\d_-]{1,100}$/i.test(m.messageId) ||
        !Number.isFinite(time) || time < from || time > to ||
        m.kakaoOptions?.pfId !== profile || m.kakaoOptions?.templateId !== template) return [];
    return [{
      id: `checkin_notice:${m.messageId}`, type: "checkin_notice", source: "unknown",
      occurredAt: new Date(time).toISOString(), churchName: historyName(m.kakaoOptions?.variables?.["#{교회명}"]),
      managerName: historyName(m.kakaoOptions?.variables?.["#{담당자명}"]),
      recipientPhone: exactNoticeDestination(m, m.messageId, profile),
      recipientMasked: maskedNoticeRecipient(m.to), status: knownNoticeStatus(m.statusCode ?? ""),
    }];
  });
}

const CHECKIN_TEMPLATE_NAME = "캠프 당일 체크인 안내";
type ProviderState = { items: NoticeHistoryRow[]; availability: NoticeHistoryPage["checkinAvailability"] };
// Restrict provider results to the known template, channel, ATA type and camp dates.
// Never return or persist message content, URLs, template variables, or full phone numbers outside the authorized administrator response.
async function checkinAttempts(season: Season): Promise<ProviderState> {
  const window = checkinHistoryWindow(season.start_date, season.end_date);
  // These notices are sent on camp day. Do not call the provider ahead of it.
  if (window.phase !== "available") return { items: [], availability: window.phase };
  const { start, end } = window;
  const config = readSolapiConfig();
  const configured = process.env["SOLAPI_TEMPLATE_ID_CHECKIN"]?.trim();
  if (!config.apiKey || !config.apiSecret || !config.pfId)
    return { items: [], availability: "unconfigured" };
  const fetchReadOnly = async (url: URL) => {
    const res = await fetch(url, {
      method: "GET", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: await solapiAuthorization(config) },
    });
    if (!res.ok) {
      // Only the HTTP status is recorded; never include URL, request headers, or response body.
      console.warn("Check-in notice history: Solapi read returned", res.status);
      throw new Error("Provider history unavailable");
    }
    return res.json();
  };
  try {
    let template = configured;
    if (!template) {
      const url = new URL("https://api.solapi.com/kakao/v2/templates");
      url.searchParams.set("channelId", config.pfId);
      url.searchParams.set("limit", "20");
      const body = await fetchReadOnly(url) as { templateList?: Array<{ templateId: string; name: string; channelId?: string }>; nextKey?: string };
      const candidates = Array.isArray(body.templateList) ? body.templateList.filter((t) =>
        t.name?.trim() === CHECKIN_TEMPLATE_NAME && t.channelId === config.pfId) : [];
      // Do not infer a match from similar names (confirmation may also mention QR check-in).
      if (body.nextKey || candidates.length !== 1) return { items: [], availability: "unconfigured" };
      template = candidates[0]?.templateId;
    }
    if (!template || !/^[a-z\d_-]{1,100}$/i.test(template)) return { items: [], availability: "unconfigured" };
    const url = new URL("https://api.solapi.com/messages/v4/list");
    url.searchParams.set("limit", "100");
    url.searchParams.set("startDate", new Date(start).toISOString());
    url.searchParams.set("endDate", new Date(end).toISOString());
    url.searchParams.set("criteria", "kakaoTemplateId,type");
    url.searchParams.set("cond", "eq,eq");
    url.searchParams.set("value", template + ",ATA");
    const rows = new Map<string, NoticeHistoryRow>();
    for (let n = 0; n < 30; n++) {
      const body = await fetchReadOnly(url) as ProviderResult;
      if (!body.messageList || Array.isArray(body.messageList) || typeof body.messageList !== "object")
        throw new Error("Invalid provider response");
      for (const row of mapCheckinProvider(Object.values(body.messageList), template, config.pfId, start, end)) rows.set(row.id, row);
      if (!body.nextKey) return { items: [...rows.values()], availability: "available" };
      if (body.nextKey === url.searchParams.get("startKey")) break;
      url.searchParams.set("startKey", body.nextKey);
    }
    return { items: [...rows.values()], availability: "unavailable" };
  } catch {
    return { items: [], availability: "unavailable" };
  }
}

const PROVIDER_ID = /^[a-z\d_-]{1,100}$/i;
function providerName(message: NoticeProviderMessage | undefined, key: string) {
  return historyName(message?.kakaoOptions?.variables?.[key]);
}

// Exact message IDs come only from server-side camp logs. No caller can supply
// arbitrary IDs. Read only the messages on the requested admin page.
async function hydrateRecipients(items: StoredRow[]) {
  const ids = [...new Set(items.flatMap((item) => item.providerId && PROVIDER_ID.test(item.providerId) ? [item.providerId] : []))];
  const byId = new Map<string, NoticeProviderMessage>();
  if (!ids.length) return { byId, partial: false, profile: "", issue: undefined };
  const config = readSolapiConfig();
  if (!config.apiKey || !config.apiSecret || !config.pfId) return { byId, partial: true, profile: "", issue: "access" as const };
  const issues = new Set<NonNullable<NoticeHistoryPage["recipientLookupIssue"]>>();
  await Promise.all(Array.from({ length: Math.ceil(ids.length / 20) }, (_, i) => ids.slice(i * 20, (i + 1) * 20))
    .map(async (batch) => {
      try {
        const url = new URL("https://api.solapi.com/messages/v4/list");
        if (batch.length === 1) {
          url.searchParams.set("criteria", "messageId");
          url.searchParams.set("cond", "eq");
          url.searchParams.set("value", batch[0]!);
        } else {
          url.searchParams.set("messageIds", JSON.stringify(batch));
        }
        url.searchParams.set("limit", String(batch.length));
        const res = await fetch(url, {
          method: "GET", redirect: "error", signal: AbortSignal.timeout(6500),
          headers: { Authorization: await solapiAuthorization(config) },
        });
        if (!res.ok) {
          console.warn("Notice history: Solapi message read returned", res.status);
          issues.add(res.status === 401 || res.status === 403 ? "access" : "service");
          return;
        }
        const body = await res.json() as ProviderResult;
        if (!body.messageList || Array.isArray(body.messageList) || typeof body.messageList !== "object") {
          issues.add("service");
          return;
        }
        const requested = new Set(batch);
        for (const [key, record] of Object.entries(body.messageList)) {
          const id = record?.messageId ?? key;
          const message = { ...record, messageId: id };
          if (requested.has(id) && exactNoticeDestination(message, id, config.pfId)) byId.set(id, message);
        }
        if (!batch.every((id) => byId.has(id))) issues.add("no_match");
      } catch {
        issues.add("service");
      }
    }));
  const issue: NoticeHistoryPage["recipientLookupIssue"] = issues.has("access") ? "access" : issues.has("service") ? "service" : issues.has("no_match") ? "no_match" : undefined;
  return { byId, partial: Boolean(issue), profile: config.pfId, issue };
}

export async function readNoticeHistory(db: Db, season: Season, input: NoticeHistoryInput): Promise<NoticeHistoryPage> {
  const all = !input.type || input.type === "all";
  const orderTypes = (Object.keys(orderKinds) as OrderKind[]).filter((t) => all || t === input.type);
  const provider = all || input.type === "checkin_notice"
    ? checkinAttempts(season) : Promise.resolve({ items: [], availability: "available" } as ProviderState);
  const [orders, registrations, checkin] = await Promise.all([
    orderTypes.length ? orderAttempts(db, season.id, orderTypes) : [],
    all || input.type === "registration_confirmed" ? confirmationAttempts(db, season.id) : [],
    provider,
  ]);
  const page = pageNoticeRows<StoredRow>([...orders, ...registrations, ...checkin.items], input);
  const lookup = await hydrateRecipients(page.items);
  return {
    nextCursor: page.nextCursor,
    checkinAvailability: checkin.availability,
    recipientLookupPartial: lookup.partial,
    recipientLookupIssue: lookup.issue,
    items: page.items.map(({ providerId, ...row }) => {
      const message = providerId ? lookup.byId.get(providerId) : undefined;
      if (!message || !providerId) return row;
      const phone = exactNoticeDestination(message, providerId, lookup.profile);
      const confirmedStatus = knownNoticeStatus(String(message.statusCode ?? ""));
      return {
        ...row,
        managerName: providerName(message, "#{담당자명}") ?? row.managerName,
        recipientPhone: phone,
        recipientMasked: maskedNoticeRecipient(phone),
        status: confirmedStatus === "unknown" ? row.status : confirmedStatus,
      };
    }),
  };
}
