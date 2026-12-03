import { Badge } from "./ui/badge";
import { paymentSummary, type ImwebOrder } from "@/lib/imweb-orders";
import { formatKst } from "@/lib/format";

export function ImwebPaymentDisplay({
  orders,
  fee,
  autoPaid = false,
}: {
  orders: ImwebOrder[];
  fee: number;
  autoPaid?: boolean;
}) {
  if (!orders.length) return null;
  const active = orders.filter((o) => o.status !== "CANCEL");
  const cancelledAutoCard =
    autoPaid &&
    orders.some((o) => ["card", "samsungpay"].includes(o.pay_type) && o.status === "CANCEL");
  if (!active.length && !cancelledAutoCard) return null;
  const summary = paymentSummary(orders, fee);
  return (
    <div className="mt-2 flex flex-col items-start gap-1 text-xs">
      {summary.cardAmount > 0 && (
        <>
          <Badge variant="secondary">카드결제</Badge>
          {summary.latestCardTime && (
            <span className="text-muted-foreground">
              {formatKst(summary.latestCardTime).slice(5, 16)}
            </span>
          )}
        </>
      )}
      {summary.cashWaiting && <Badge variant="outline">입금대기</Badge>}
      {summary.cashPaid && <Badge variant="secondary">입금완료</Badge>}
      {!!active.length && summary.difference && (
        <span className="text-muted-foreground">
          결제 {summary.amount.toLocaleString("ko-KR")} / 회비 {fee.toLocaleString("ko-KR")}
        </span>
      )}
      {cancelledAutoCard && <Badge variant="destructive">결제 취소됨</Badge>}
    </div>
  );
}
