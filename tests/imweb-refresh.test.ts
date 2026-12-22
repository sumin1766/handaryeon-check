// Fake provider + in-memory store. No credentials, messages, or live DB writes.
import { test, expect, setSystemTime, afterEach, beforeEach } from "bun:test";
import { syncImweb } from "../src/lib/imweb-orders.server";

const original = globalThis.fetch;
const saved = [process.env.IMWEB_API_KEY, process.env.IMWEB_API_SECRET];
beforeEach(() => {
  setSystemTime(new Date("2026-12-20T10:00:00Z"));
  process.env.IMWEB_API_KEY = process.env.IMWEB_API_SECRET = "test";
});
afterEach(() => {
  globalThis.fetch = original;
  setSystemTime();
  ["IMWEB_API_KEY","IMWEB_API_SECRET"].forEach((key, i) => {
    if (saved[i] === undefined) delete process.env[key];
    else process.env[key] = saved[i];
  });
});

function fixture(mode: "normal" | "double" | "missing" | "busy" | "failed" | "batch" | "fallback") {
  const log: string[] = [];
  const order = { order_no:"demo", order_time:1795000000, payment:{ total_price:20000, pay_type:"cash" } };
  const tables: Record<string, Record<string, unknown>[]> = {};
  globalThis.fetch = (async (input: URL) => {
    const path = input.pathname;
    log.push(path);
    if (path.endsWith("/auth")) return Response.json({code:200,access_token:"mock"});
    if (path.endsWith("/orders")) {
      const list = mode==="batch"||mode==="fallback" ? [order,{...order,order_no:"demo2"}]:mode === "double" ? [order, order] : [order];
      return Response.json({code:200,data:{list, pagination:{data_count:list.length}}});
    }
    if(path.endsWith("/shop/prod-orders")){
      expect(input.searchParams.getAll("order_no[]")).toEqual(["demo","demo2"]);
      return Response.json({code:200,data:mode==="fallback"?{}:{demo2:[{status:"STANDBY",items:[{prod_no:16}]}],demo:[{status:"PAY_WAIT",items:[{prod_no:15}]}]}});
    }
    if (path.endsWith("/demo/prod-orders")||path.endsWith("/demo2/prod-orders")) {
      const data = mode === "missing" ? [] : [{status:"PAY_WAIT",items:[{prod_no:15,payment:{count:1}}]}];
      return Response.json({code:200,data});
    }
    throw new Error("unexpected provider request");
  }) as unknown as typeof fetch;
  const db = {
    rpc(name: string, args: Record<string,unknown>) {
      log.push(name);
      if (name === "claim_imweb_operation") return {data:mode !== "busy"};
      if (name === "release_imweb_operation") return {data:true};
      if (name === "commit_imweb_sync_with_region") {
        if (mode === "failed") return {error:"error"};
        tables.imweb_orders=args.p_orders as Record<string, unknown>[];
        return {data:true};
      }
      throw new Error("unexpected write");
    },
    from(name:string) {
      const rows = tables[name] ?? [];
      const q = {
        select:()=>q, order:()=>q, eq:()=>q, in:()=>q, range:()=>q,
        maybeSingle:()=>({data:rows[0]??null}),
        then: (resolve:(v:unknown)=>void) => resolve({data:rows}),
      };
      return q;
    },
  };
  return { log, tables, run:(scheduled?:"recent"|"status"|"full")=>syncImweb(db as unknown as Parameters<typeof syncImweb>[0],"test",false,scheduled) };
}
test("a first-page import reads missing status and commits once",async()=>{
  const f=fixture("normal");
  expect((await f.run()).busy).toBe(false);
  expect(f.tables.imweb_orders[0]).toMatchObject({order_no:"demo",status:"PAY_WAIT",quantity:1});
  expect(f.log.filter(x=>x==="commit_imweb_sync_with_region")).toHaveLength(1);
  expect(f.log.at(-1)).toBe("release_imweb_operation");
});
test("another writer owns the lock, no external call or release",async()=>{
  const f=fixture("busy");
  expect((await f.run()).busy).toBe(true);
  expect(f.log).toEqual(["claim_imweb_operation"]);
});
for(const mode of ["double","missing","failed"] as const) {
  test("incomplete sync preserves the copy and releases only its own lock: "+mode,async()=>{
    const f=fixture(mode);
    await expect(f.run()).rejects.toThrow();
    expect(f.tables.imweb_orders).toBeUndefined();
    expect(f.log.at(-1)).toBe("release_imweb_operation");
    expect(f.log.filter(x=>x==="commit_imweb_sync_with_region")).toHaveLength(mode==="failed"?1:0);
  });
}

test("multi-order results are matched by order number",async()=>{
 const f=fixture("batch");await f.run("status");
 expect(f.tables.imweb_orders.map(x=>x.status)).toEqual(["PAY_WAIT","STANDBY"]);
});
test("unusable bulk result falls back to individual reads",async()=>{
 const f=fixture("fallback");await f.run("full");
 expect(f.log.filter(x=>x.endsWith("/prod-orders"))).toHaveLength(3);
});
test("a partial import never starts financial or cancellation processing",async()=>{
 const f=fixture("normal");f.tables.imweb_sync_state=[{synced_at:"2026-12-20T09:00:00Z"}];
 expect((await f.run("recent")).message).toBe("변경분 확인 완료");
});
test("a missing historical order blocks writes even on a nonempty status sync",async()=>{
 const f=fixture("normal");
 f.tables.imweb_orders=[{order_no:"older",status:"PAY_WAIT"}];
 await expect(f.run("status")).rejects.toThrow("기존 주문 일부");
 expect(f.log).not.toContain("commit_imweb_sync_with_region");
 expect(f.log.at(-1)).toBe("release_imweb_operation");
});
