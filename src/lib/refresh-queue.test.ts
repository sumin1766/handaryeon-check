import { test } from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { refreshActive, refreshQueue } from "./refresh-queue";

const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
test("burst refreshes once, then catches the last change while reading", async () => {
  let runs = 0, visible = true;
  const queue = refreshQueue(async () => { runs++; await tick(20); }, () => visible, 2);
  for (let i = 0; i < 100; i++) queue.request();
  await tick();
  assert.equal(runs, 1);
  queue.request(); queue.request();
  await tick(50);
  assert.equal(runs, 2);
  visible = false; queue.request();
  await tick();
  assert.equal(runs, 2);
  visible = true; queue.request();
  await tick();
  assert.equal(runs, 3);
  queue.dispose(); queue.request();
  await tick(40);
  assert.equal(runs, 3);
});

test("a pending first read cannot swallow a change or stall a different active view", async () => {
  const qc = new QueryClient();
  let release!: () => void;
  const hold = new Promise<void>(r => { release = r; });
  let reads = 0, other = 0;
  const key = ["imweb-orders", "test"];
  const orders = new QueryObserver(qc, { queryKey: key, queryFn: async () => {
    if (++reads === 1) await hold;
    return reads;
  }});
  const fast = new QueryObserver(qc, { queryKey: ["summary"], queryFn: async () => ++other });
  const stop = orders.subscribe(() => {});
  const stopFast = fast.subscribe(() => {});
  await tick();
  await refreshActive(qc);
  await tick();
  await refreshActive(qc);
  await tick();
  assert.equal(other, 3);
  assert.equal(reads, 1);
  release();
  await tick();
  assert.equal(qc.getQueryData(key), 2);
  stop(); stopFast();
  await refreshActive(qc);
  assert.equal(reads, 2);
  assert.equal(qc.getQueryState(key)?.isInvalidated, true);
  qc.clear();
});

test("logout while refreshing never starts another authenticated read", async () => {
  const qc = new QueryClient();
  let reads = 0;
  const obs = new QueryObserver(qc, {queryKey: ["test"], queryFn: async () => { reads++; await tick(20); return 1; }});
  const stop = obs.subscribe(() => {});
  await refreshActive(qc);
  await qc.cancelQueries();
  qc.clear(); stop();
  await tick(40);
  assert.equal(reads, 1);
  assert.equal(qc.getQueryData(["test"]), undefined);
});
