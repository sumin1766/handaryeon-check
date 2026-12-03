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
export function filterOrderRows(
  rows: OrderView[],
  filters: { query: string; missingOnly: boolean; payment: OrderPaymentFilter; hideCancelled: boolean },
) {
  const query = filters.query.toLowerCase().trim();
  return rows.filter((o) =>
    (!filters.missingOnly || isMissingRoster(o)) &&
    (!filters.hideCancelled || o.status !== "CANCEL") &&
    (filters.payment === "all" ||
      (filters.payment === "card" ? ["card", "samsungpay"].includes(o.pay_type) : o.pay_type === "cash")) &&
    [o.church_name, o.denomination, o.manager_name, o.manager_phone, o.order_no]
      .some((value) => value.toLowerCase().includes(query)),
  );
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
