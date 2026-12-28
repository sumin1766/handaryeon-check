import { mock } from "bun:test";
import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";

mock.module("./nav-menu.functions", () => ({ saveNavMenuConfigServer: async () => { throw new Error("No writes in tests"); } }));
mock.module("./secure-db", () => ({ sdb: {} }));
const { useNavMenuConfig, writeNavMenuCopy, readNavMenuCopy, applyKnownNavConfig } = await import("./nav-menu-config");

describe("menu loading safety", () => {
  test("failed server read uses only that season's copy and disables editing", () => {
    const store = new Map<string, string>();
    const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    } } });
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    try {
      writeNavMenuCopy("test-season", { order: ["/settings", "/"], hidden: ["/registry"] });
      const query = client.getQueryCache().build(client, { queryKey: ["nav_menu_config", "test-season"] });
      query.setState({ status: "error", error: new Error("offline"), fetchStatus: "idle" });
      let observed: ReturnType<typeof useNavMenuConfig> | undefined;
      function Probe() { observed = useNavMenuConfig("test-season"); return null; }
      renderToString(<QueryClientProvider client={client}><Probe /></QueryClientProvider>);
      assert.ok(observed);
      assert.equal(observed.isError, true);
      assert.equal(observed.serverReady, false);
      assert.deepEqual(observed.data?.hidden, ["/registry"]);
      assert.equal(observed.data?.order[0], "/settings");
      assert.equal(readNavMenuCopy("other-season"), undefined);
      assert.equal(query.options.retry, 2);
    } finally {
      client.clear();
      if (previous) Object.defineProperty(globalThis, "window", previous);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });
});
function observe(client: QueryClient, seasonId?: string) {
  let observed: ReturnType<typeof useNavMenuConfig> | undefined;
  function Probe() { observed = useNavMenuConfig(seasonId); return null; }
  renderToString(<QueryClientProvider client={client}><Probe /></QueryClientProvider>);
  assert.ok(observed);
  return observed;
}

test("cached same-season menu remains visible during a pending server refresh", () => {
  const client = new QueryClient();
  const key = ["nav_menu_config", "warm"];
  const cfg = { order: ["/settings", "/", "/lodgings"], hidden: ["/registry"] };
  try {
    client.setQueryData(key, cfg);
    const query = client.getQueryCache().find({ queryKey: key })!;
    query.setState({ fetchStatus: "fetching" });
    const observed = observe(client, "warm");
    assert.equal(observed.loading, false);
    assert.equal(observed.serverReady, false);
    assert.equal(observed.isFetching, true);
    assert.deepEqual(observed.data, cfg);
    assert.deepEqual(applyKnownNavConfig([{ to: "/" }, { to: "/registry" }, { to: "/lodgings" }], observed.data).map(t => t.to), ["/", "/lodgings"]);
    query.setState({ fetchStatus: "idle" });
    // A new settings observer still checks the latest server config on mount.
    assert.equal(observe(client, "warm").serverReady, false);
  } finally { client.clear(); }
});

test("first read and season change do not borrow another season's menu or expose hidden defaults", () => {
  const client = new QueryClient();
  try {
    client.setQueryData(["nav_menu_config", "old"], { order: ["/lodgings", "/"], hidden: [] });
    const observed = observe(client, "new");
    assert.equal(observed.data, undefined);
    assert.equal(observed.loading, true);
    assert.equal(observed.serverReady, false);
    assert.deepEqual(applyKnownNavConfig([{to:"/"}, {to:"/lodgings"}, {to:"/settings"}], observed.data), [{to:"/"}, {to:"/settings"}]);
    assert.deepEqual(applyKnownNavConfig([{to:"/"}, {to:"/intake-sheet"}], observed.data), [{to:"/"}]);
    assert.equal(observe(client).data, undefined);
  } finally { client.clear(); }
});

test("disk copy may render immediately during revalidation but never confirms editing or adds roles", () => {
  const client = new QueryClient();
  const store = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  } } });
  try {
    writeNavMenuCopy("same", { order: ["/settings", "/lodgings", "/"], hidden: ["/intake-sheet"] });
    const observed = observe(client, "same");
    assert.equal(observed.loading, false);
    assert.equal(observed.serverReady, false);
    assert.deepEqual(applyKnownNavConfig([{to:"/"}, {to:"/intake-sheet"}, {to:"/onsite"}], observed.data).map(t => t.to), ["/", "/onsite"]);
    assert.equal(observe(client, "other").data, undefined);
    client.setQueryData(["nav_menu_config", "same"], { order: ["/"], hidden: ["/lodgings"] });
    assert.deepEqual(observe(client, "same").data?.hidden, ["/lodgings"]);
  } finally {
    client.clear();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("refresh failure with same-season in-memory data does not remove navigation or permit editing", () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  try {
    const key = ["nav_menu_config", "same"];
    const cfg = { order: ["/"], hidden: ["/lodgings"] };
    client.setQueryData(key, cfg);
    client.getQueryCache().find({ queryKey: key })!.setState({ status: "error", error: new Error("offline"), fetchStatus: "idle" });
    const observed = observe(client, "same");
    assert.equal(observed.loading, false);
    assert.equal(observed.serverReady, false);
    assert.equal(observed.isError, true);
    assert.deepEqual(observed.data, cfg);
  } finally { client.clear(); }
});
