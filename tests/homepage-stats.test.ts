import { test, expect } from "bun:test";
import { homepageStats, campProducts, splitCampOrder } from "../src/lib/homepage-stats";
const row = { church_name: "가 교회", order_no: "1", quantity: 3, prod_no: [15], status: "PAY_WAIT" };
test("중복 주문과 세계로 부서는 교회 수만 통합하고 취소 주문 제외", () => {
  expect(homepageStats([
    row, { ...row, church_name: "가교회", prod_no: [16] },
    { ...row, church_name: "세계로 중등부" }, { ...row, church_name: "세계로 초등부" },
    { ...row, status: "CANCEL", church_name: "취소" },
  ])).toEqual({ people: 12, churches: 2, lodging: 9, lodgingChurches: 2, nonLodging: 3,
    nonLodgingChurches: 1, external: 6, segye: 6, unclassified: 0 });
  expect(homepageStats([]).churches).toBe(0);
});
test("혼합 주문은 상품 수량으로 분리하고 기존 미분류 수량은 이중 계산하지 않음", () => {
  expect(splitCampOrder({prod_no:[15,16],quantity:108})).toBeNull();
  const stats=homepageStats([108,11].map((quantity,i)=>({...row,quantity,order_no:String(i),
    prod_no:campProducts([{code:15,count:quantity-2},{code:16,count:2}])})));
  expect(stats.lodging).toBe(115);
  expect(stats.nonLodging).toBe(4);
  expect(stats.people).toBe(119);
  expect(stats.lodgingChurches).toBe(1);
  expect(stats.nonLodgingChurches).toBe(1);
});
