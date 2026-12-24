import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { notifyDataChanged } from "./use-realtime";
import { toast } from "sonner";
import { getImwebOrders, syncImwebOrders } from "./imweb-orders.functions";
import { useActiveSeason } from "./use-active-season";

export function useImwebOrders(password: string) {
  const qc = useQueryClient();
  const { season, activeSeason } = useActiveSeason();
  const enabled = !!password && !!season && season.id === activeSeason?.id;
  const read = useServerFn(getImwebOrders),
    synchronize = useServerFn(syncImwebOrders);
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
  // 아임웹 동기화는 화면의 동기화 버튼을 눌렀을 때만 실행한다(자동 실행 없음).
  return { query, sync, enabled };
}
