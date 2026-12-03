// 병합 교회 회비 — 교회에 연결된 같은 시즌 확정 접수 각각의 분류별 회비를 합산한다(순수 함수).
import { sumCategoryFees, type CategoryFeeMap } from "./member-categories";

export function churchFeeTotal(regCategories: string[][], fees: CategoryFeeMap, preRegFee: number): number {
  return regCategories.reduce((s, cats) => s + sumCategoryFees(cats, fees, preRegFee), 0);
}
