import {splitCampOrder} from "./homepage-stats";
export const ORDER_SYNC_INTERVAL = 60_000;
export type ImwebOrder = {
  order_no: string;
  season_id: string;
  order_time: string;
  status: string;
  pay_type: string;
  registrationPaid?: boolean;
  payment_time: string | null;
  total_price: number;
  prod_no: number[];
  quantity: number;
  church_name: string;
  denomination: string;
  manager_name: string;
  manager_phone: string;
  synced_at: string;
  region?: string | null;
  region_fetched_at?: string | null;
};
export type OrderRegistration = {
  id: string;
  manager_name: string;
  manager_phone: string;
  church_name: string;
  expected_fee: number;
  paid: boolean;
  head_count?: number;
  status?: string;
  match_reason?: string;
  matched_member_name?: string;
};
export type OrderLink = { order_no: string; pre_registration_id: string | null; manual: boolean };
export type HomepageCancellation = "all" | "partial" | null;
export function homepageCancellation(statuses: string[]): HomepageCancellation {
  if (!statuses.length) return null;
  const cancelled = statuses.filter((status) => status === "CANCEL").length;
  return cancelled === statuses.length ? "all" : cancelled > 0 ? "partial" : null;
}
export function homepageCancellationOrderState(orders: Pick<ImwebOrder, "order_no" | "status">[]) {
  return [...orders].sort((a, b) => a.order_no.localeCompare(b.order_no))
    .map((order) => `${order.order_no}:${order.status}`).join(",");
}
export type RosterAttempt = {
  order_no: string;
  attempted_at: string;
  status: string;
  reason: string | null;
  message_id: string | null;
};
export type OrderView = ImwebOrder & {
  registration_id: string | null;
  match_status: "linked" | "missing" | "review";
  candidates: OrderRegistration[];
  notice: RosterAttempt | null;
  fee_notice?: FeeAttempt | null;
  fee_paid_notice?: FeeAttempt | null;
  send_phone_set?: boolean;
  send_override?: { phone: string; name: string | null };
};
export type SendContact = { order_no: string; phone: string; manager_name: string | null };
export const validSendPhone = (value: string) => /^010[0-9]{8}$/.test(value.replace(/[^0-9]/g, ""));
// Send-only contacts replace the phone/name used for roster sending; table, matching and exports keep Imweb values.
export function applySendContacts(rows: OrderView[], contacts: SendContact[]): OrderView[] {
  const map = new Map(contacts.map((c) => [c.order_no, c]));
  return rows.map((o) => {
    const c = map.get(o.order_no);
    if (!c || !validSendPhone(c.phone)) return o;
    const name = c.manager_name?.trim() || null;
    return { ...o, manager_phone: c.phone, manager_name: name ?? o.manager_name,
      send_override: { phone: c.phone, name } };
  });
}
export const digitsOnly = (s: string) => s.replace(/[^0-9]/g, "");
const compactName = (s: string) => s.replace(/\s/g, "");

export function matchOrder(
  order: Pick<ImwebOrder, "manager_name" | "manager_phone">,
  regs: OrderRegistration[],
  link?: OrderLink,
) {
  const name = compactName(order.manager_name),
    phone = digitsOnly(order.manager_phone);
  const candidates = regs.filter(
    (r) =>
      (name && compactName(r.manager_name) === name) ||
      (phone && digitsOnly(r.manager_phone) === phone),
  );
  if (link?.manual) {
    const reg = regs.find((r) => r.id === link.pre_registration_id);
    return {
      registration_id: reg?.id ?? null,
      match_status: reg ? ("linked" as const) : ("missing" as const),
      candidates,
    };
  }
  const exact = candidates.filter(
    (r) =>
      name &&
      phone &&
      compactName(r.manager_name) === name &&
      digitsOnly(r.manager_phone) === phone,
  );
  return {
    registration_id: exact.length === 1 ? (exact[0]?.id ?? null) : null,
    match_status:
      exact.length === 1
        ? ("linked" as const)
        : candidates.length
          ? ("review" as const)
          : ("missing" as const),
    candidates,
  };
}

