import { CampBackground } from "./CampBackground";
import { NoticeActions, NoticeStatus } from "./NoticeActions";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import type { ReactElement } from "react";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, FlatList, Linking, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { syncHomepageOrders, listHomepageOrders, type ListHomepageOrdersOutput } from "@/lib/api.gen";
import { dateTime, matches, phone, won } from "@/lib/format";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Order = ListHomepageOrdersOutput["orders"][number];
type Filter = "lodging" | "nonlodging" | "cancelled" | "unpaid";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "lodging", label: "숙박 교회" },
  { key: "nonlodging", label: "비숙박 교회" },
  { key: "cancelled", label: "취소 교회" },
  { key: "unpaid", label: "회비 미납" },
];
const MATCH: Record<string, { label: string; tone: "good" | "warn" | "neutral" }> = {
  linked: { label: "명단 연결됨", tone: "good" },
  missing: { label: "명단 미제출", tone: "warn" },
  review: { label: "확인 필요", tone: "warn" },
};

export function HomepageOrders({
  header,
  tabInsets,
}: {
  header?: ReactElement;
  tabInsets?: { top: number; bottom: number };
}) {
  const admin = useReadySession()?.role === "admin";
  const [selected, setSelected] = useState<string[]>([]);
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { data, failed, loading, reload } = useApi(listHomepageOrders);
  const [syncing, setSyncing] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [feedback, setFeedback] = useState("");
  const busy = useRef(false);
  const retryAfter = useRef(0);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    setWaiting(false);
    setFeedback(current => current.startsWith("동기화가 진행") ? "" : current);
  }, [data?.syncedAt]);
  const seasonId = data?.seasonId;
  const lastSync = useRef(data?.syncedAt);
  lastSync.current = data?.syncedAt;
  const synchronize = useCallback(async (automatic: boolean, pull = false) => {
    if (busy.current) return;
    if (!seasonId) return reload(pull);
    if (automatic) {
      const age = Date.now() - Date.parse(lastSync.current ?? "");
      if (AppState.currentState !== "active" || Date.now() < retryAfter.current || (age >= 0 && age < 60_000)) return;
    }
    busy.current = true;
    setWaiting(false);
    retryAfter.current = Date.now() + 60_000;
    setSyncing(true);
    setPulling(pull);
    setFeedback("");
    try {
      const result = await syncHomepageOrders({ seasonId, onlyIfStale: automatic });
      if (typeof result.busy !== "boolean") throw new Error("Unexpected response");
      setWaiting(result.busy);
      setFeedback(result.busy ? "동기화가 진행 중입니다. 잠시 후 목록을 다시 확인합니다."
        : !automatic || result.message.includes("오류") ? result.message : "");
    } catch (error) {
      if (isAuthError(error)) return void signOut();
      setFeedback("아임웹 동기화를 확인하지 못했습니다. 마지막 동기화 시각을 확인해 주세요.");
    } finally {
      await reload();
      busy.current = false;
      setPulling(false);
      setSyncing(false);
    }
  }, [reload, seasonId]);

  useFocusEffect(useCallback(() => {
    if (!seasonId) return;
    const check = () => void synchronize(true);
    check();
    const timer = setInterval(check, 15_000);
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") check();
    });
    return () => { clearInterval(timer); listener.remove(); };
  }, [seasonId, synchronize]));
  useFocusEffect(useCallback(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setWaiting(false);
      setFeedback("");
      if (AppState.currentState === "active") void reload();
    }, 5000);
    return () => clearTimeout(timer);
  }, [waiting, reload]));
  const [filter, setFilter] = useState<Filter | null>(null);
  const [query, setQuery] = useState("");

  const orders = useMemo(
    () =>
      (data?.orders ?? []).filter(
        (o) =>
          (filter === null || (filter === "unpaid" ? o.unpaid : o.group === filter)) &&
          matches(query, o.churchName, o.managerName, o.managerPhone),
      ),
    [data?.orders, filter, query],
  );

  const visible = orders.filter((o) => o.group !== "cancelled").map((o) => o.orderNo);
  const visibleSet = new Set(visible);
  const chosen = selected.filter((n) => visibleSet.has(n));
  const renderItem = ({ item }: { item: Order }) => {
    const match = MATCH[item.match] ?? { label: "기타", tone: "neutral" as const };
    const digits = item.managerPhone.replace(/\D/g, "");
    return (
      <View className="gap-stack rounded-card bg-card p-inset">
        <View className="flex-row items-center gap-item">
          <Text className="flex-1 text-[17px] text-foreground">
            {item.churchName || "(교회명 없음)"}
          </Text>
          <Text className="text-[17px] font-semibold text-foreground">{`${item.quantity}명`}</Text>
        </View>
        <Text className="text-[13px] text-muted-foreground">{`${dateTime(item.orderTime)} · ${won(item.totalPrice)}`}</Text>
        <View className="flex-row flex-wrap items-center gap-stack">
          <Badge tone={item.group === "cancelled" ? "neutral" : item.unpaid ? "warn" : "good"}>
            {item.payment}
          </Badge>
          {item.group === "cancelled" ? null : <Badge tone={match.tone}>{match.label}</Badge>}
          <NoticeStatus kind="roster" status={item.rosterNotice} />
          <NoticeStatus kind="fee" status={item.feeNotice} />
        </View>
        {admin && item.group !== "cancelled" ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected.includes(item.orderNo) }}
            onPress={() =>
              setSelected((old) =>
                old.includes(item.orderNo)
                  ? old.filter((n) => n !== item.orderNo)
                  : [...old, item.orderNo],
              )
            }
            className="min-h-[44px] justify-center"
          >
            <Text className="font-semibold text-primary">
              {selected.includes(item.orderNo) ? "☑ 안내 대상 선택됨" : "☐ 안내 대상 선택"}
            </Text>
          </Pressable>
        ) : null}
        {digits ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.managerName} ${phone(item.managerPhone)} 전화 걸기`}
            onPress={() => void Linking.openURL(`tel:${digits}`)}
            className="min-h-[44px] justify-center active:opacity-60"
          >
            <Text className="text-[15px] text-primary">{`${item.managerName || "담당자"} · ${phone(item.managerPhone)}`}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <>
      {header ? <CampBackground /> : null}
      <FlatList
        className="flex-1"
        data={orders}
        keyExtractor={(o) => o.orderNo}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: tabInsets?.top ?? 16,
          paddingBottom: (tabInsets ?? insets).bottom + 32,
        }}
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={() => void synchronize(false, true)} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {header}
            {failed ? <LoadFailed what="홈페이지 신청" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows /> : null}
            {data ? (
              <>
                <View className="flex-row flex-wrap gap-stack">
                  {FILTERS.map((f) => {
                    const t = data.totals[f.key];
                    const on = filter === f.key;
                    return (
                      <Pressable
                        key={f.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        onPress={() => {
                          setSelected([]);
                          setFilter(on ? null : f.key);
                        }}
                        className={cn(
                          "min-h-[64px] w-[48%] grow justify-center gap-inline rounded-card px-inset py-stack",
                          on ? "bg-primary active:bg-primary/90" : "bg-card active:bg-secondary",
                        )}
                      >
                        <Text
                          className={cn(
                            "text-[15px] font-semibold",
                            on ? "text-primary-foreground" : "text-foreground",
                          )}
                        >{`${f.label} ${t.count}`}</Text>
                        <Text
                          className={cn(
                            "text-[13px]",
                            on ? "text-primary-foreground" : "text-muted-foreground",
                          )}
                        >
                          {f.key === "unpaid"
                            ? `${t.people}명 · ${won(t.amount)}`
                            : `${t.people}명`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View className="flex-row items-center gap-stack">
                  <Text className="flex-1 text-[13px] text-muted-foreground">
                    {data.syncedAt ? `마지막 동기화 ${dateTime(data.syncedAt)}` : "동기화 기록 없음"}
                  </Text>
                  <Button variant="tinted" disabled={syncing} onPress={() => void synchronize(false)}>
                    {syncing ? "동기화 중…" : "동기화"}
                  </Button>
                </View>
                {feedback ? <Text accessibilityRole="alert" className="text-[13px] text-foreground">{feedback}</Text> : null}
                <Input
                  value={query}
                  onChangeText={(v) => {
                    setSelected([]);
                    setQuery(v);
                  }}
                  placeholder="교회·담당자 검색"
                  autoCorrect={false}
                  accessibilityLabel="신청 검색"
                  className="bg-card"
                />
                {admin && data.seasonId && !failed ? (
                  <>
                    {(filter || query.trim()) && visible.length > 0 && !chosen.length ? (
                      <Button
                        variant="tinted"
                        onPress={() => setSelected(visible)}
                      >{`현재 목록 ${visible.length}건 선택`}</Button>
                    ) : null}
                    <NoticeActions
                      key={data.seasonId}
                      seasonId={data.seasonId}
                      selected={chosen}
                      filtered={!!filter || !!query.trim() || selected.length > 0}
                      clear={() => setSelected([])}
                      refresh={() => void reload()}
                    />
                  </>
                ) : null}
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          data ? (
            <Notice>
              {data.orders.length
                ? "조건에 맞는 신청이 없습니다."
                : "가져온 홈페이지 신청이 없습니다. 동기화 버튼을 눌러 확인해 주세요."}
            </Notice>
          ) : undefined
        }
      />
    </>
  );
}
