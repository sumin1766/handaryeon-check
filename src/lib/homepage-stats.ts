type Row = {
  church_name: string;
  order_no: string;
  quantity: number;
  prod_no: number[];
  status: string;
};
type Split = Pick<Row, "quantity" | "prod_no">;

// A single product already has its total in quantity. For mixed orders,
// retain one product code per place so both totals survive the same atomic sync.
export function campProducts(items: { code: number; count: number }[]) {
  const codes = [...new Set(items.map((i) => i.code))];
  if (codes.length < 2) return codes;
  if (
    items.some((i) => !Number.isSafeInteger(i.count) || i.count < 1) ||
    items.reduce((n, i) => n + i.count, 0) > 100000
  )
    throw new Error("혼합 신청의 상품별 인원을 확인할 수 없습니다.");
  return items.flatMap((i) => Array<number>(i.count).fill(i.code));
}
export function splitCampOrder(o: Split) {
  const stay = o.prod_no.includes(15),
    day = o.prod_no.includes(16);
  if (stay && day) {
    if (o.prod_no.length !== o.quantity) return null;
    const lodging = o.prod_no.filter((code) => code === 15).length;
    return { lodging, nonLodging: o.quantity - lodging };
  }
  return stay || day ? { lodging: stay ? o.quantity : 0, nonLodging: day ? o.quantity : 0 } : null;
}
export function homepageStats(rows: Row[]) {
  const all = new Set<string>(),
    stay = new Set<string>(),
    day = new Set<string>();
  let people = 0,
    lodging = 0,
    nonLodging = 0,
    segye = 0,
    unclassified = 0;
  for (const o of rows) {
    if (o.status === "CANCEL") continue;
    const name = o.church_name.normalize("NFC").replace(/\s+/g, "").toLowerCase();
    const local = name.includes("세계로");
    const key = local ? "세계로" : name || "order:" + o.order_no;
    all.add(key);
    people += o.quantity;
    if (local) segye += o.quantity;
    const parts = splitCampOrder(o);
    if (!parts) {
      unclassified += o.quantity;
      continue;
    }
    if (parts.lodging) {
      stay.add(key);
      lodging += parts.lodging;
    }
    if (parts.nonLodging) {
      day.add(key);
      nonLodging += parts.nonLodging;
    }
  }
  return {
    people,
    churches: all.size,
    lodging,
    lodgingChurches: stay.size,
    nonLodging,
    nonLodgingChurches: day.size,
    external: people - segye,
    segye,
    unclassified,
  };
}
