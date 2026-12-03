import { useEffect, useRef } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getImwebOrders, syncImwebOrders } from "./imweb-orders.functions";
import { useActiveSeason } from "./use-active-season";

export function useImwebOrders(password: string) {
  const { season, activeSeason } = useActiveSeason();
  const enabled = !!password && !!season && season.id === activeSeason?.id;
  const read = useServerFn(getImwebOrders),
    synchronize = useServerFn(syncImwebOrders),
    qc = useQueryClient();
  const automaticAttempt = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ["imweb-orders", activeSeason?.id],
    queryFn: () => read({ data: { password } }),
    enabled,
    retry: false,
    staleTime: 60000,
  });
  const sync = useMutation({
    mutationFn: (onlyIfStale: boolean) => synchronize({ data: { password, onlyIfStale } }),
    onSuccess: async (result) => {
      if (result.busy) toast.info(result.message);
      else {
        await qc.invalidateQueries({ queryKey: ["imweb-orders"] });
        await qc.invalidateQueries({ queryKey: ["pre-reg-admin"] });
      }
    },
    onError: (e) => toast.error(e.message || "동기화 실패. 기존 사본을 유지합니다."),
  });
  useEffect(() => {
    if (!enabled || !query.data || automaticAttempt.current === query.data.seasonId) return;
    automaticAttempt.current = query.data.seasonId;
    if (!query.data.syncedAt || Date.now() - Date.parse(query.data.syncedAt) > 600000)
      sync.mutate(true);
  }, [enabled, query.data]);
  return { query, sync, enabled };
}
