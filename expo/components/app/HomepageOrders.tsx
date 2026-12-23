import { CampBackground } from "./CampBackground";
import { NoticeActions, NoticeStatus } from "./NoticeActions";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import type { ReactElement } from "react";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Platform,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OrderExport } from "./OrderExport";
import { filteredOrders, defaults, missingOrder, type Filters } from "@/lib/order-table";
import { Icon, Badge, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import {
  syncHomepageOrders,
  listHomepageOrders,
  type ListHomepageOrdersOutput,
} from "@/lib/api.gen";
import { dateTime, phone, won } from "@/lib/format";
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
    setFeedback((current) => (current.startsWith("동기화가 진행") ? "" : current));
  }, [data?.syncedAt]);
  const seasonId = data?.seasonId;
  const lastSync = useRef(data?.syncedAt);
  lastSync.current = data?.syncedAt;
  const synchronize = useCallback(
    async (automatic: boolean, pull = false) => {
      if (busy.current) return;
      if (!seasonId) return reload(pull);
      if (automatic) {
        const age = Date.now() - Date.parse(lastSync.current ?? "");
        if (
          AppState.currentState !== "active" ||
          Date.now() < retryAfter.current ||
          (age >= 0 && age < 60_000)
        )
          return;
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
        setFeedback(
          result.busy
            ? "동기화가 진행 중입니다. 잠시 후 목록을 다시 확인합니다."
            : !automatic || result.message.includes("오류")
              ? result.message
              : "",
        );
      } catch (error) {
        if (isAuthError(error)) return void signOut();
        setFeedback("아임웹 동기화를 확인하지 못했습니다. 마지막 동기화 시각을 확인해 주세요.");
      } finally {
        await reload();
        busy.current = false;
        setPulling(false);
        setSyncing(false);
      }
    },
    [reload, seasonId],
  );

  useFocusEffect(
    useCallback(() => {
      if (!seasonId) return;
      const check = () => void synchronize(true);
      check();
      const timer = setInterval(check, 15_000);
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") check();
      });
      return () => {
        clearInterval(timer);
        listener.remove();
      };
    }, [seasonId, synchronize]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!waiting) return;
      const timer = setTimeout(() => {
        setWaiting(false);
        setFeedback("");
        if (AppState.currentState === "active") void reload();
      }, 5000);
      return () => clearTimeout(timer);
    }, [waiting, reload]),
  );
  const [filters, setFilters] = useState<Filters>(defaults);
  const [expanded, showOptions] = useState(false);
  const [bulk, showBulk] = useState(false);
  const { group: filter, query, missing, hideCancelled, payment, sort } = filters;
  const update = (patch: Partial<Filters>) => {
    setSelected([]);
    showBulk(false);
    setFilters((f) => ({ ...f, ...patch }));
  };
  const orders = useMemo(
    () => filteredOrders(data?.orders ?? [], filters),
    [data?.orders, filters],
  );
  const paymentBase = useMemo(
    () => filteredOrders(data?.orders ?? [], { ...filters, payment: "all" }),
    [data?.orders, filters],
  );
  const extra = hideCancelled || payment !== "all" || sort !== "recent";
  const hasFilter = !!filter || !!query.trim() || missing || payment !== "all" || hideCancelled;
  const chip = (label: string, on: boolean, press: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={press}
      className={cn(
        "min-h-[44px] justify-center items-center rounded-control px-2 grow",
        on ? "bg-primary" : "bg-card",
      )}
    >
      <Text
        className={cn("font-semibold text-[14px]", on ? "text-primary-foreground" : "text-primary")}
      >
        {label}
      </Text>
    </Pressable>
  );
  useEffect(() => {
    setSelected([]);
    showBulk(false);
  }, [seasonId]);
  const visible = orders.filter((o) => o.group !== "cancelled").map((o) => o.orderNo);
  const visibleSet = new Set(visible);
  const chosen = selected.filter((n) => visibleSet.has(n));
  const chosenSet = new Set(chosen);
  const exportRows = chosen.length ? orders.filter((o) => chosenSet.has(o.orderNo)) : orders;
  const dock = admin && !!seasonId && !failed && chosen.length > 0;
  const label = chosen.length
    ? "선택"
    : missing
      ? "명단미제출"
      : (FILTERS.find((f) => f.key === filter)?.label ?? (hasFilter ? "검색" : "전체"));
  const list = useRef<FlatList<Order>>(null);
  const reveal = useRef<string | null>(null);
  const showSelectedCard = () => {
    const orderNo = reveal.current;
    reveal.current = null;
    if (!orderNo) return;
    requestAnimationFrame(() => {
      const index = orders.findIndex((o) => o.orderNo === orderNo);
      if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    });
  };
  const renderItem = ({ item }: { item: Order }) => {
    const match = MATCH[item.match] ?? { label: "기타", tone: "neutral" as const };
    const digits = item.managerPhone.replace(/\D/g, "");
    const checked = chosenSet.has(item.orderNo);
    const selectable = admin && !failed && item.group !== "cancelled";
    const toggle = () => {
      if (!dock && !checked) reveal.current = item.orderNo;
      setSelected((ids) =>
        ids.includes(item.orderNo) ? ids.filter((n) => n !== item.orderNo) : [...ids, item.orderNo],
      );
    };
    return (
      <View
        className={cn(
          "flex-row rounded-card border-2 pr-3",
          checked ? "border-primary bg-[#eee8ff] dark:bg-[#392d59]" : "border-transparent bg-card",
        )}
      >
        {selectable ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={item.churchName + " 선택"}
            accessibilityState={{ checked }}
            onPress={toggle}
            className="w-[54px] items-center justify-center"
          >
            <View
              className={cn(
                "h-8 w-8 rounded-[10px] border-2 items-center justify-center",
                checked ? "bg-primary border-primary" : "border-[#968baa] bg-card",
              )}
            >
              {checked ? (
                <Icon sf="checkmark" md="check" color={colors.primaryForeground} size={23} />
              ) : null}
            </View>
          </Pressable>
        ) : (
          <View className="w-3" />
        )}
        <View className="flex-1 py-3 gap-1">
          <Pressable disabled={!selectable} onPress={toggle} className="gap-2">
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
              {item.paidNotice ? <NoticeStatus kind="paid" status={item.paidNotice} /> : null}
            </View>
            {[item.denomination, item.region].filter(Boolean).length ? (
              <Text className="text-[13px] text-muted-foreground">
                {[item.denomination, item.region].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </Pressable>
          {seasonId && !failed ? (
            <Button
              variant="tinted"
              accessibilityLabel={item.churchName + " 신청 관리"}
              onPress={() =>
                router.push({
                  pathname: "/order-tools",
                  params: { seasonId, orderNo: item.orderNo },
                })
              }
            >
              {[item.rosterNotice, item.feeNotice].includes("failed")
                ? "실패 사유 · 신청 관리"
                : admin
                  ? "접수 연결 · 발송 관리"
                  : "접수 연결 관리"}
            </Button>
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
      </View>
    );
  };

  return (
    <>
      {header ? <CampBackground /> : null}
      <FlatList
        ref={list}
        onScrollToIndexFailed={({ index, highestMeasuredFrameIndex }) => {
          if (highestMeasuredFrameIndex >= 0)
            list.current?.scrollToIndex({
              index: Math.min(index, highestMeasuredFrameIndex),
              viewPosition: 0.5,
            });
        }}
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
          paddingBottom: dock ? 16 : (tabInsets ?? insets).bottom + 32,
        }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void synchronize(false, true)}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {header}
            {admin ? (
              <Button variant="tinted" testID="open-notification-history"
                onPress={() => router.push({ pathname: "/notification-history", params: seasonId ? { seasonId } : {} })}>
                알림톡 발송 내역
              </Button>
            ) : null}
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
                          update({
                            group: on ? null : f.key,
                            ...(f.key === "cancelled"
                              ? { missing: false, hideCancelled: false }
                              : {}),
                          });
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
                    {data.syncedAt
                      ? `마지막 동기화 ${dateTime(data.syncedAt)}`
                      : "동기화 기록 없음"}
                  </Text>
                  <Button
                    variant="tinted"
                    disabled={syncing}
                    onPress={() => void synchronize(false)}
                  >
                    {syncing ? "동기화 중…" : "동기화"}
                  </Button>
                </View>
                {feedback ? (
                  <Text accessibilityRole="alert" className="text-[13px] text-foreground">
                    {feedback}
                  </Text>
                ) : null}
                <Input
                  value={query}
                  onChangeText={(v) => update({ query: v })}
                  placeholder="교회·담당자·전화번호·교단·주문번호"
                  autoCorrect={false}
                  accessibilityLabel="신청 검색"
                  className="bg-card"
                />
                <View className="flex-row gap-2">
                  {chip(`명단 미제출 ${data.orders.filter(missingOrder).length}`, missing, () =>
                    update({ missing: !missing, group: filter === "cancelled" ? null : filter }),
                  )}
                  {chip("정렬·필터" + (extra ? " ●" : ""), expanded, () => showOptions(!expanded))}
                  {hasFilter || extra ? chip("초기화", false, () => update(defaults)) : null}
                </View>
                {expanded ? (
                  <View className="gap-2">
                    <View className="flex-row flex-wrap gap-1">
                      {(["recent", "name", "status"] as const).map((key, i) =>
                        chip(["최신순", "교회명순", "상태순"][i]!, sort === key, () =>
                          update({ sort: key }),
                        ),
                      )}
                    </View>
                    <View className="flex-row flex-wrap gap-1">
                      {(["all", "card", "cash"] as const).map((key, i) =>
                        chip(
                          ["전체", "카드", "입금"][i] +
                            " " +
                            filteredOrders(paymentBase, { ...defaults, payment: key }).length,
                          payment === key,
                          () => update({ payment: key }),
                        ),
                      )}
                    </View>
                    {chip("취소 건 숨기기", hideCancelled, () =>
                      update({
                        hideCancelled: !hideCancelled,
                        group: filter === "cancelled" ? null : filter,
                      }),
                    )}
                  </View>
                ) : null}
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text className="font-semibold text-foreground">
                    {chosen.length
                      ? `선택 ${chosen.length}건 내보내기`
                      : `조회 ${orders.length}건 · ${orders.reduce((n, o) => n + o.quantity, 0)}명`}
                  </Text>
                  {admin && !failed && visible.length > 0 ? (
                    <Button
                      variant="ghost"
                      className="px-1"
                      onPress={() => setSelected(chosen.length === visible.length ? [] : visible)}
                    >
                      {chosen.length === visible.length ? "전체 해제" : "목록 전체 선택"}
                    </Button>
                  ) : null}
                </View>
                {!failed && exportRows.length ? (
                  <OrderExport
                    key={label + exportRows.length}
                    rows={exportRows}
                    label={label}
                    unpaid={filter === "unpaid"}
                  />
                ) : null}
                {admin && seasonId && !failed && !hasFilter && !chosen.length ? (
                  <View>
                    <Button variant="ghost" onPress={() => showBulk(!bulk)}>
                      {bulk ? "전체 안내 닫기" : "미제출·미납 전체 안내"}
                    </Button>
                    {bulk ? (
                      <NoticeActions
                        seasonId={seasonId}
                        selected={[]}
                        filtered={false}
                        clear={() => showBulk(false)}
                        refresh={() => void reload()}
                      />
                    ) : null}
                  </View>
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
      {dock && seasonId ? (
        <View
          testID="selection-toolbar"
          onLayout={showSelectedCard}
          style={{
            paddingBottom: tabInsets
              ? Platform.OS === "ios"
                ? Math.max(insets.bottom, 90)
                : tabInsets.bottom
              : insets.bottom,
          }}
          className="bg-card border-t border-primary/20 px-2"
        >
          <NoticeActions
            key={seasonId}
            seasonId={seasonId}
            selected={chosen}
            supportsPaidNotice={data?.supportsPaidNotice === true}
            filtered
            clear={() => setSelected([])}
            refresh={() => void reload()}
          />
        </View>
      ) : null}
    </>
  );
}