export function paymentSummary(orders: ImwebOrder[], fee: number) {
  const active = orders.filter((o) => o.status !== "CANCEL");
  const cards = active.filter(
    (o) => ["card", "samsungpay"].includes(o.pay_type) && o.status === "STANDBY",
  );
  const cardAmount = cards.reduce((n, o) => n + o.total_price, 0);
  // PAY_WAIT orders are commitments, never confirmed funds.
  const cashAmount = active
    .filter(o => o.pay_type === "cash" && o.status === "STANDBY")
    .reduce((sum, o) => sum + o.total_price, 0);
  const confirmedAmount = cardAmount + cashAmount;
  const amount = active.reduce((n, o) => n + o.total_price, 0);
  return {
    cardAmount,
    cashAmount,
    confirmedAmount,
    amount,
    difference: amount !== fee,
    latestCardTime:
      cards
        .map((o) => o.payment_time)
        .filter((s): s is string => !!s)
        .sort()
        .at(-1) ?? null,
    cashWaiting: active.some((o) => o.pay_type === "cash" && o.status === "PAY_WAIT"),
    cashPaid: active.some((o) => o.pay_type === "cash" && o.status === "STANDBY"),
    eligible: Number.isSafeInteger(confirmedAmount) && confirmedAmount > 0 && confirmedAmount >= fee,
  };
}
export function autoPaidCandidates(orders: OrderView[], regs: OrderRegistration[]) {
  return regs.filter(
    (r) =>
      !r.paid &&
      paymentSummary(
        orders.filter((o) => o.registration_id === r.id),
        r.expected_fee,
      ).eligible,
  );
}
export function isMissingRoster(o: OrderView) {
  return o.status !== "CANCEL" && !o.registration_id && o.match_status === "missing";
}
export type OrderPaymentFilter = "all" | "card" | "cash";
export type OrderGroupFilter = "lodging" | "nonlodging" | "cancelled" | "unpaid";
export const orderGroupLabels: Record<OrderGroupFilter, string> = {
  lodging: "숙박 교회",
  nonlodging: "비숙박 교회",
  cancelled: "취소 교회",
  unpaid: "회비 미납 교회",
};
export function inOrderGroup(o: ImwebOrder, group: OrderGroupFilter) {
  if (group === "cancelled") return o.status === "CANCEL";
  if (o.status === "CANCEL") return false;
  if (group === "unpaid") return !o.registrationPaid && o.pay_type === "cash" && o.status === "PAY_WAIT";
  return o.prod_no.includes(group === "lodging" ? 15 : 16);
}
export function orderGroupTotals(rows: ImwebOrder[], group: OrderGroupFilter) {
  const hit = rows.filter((o) => inOrderGroup(o, group));
  const valid = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return {
    count: hit.length,
    people: hit.reduce((n,o)=>{
      if(!valid(o.quantity))return n;
      const split=splitCampOrder(o);
      return n+(group==="lodging"?split?.lodging??0:group==="nonlodging"?split?.nonLodging??0:o.quantity);
    },0),
    amount: hit.reduce((n, o) => n + (valid(o.total_price) ? o.total_price : 0), 0),
    missingPeople: hit.filter((o) => !valid(o.quantity)).length,
  };
}
export function filterOrderRows(
  rows: OrderView[],
  filters: {
    query: string;
    missingOnly: boolean;
    payment: OrderPaymentFilter;
    hideCancelled: boolean;
    group?: OrderGroupFilter | null;
  },
) {
  const query = filters.query.toLowerCase().trim();
  return rows.filter(
    (o) =>
      (!filters.missingOnly || isMissingRoster(o)) &&
      (!filters.group || inOrderGroup(o, filters.group)) &&
      (filters.group === "cancelled" || !filters.hideCancelled || o.status !== "CANCEL") &&
      (filters.payment === "all" ||
        (filters.payment === "card"
          ? ["card", "samsungpay"].includes(o.pay_type)
          : o.pay_type === "cash")) &&
      [o.church_name, o.denomination, o.manager_name, o.manager_phone, o.order_no].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
}
export function filterExcelOrderRows(
  rows: OrderView[],
  filters: Parameters<typeof filterOrderRows>[1],
) {
  if (filters.group === "lodging" || filters.group === "nonlodging")
    return filterOrderRows(rows, { ...filters, group: null, hideCancelled: true });
  return filterOrderRows(rows, filters);
}

export const UNPAID_ORDER_SYNC_MAX_AGE_MS = 5 * 60 * 1000;
export function unpaidOrderSyncStatus(syncedAt: string | null, now: number) {
  const age = syncedAt ? now - Date.parse(syncedAt) : NaN;
  const valid = Number.isFinite(age) && age >= 0;
  return {
    needsSync: !valid || age > UNPAID_ORDER_SYNC_MAX_AGE_MS,
    minutesAgo: valid ? Math.floor(age / 60000) : null,
  };
}
export function rosterTargets(
  orders: OrderView[],
  includeSent: boolean,
  sentPhones: string[] = [],
) {
  const groups = new Map<string, OrderView[]>();
  for (const o of orders
    .filter(isMissingRoster)
    .sort(
      (a, b) => a.order_time.localeCompare(b.order_time) || a.order_no.localeCompare(b.order_no),
    )) {
    const phone = digitsOnly(o.manager_phone);
    const group = groups.get(phone) ?? [];
    group.push(o);
    groups.set(phone, group);
  }
  const valid: { phone: string; orders: OrderView[] }[] = [],
    invalid: OrderView[] = [];
  for (const [phone, group] of groups) {
    if (!/^010[0-9]{8}$/.test(phone)) {
      invalid.push(...group);
      continue;
    }
    if (
      !includeSent &&
      (sentPhones.includes(phone) || group.some((o) => o.notice?.status === "sent"))
    )
      continue;
    valid.push({ phone, orders: group });
  }
  return { valid, invalid };
}
export function paymentLabel(o: ImwebOrder) {
  if (o.status === "CANCEL") return "취소";
  if (["card", "samsungpay"].includes(o.pay_type) && o.status === "STANDBY") return "카드결제";
  if (o.pay_type === "cash" && o.status === "PAY_WAIT") return o.registrationPaid ? "사전접수 납부완료" : "입금대기";
  if (o.pay_type === "cash" && o.status === "STANDBY") return "입금완료";
  return "확인 필요";
}

export function selectedRosterTargets(
  orders: OrderView[],
  orderNos: string[],
  includeSent: boolean,
  sentPhones: string[] = [],
) {
  const selected = new Set(orderNos);
  const excluded = { cancelled: 0, linked: 0, invalid: 0, sent: 0, missing: 0 };
  const eligible: OrderView[] = [];
  const found = new Set<string>();
  for (const o of orders) {
    if (!selected.has(o.order_no)) continue;
    found.add(o.order_no);
    if (o.status === "CANCEL") excluded.cancelled++;
    else if (o.registration_id) excluded.linked++;
    else if (!/^010[0-9]{8}$/.test(digitsOnly(o.manager_phone))) excluded.invalid++;
    else if (
      !includeSent &&
      (sentPhones.includes(digitsOnly(o.manager_phone)) || o.notice?.status === "sent")
    )
      excluded.sent++;
    else eligible.push(o);
  }
  excluded.missing = [...selected].filter((id) => !found.has(id)).length;
  // Reuse contact grouping without changing the bulk-send missing-only rule.
  const grouped = rosterTargets(
    eligible.map((o) => ({ ...o, match_status: "missing" as const })),
    true,
  );
  const originals = new Map(eligible.map((o) => [o.order_no, o]));
  return {
    valid: grouped.valid.map((g) => ({
      ...g,
      orders: g.orders.map((o) => originals.get(o.order_no) ?? o),
    })),
    invalid: [] as OrderView[],
    excluded,
    reviewCount: eligible.filter((o) => o.match_status === "review").length,
  };
}

export const orderExportHeaders = [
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
  "안내 발송 시각",
  "주문번호",
  "참고사항",
];
export const orderPhone = (value: string) =>
  digitsOnly(value).replace(/^(010)(\d{4})(\d{4})$/, "$1-$2-$3");
export const orderLodging = (o: ImwebOrder) =>
  o.prod_no.includes(15) && o.prod_no.includes(16)
    ? "숙박·비숙박"
    : o.prod_no.includes(15)
      ? "숙박"
      : "비숙박";
export function orderExportRow(
  o: OrderView,
  index: number,
  time: (v: string) => string,
): (string | number)[] {
  const label = paymentLabel(o);
  return [
    index,
    o.church_name,
    o.denomination,
    o.region ?? "",
    o.manager_name,
    orderPhone(o.manager_phone),
    o.quantity,
    label === "카드결제" ? "카드결제 완료" : label === "입금완료" ? "입금 완료" : label,
    o.total_price,
    ({ card: "신용카드", samsungpay: "삼성페이", cash: "무통장입금" } as Record<string, string>)[
      o.pay_type
    ] ?? o.pay_type,
    o.payment_time ? time(o.payment_time) : "",
    time(o.order_time),
    o.match_status === "linked"
      ? "명단 제출됨"
      : o.match_status === "review"
        ? "확인 필요"
        : "명단 미제출",
    o.notice?.status === "sent" ? time(o.notice.attempted_at) : "",
    o.order_no,
    "",
  ];
}
export function orderClipboardRows(rows: OrderView[], time: (v: string) => string) {
  const safe = (value: string | number) => {
    const text = String(value).replace(/[\t\r\n]/g, " ");
    return /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
  };
  return [
    [...orderExportHeaders, "숙박 구분"],
    ...rows.map((o, i) => [...orderExportRow(o, i + 1, time), orderLodging(o)]),
  ]
    .map((row) => row.map(safe).join("\t"))
    .join("\n");
}

export const maskedOrderPhone = (value: string) => {
  const phone = digitsOnly(value);
  return /^010[0-9]{8}$/.test(phone) ? `010-****-${phone.slice(-4)}` : "";
};
export function validManagerName(value: string) {
  const name = value.trim();
  return name.length > 0 && !/^[\s\d+().-]+$/.test(name);
}
export const displayManagerName = (value: string) => validManagerName(value) ? value.trim() : "(이름 없음)";
export const rosterManagerName = (value: string) => validManagerName(value) ? value.trim() : "담당자";
export type MatchingMember = { pre_registration_id: string; name: string; phone: string | null };
export function indexMembers(members: MatchingMember[]) {
  const byRegistration = new Map<string, MatchingMember[]>();
  for (const m of members) {
    let list = byRegistration.get(m.pre_registration_id);
    if (!list) byRegistration.set(m.pre_registration_id, list = []);
    list.push(m);
  }
  return byRegistration;
}

export function orderLinkCandidates(order: ImwebOrder, regs: OrderRegistration[], members: MatchingMember[] | ReturnType<typeof indexMembers>) {
  const byRegistration = Array.isArray(members) ? indexMembers(members) : members;
  const name = compactName(order.manager_name), phone = digitsOnly(order.manager_phone);
  const church = compactName(order.church_name);
  const ranked = regs.flatMap((reg) => {
    const managerName = !!name && compactName(reg.manager_name) === name;
    const managerPhone = !!phone && digitsOnly(reg.manager_phone) === phone;
    const related = byRegistration.get(reg.id) ?? [];
    const memberRank = (m: MatchingMember) => {
      const n = !!name && compactName(m.name) === name;
      const p = !!phone && digitsOnly(m.phone ?? "") === phone;
      return n && p ? 3 : p ? 4 : n ? 6 : 8;
    };
    const member = related.filter((m) => memberRank(m) < 8).sort((a,b) => memberRank(a)-memberRank(b))[0];
    const similarChurch = !!church && !!compactName(reg.church_name) &&
      (church.includes(compactName(reg.church_name)) || compactName(reg.church_name).includes(church));
    const rank = Math.min(managerName && managerPhone ? 1 : managerPhone ? 2 : managerName ? 5 : 8,
      member ? memberRank(member) : 8, church && compactName(reg.church_name) === church ? 7 : 8);
    if (rank === 8) return [];
    const labels: Record<number, string> = {1:"담당자 이름+연락처 일치",2:"담당자 연락처 일치",3:"명단 참석자 이름+연락처 일치",4:"명단 참석자 연락처 일치",5:"담당자 이름 일치",6:"명단 참석자 이름 일치",7:"교회명 일치"};
    return [{rank, similarChurch, candidate: {...reg, manager_phone: maskedOrderPhone(reg.manager_phone),
      match_reason: labels[rank] ?? "", ...([3,4,6].includes(rank) && member ? {matched_member_name: displayManagerName(member.name)} : {})}}];
  });
  return ranked.sort((a,b) => a.rank-b.rank || ([5,6].includes(a.rank) ? Number(b.similarChurch)-Number(a.similarChurch) : 0) || a.candidate.id.localeCompare(b.candidate.id)).map((r) => r.candidate);
}
export function sortOrderExportRows(rows: OrderView[], group: OrderGroupFilter | null) {
  if (group === "cancelled" || group === "unpaid") return [...rows];
  return [...rows].sort((a,b) => a.order_time.localeCompare(b.order_time) || a.order_no.localeCompare(b.order_no));
}
export type RosterPreviewRow = { order_no: string; church_name: string; manager_name: string; phone: string;
  override?: { phone: string; name: string | null } };
export type RosterExcludedRow = RosterPreviewRow & {
  reason: "cancelled" | "linked" | "invalid" | "sent" | "duplicate" | "review" | "missing";
  sent_at: string | null; merged_church: string | null;
};
export function rosterPreviewLists(rows: OrderView[], valid: {phone: string; orders: OrderView[]}[], includeSent: boolean,
  sentTimes: Record<string,string>, orderNos?: string[]) {
  const safe = (o: OrderView): RosterPreviewRow => ({order_no:o.order_no,church_name:o.church_name,manager_name:displayManagerName(o.manager_name),phone:maskedOrderPhone(o.manager_phone),...(o.send_override?{override:o.send_override}:{})});
  const recipients = valid.flatMap((g) => g.orders[0] ? [safe(g.orders[0])] : []);
  const excludedRows: RosterExcludedRow[] = [];
  const selected = orderNos ? new Set(orderNos) : null;
  for (const o of rows) {
    if (selected && !selected.has(o.order_no)) continue;
    const phone = digitsOnly(o.manager_phone), group = valid.find((g) => g.orders.some((r) => r.order_no===o.order_no));
    if (group?.orders[0]?.order_no === o.order_no) continue;
    const sentAt = sentTimes[phone] ?? (o.notice?.status === "sent" ? o.notice.attempted_at : null);
    const reason = group ? "duplicate" : o.status === "CANCEL" ? "cancelled" : o.registration_id ? "linked" :
      !selected && o.match_status === "review" ? "review" : !/^010[0-9]{8}$/.test(phone) ? "invalid" :
      !includeSent && sentAt !== null ? "sent" : "missing";
    excludedRows.push({...safe(o),reason,sent_at:sentAt,merged_church:group?.orders[0]?.church_name ?? null});
  }
  if (selected) for (const id of selected) if (!rows.some((o) => o.order_no===id))
    excludedRows.push({order_no:id,church_name:"조회 불가 주문",manager_name:"(이름 없음)",phone:"",reason:"missing",sent_at:null,merged_church:null});
  return {recipients, excludedRows, resendCount: includeSent ? valid.filter((g) => !!sentTimes[g.phone] || g.orders.some((o) => o.notice?.status === "sent")).length : 0};
}

// 회비 납부 안내: 대상·제외 사유·변수. 미리보기와 실제 발송이 같은 함수를 쓴다.
export type FeeAttempt = { order_no: string; attempted_at: string; status: string; reason: string | null };
export type FeeExcludeReason = "cancelled" | "paid" | "invalid" | "sent" | "noinfo" | "missing";
export type FeePreviewRow = RosterPreviewRow & { quantity: number; total_price: number };
export type FeeExcludedRow = FeePreviewRow & { reason: FeeExcludeReason; sent_at: string | null; merged_church: null };
export const feeAmountText = (n: number) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const feeVariables = (o: Pick<ImwebOrder, "church_name" | "manager_name" | "quantity" | "total_price">) => ({
  "#{교회명}": o.church_name,
  "#{담당자명}": rosterManagerName(o.manager_name),
  "#{인원}": String(Math.trunc(o.quantity)),
  "#{금액}": feeAmountText(o.total_price),
});
// sentAt: 주문번호 -> 마지막 발송 성공 시각. 주문 건별로 보내며 같은 주문은 한 번만 대상이 된다.
export function feeTargets(rows: OrderView[], includeSent: boolean, sentAt: Record<string, string>, orderNos?: string[]) {
  const selected = orderNos ? new Set(orderNos) : null;
  const positive = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;
  const safe = (o: OrderView): FeePreviewRow => ({ order_no: o.order_no, church_name: o.church_name,
    manager_name: displayManagerName(o.manager_name), phone: maskedOrderPhone(o.manager_phone),
    quantity: positive(o.quantity) ? o.quantity : 0, total_price: positive(o.total_price) ? o.total_price : 0,
    ...(o.send_override ? { override: o.send_override } : {}) });
  const targets: OrderView[] = [], excludedRows: FeeExcludedRow[] = [], seen = new Set<string>();
  let resendCount = 0;
  for (const o of rows) {
    if (seen.has(o.order_no)) continue;
    if (selected ? !selected.has(o.order_no) : !inOrderGroup(o, "unpaid")) continue;
    seen.add(o.order_no);
    const sent = sentAt[o.order_no] ?? null;
    const reason: FeeExcludeReason | null = o.status === "CANCEL" ? "cancelled"
      : !inOrderGroup(o, "unpaid") ? "paid"
      : !positive(o.quantity) || !positive(o.total_price) ? "noinfo"
      : !validSendPhone(o.manager_phone) ? "invalid"
      : sent && !includeSent ? "sent" : null;
    if (reason) excludedRows.push({ ...safe(o), reason, sent_at: sent, merged_church: null });
    else { targets.push(o); if (sent) resendCount++; }
  }
  if (selected) for (const id of selected) if (!seen.has(id))
    excludedRows.push({ order_no: id, church_name: "조회 불가 주문", manager_name: "(이름 없음)", phone: "",
      quantity: 0, total_price: 0, reason: "missing", sent_at: null, merged_church: null });
  return { targets, recipients: targets.map(safe), excludedRows, resendCount };
}

// 회비 납부 완료 안내(입금확인): 선택 발송 전용. 납부 표시(카드결제·입금완료)와 같은 판정을 쓴다.
export type FeePaidExcludeReason = "cancelled" | "unpaid" | "invalid" | "sent" | "noinfo" | "missing";
export type FeePaidExcludedRow = FeePreviewRow & { reason: FeePaidExcludeReason; sent_at: string | null; merged_church: null };
export const orderPaymentConfirmed = (o: Pick<ImwebOrder, "status" | "pay_type">) =>
  o.status === "STANDBY" && ["card", "samsungpay", "cash"].includes(o.pay_type);
export const feePaidVariables = feeVariables;
export function feePaidTargets(rows: OrderView[], includeSent: boolean, sentAt: Record<string, string>, orderNos: string[]) {
  const selected = new Set(orderNos);
  const positive = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n > 0;
  const safe = (o: OrderView): FeePreviewRow => ({ order_no: o.order_no, church_name: o.church_name,
    manager_name: displayManagerName(o.manager_name), phone: maskedOrderPhone(o.manager_phone),
    quantity: positive(o.quantity) ? o.quantity : 0, total_price: positive(o.total_price) ? o.total_price : 0,
    ...(o.send_override ? { override: o.send_override } : {}) });
  const targets: OrderView[] = [], excludedRows: FeePaidExcludedRow[] = [], seen = new Set<string>();
  let resendCount = 0;
  for (const o of rows) {
    if (seen.has(o.order_no) || !selected.has(o.order_no)) continue;
    seen.add(o.order_no);
    const sent = sentAt[o.order_no] ?? null;
    const reason: FeePaidExcludeReason | null = o.status === "CANCEL" ? "cancelled"
      : !orderPaymentConfirmed(o) ? "unpaid"
      : !positive(o.quantity) || !positive(o.total_price) ? "noinfo"
      : !validSendPhone(o.manager_phone) ? "invalid"
      : sent && !includeSent ? "sent" : null;
    if (reason) excludedRows.push({ ...safe(o), reason, sent_at: sent, merged_church: null });
    else { targets.push(o); if (sent) resendCount++; }
  }
  for (const id of selected) if (!seen.has(id))
    excludedRows.push({ order_no: id, church_name: "조회 불가 주문", manager_name: "(이름 없음)", phone: "",
      quantity: 0, total_price: 0, reason: "missing", sent_at: null, merged_church: null });
  return { targets, recipients: targets.map(safe), excludedRows, resendCount };
}

export function visibleNotices(o: OrderView) {
  return {
    roster: o.status !== "CANCEL" && !o.registration_id && o.match_status !== "linked" ? o.notice : null,
    fee: inOrderGroup(o, "unpaid") ? o.fee_notice ?? null : null,
  };
}
