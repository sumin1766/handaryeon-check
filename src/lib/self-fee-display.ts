// /apply/토큰 화면의 회비 표시 구분 (표시 전용, 순수 함수).
// paidFee = 저장된 총 회비 − additional-payment 차액. 추가 금액 = 현재 총액 − paidFee.
export type SelfFeeDisplay =
  | { mode: "unpaid"; total: number }
  | { mode: "paid"; total: number }
  | { mode: "paid_additional"; paidFee: number; additional: number };

export function selfFeeDisplay(input: { paid: boolean; total: number; paidFee: number }): SelfFeeDisplay {
  if (!input.paid) return { mode: "unpaid", total: input.total };
  const additional = input.total - input.paidFee;
  if (additional <= 0) return { mode: "paid", total: input.total };
  return { mode: "paid_additional", paidFee: input.paidFee, additional };
}
