import { useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { notifyDataChanged } from "./use-realtime";
import { toast } from "sonner";
import { getImwebOrders, syncImwebOrders } from "./imweb-orders.functions";
import { ORDER_SYNC_INTERVAL } from "./imweb-orders";
import { useActiveSeason } from "./use-active-season";

export function useImwebOrders(password: string) {
  const qc = useQueryClient();
  const { season, activeSeason } = useActiveSeason();
  const enabled = !!password && !!season && season.id === activeSeason?.id;
  const read = useServerFn(getImwebOrders),
    synchronize = useServerFn(syncImwebOrders);
  const automaticAttempt = useRef(0);
  const query = useQuery({
    queryKey: ["imweb-orders", activeSeason?.id],
    queryFn: async () => {
      const snapshot = await read({ data: { password } });
      if (snapshot.seasonId !== activeSeason?.id) throw new Error("활성 시즌이 변경되었습니다. 다시 조회해 주세요.");
      return snapshot;
    },
    placeholderData: undefined,
    refetchOnMount: "always",
    refetchInterval: 15_000,
    enabled,
    retry: (count, error) => count < 1 && !/권한|시즌/.test(error.message),
    retryDelay: 350,
    staleTime: 60000,
  });
  const sync = useMutation({
    mutationFn: (onlyIfStale: boolean) => synchronize({ data: { password, onlyIfStale } }),
    onMutate: (automatic) => {
      // Show committed changes while the full Imweb reconciliation runs.
      if (!automatic) void query.refetch({ cancelRefetch: false });
    },
    onSuccess: (result, automatic) => {
      if (result.busy) {
        if (!automatic) toast.info(result.message);
        return;
      }
      if (!automatic || result.message.includes("오류")) toast.info(result.message);
      if (!result.cached) notifyDataChanged();
    },
    onError: (e) => {
      void qc.invalidateQueries({queryKey: ["imweb-orders"]});
      toast.error(e.message || "동기화 실패. 마지막 저장 내역을 확인해 주세요.");
    },
  });
  useEffect(() => {
    if (!enabled || !query.data || query.isFetching || query.isError || sync.isPending || document.visibilityState !== "visible" || !navigator.onLine) return;
    const { syncedAt } = query.data;
    if (Date.now() - automaticAttempt.current < ORDER_SYNC_INTERVAL) return;
    const age = syncedAt ? Date.now() - Date.parse(syncedAt) : NaN;
    if (Number.isFinite(age) && age >= 0 && age < ORDER_SYNC_INTERVAL) return;
    automaticAttempt.current = Date.now();
    sync.mutate(true);
  }, [enabled, query.data, query.isFetching, query.isError, query.dataUpdatedAt, sync.isPending, sync.isError]);
  return { query, sync, enabled };
}
