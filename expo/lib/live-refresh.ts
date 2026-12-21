// Only signal that a new authenticated read is needed. Never pass row data.
const listeners = new Set<() => void>();
export function watchRefresh(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function signalRefresh() {
  for (const listener of listeners) listener();
}

export function isMutation(method: string, path: string) {
  if (!path.startsWith("/api/public/mobile-")) return false;
  // The sync endpoint broadcasts only after a real import, never on cache hits or lock contention.
  if (method === "PATCH" && path === "/api/public/mobile-homepage-orders") return false;
  if (method === "POST") return !["checkin", "churches", "homepage-orders", "order-tools", "table-export"].includes(path.slice("/api/public/mobile-".length));
  return ["PUT","PATCH","DELETE"].includes(method);
}

// Collapse bursts and keep one trailing read for changes during a slow request.
export function liveQueue(load: () => Promise<void>, delay = 150) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false, dirty = false, closed = false;
  function schedule() {
    if (closed) return;
    dirty = true;
    if (busy || timer !== undefined) return;
    timer = setTimeout(async () => {
      timer = undefined;
      if (closed) return;
      dirty = false;
      busy = true;
      try { await load(); }
      finally { busy = false; if (dirty) schedule(); }
    }, delay);
  }
  return {schedule, stop() { closed = true; clearTimeout(timer); }};
}
