import { liveQueue, watchRefresh } from "./live-refresh";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { isAuthError, signOut } from "./session";

type State<T> = { data: T | undefined; failed: boolean; loading: boolean; refreshing: boolean };

/**
 * Loads data when the screen comes into focus and again on pull-to-refresh.
 * The last loaded data stays on screen while a reload runs, so a returning screen never blanks.
 */
export function useApi<T>(load: () => Promise<T>, key: string = "") {
  const [state, setState] = useState<State<T>>({ data: undefined, failed: false, loading: true, refreshing: false });
  const loadRef = useRef(load);
  loadRef.current = load;
  const run = useRef(0);
  const pending = useRef<Promise<void> | null>(null);

  const read = useCallback(async (pulled = false) => {
    const id = ++run.current;
    setState((s) => ({ ...s, failed: false, loading: s.data === undefined, refreshing: pulled }));
    try {
      const data = await loadRef.current();
      if (id === run.current) setState({ data, failed: false, loading: false, refreshing: false });
    } catch (error) {
      if (id !== run.current) return;
      if (isAuthError(error)) return void signOut();
      if (id === run.current) setState((s) => ({ ...s, failed: true, loading: false, refreshing: false }));
    }
  }, []);

  const reload = useCallback((pulled = false) => {
    const task = read(pulled);
    pending.current = task;
    return task.finally(() => { if (pending.current === task) pending.current = null; });
  }, [read]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      let active = true;
      const queue = liveQueue(async () => {
        const current = pending.current;
        if (current) await current;
        if (active && !pending.current) await reload();
      });
      const unsubscribe = watchRefresh(queue.schedule);
      return () => {
        active = false;
        unsubscribe();
        queue.stop();
        run.current++;
      };
    }, [reload, key]),
  );

  const setData = useCallback((update: (data: T) => T) => {
    setState((s) => (s.data === undefined ? s : { ...s, data: update(s.data) }));
  }, []);

  return { ...state, reload, refresh: () => reload(true), setData };
}
