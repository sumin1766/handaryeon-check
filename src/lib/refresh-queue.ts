import { isCancelledError, type QueryClient } from "@tanstack/react-query";

// Never postpone the first invalidation during a burst. A signal received during
// a fetch must run once more afterwards, even on a cold cache.
export function refreshQueue(run: () => Promise<void>, visible: () => boolean, delay = 60) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false, dirty = false, disposed = false;
  function request() {
    if (disposed) return;
    dirty = true;
    if (!visible() || running || timer !== undefined) return;
    timer = setTimeout(async () => {
      timer = undefined;
      if (!visible() || disposed) return;
      dirty = false;
      running = true;
      try { await run(); }
      finally { running = false; if (dirty) request(); }
    }, delay);
  }
  return { request, dispose() { disposed = true; clearTimeout(timer); } };
}

// Do not let one slow view (e.g. a retrying season query) block the others.
const trailing = new WeakSet<object>();
export async function refreshActive(qc: QueryClient) {
  const cache = qc.getQueryCache();
  const active = cache.findAll({ type: "active" });
  await qc.invalidateQueries({ refetchType: "none" });
  for (const query of active) {
    // Reuse the in-flight request, then issue a fresh read after that older snapshot.
    if (trailing.has(query)) continue;
    const refresh = () => {
      trailing.delete(query);
      if (cache.get(query.queryHash) !== query || !query.isActive()) return;
      void qc.refetchQueries({ type: "active", predicate: q => q === query }, { cancelRefetch: false });
    };
    if (query.state.fetchStatus === "fetching" && query.promise) {
      trailing.add(query);
      void query.promise.then(refresh, error => {
        if (isCancelledError(error)) trailing.delete(query);
        else refresh();
      });
    } else refresh();
  }
}
