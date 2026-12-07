export type ImwebOrder = {
  order_no: string;
  season_id: string;
  order_time: string;
  status: string;
  pay_type: string;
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
};
export type OrderLink = { order_no: string; pre_registration_id: string | null; manual: boolean };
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
};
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
  const amount = active.reduce((n, o) => n + o.total_price, 0);
  return {
    cardAmount,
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
    eligible: cardAmount > 0 && cardAmount >= fee,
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
  if (group === "unpaid") return o.pay_type === "cash" && o.status === "PAY_WAIT";
  return o.prod_no.includes(group === "lodging" ? 15 : 16);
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
  if (o.pay_type === "cash" && o.status === "PAY_WAIT") return "입금대기";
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
