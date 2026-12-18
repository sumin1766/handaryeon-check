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

  const reload = useCallback(async (pulled = false) => {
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

  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => { run.current++; };
    }, [reload, key]),
  );

  const setData = useCallback((update: (data: T) => T) => {
    setState((s) => (s.data === undefined ? s : { ...s, data: update(s.data) }));
  }, []);

  return { ...state, reload, refresh: () => reload(true), setData };
}
