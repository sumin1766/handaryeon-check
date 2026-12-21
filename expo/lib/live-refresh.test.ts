import {expect, test} from "bun:test";
import {liveQueue, watchRefresh, signalRefresh, isMutation} from "./live-refresh";

const pause = () => new Promise<void>(resolve => setTimeout(resolve, 15));

test("preview, search, QR lookup and reads never send change events", () => {
  for (const action of ["checkin", "homepage-orders", "churches", "order-tools", "table-export"])
    expect(isMutation("POST", "/api/public/mobile-"+action)).toBe(false);
  expect(isMutation("GET", "/api/public/mobile-dashboard")).toBe(false);
  expect(isMutation("PATCH", "/api/public/mobile-homepage-orders")).toBe(false);
  expect(isMutation("PUT", "/api/public/mobile-homepage-orders")).toBe(true);
  expect(isMutation("POST", "/api/public/mobile-pre-registrations/id")).toBe(true);
  expect(isMutation("PATCH", "/api/public/mobile-church-payment")).toBe(true);
  expect(isMutation("DELETE", "/api/public/mobile-bath-coupons?input=abc")).toBe(true);
});

test("a hidden screen no longer receives invalidations", () => {
  let count = 0;
  const unsubscribe = watchRefresh(() => count++);
  signalRefresh(); unsubscribe(); signalRefresh();
  expect(count).toBe(1);
});

test("bursts during an active read result in one more snapshot", async () => {
  let count = 0;
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const q = liveQueue(async () => { count++; await barrier; }, 1);
  q.schedule(); q.schedule(); await pause();
  q.schedule(); q.schedule(); await pause();
  expect(count).toBe(1);
  release(); await pause();
  expect(count).toBe(2);
  q.schedule(); q.stop(); await pause();
  expect(count).toBe(2);
});
