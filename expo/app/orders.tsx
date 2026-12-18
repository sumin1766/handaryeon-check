import { CampBackground } from "@/components/app/CampBackground";
import { Stack } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { listHomepageOrders, type ListHomepageOrdersOutput } from "@/lib/api.gen";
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

/** 홈페이지 신청 조회 (읽기 전용). 동기화·연결·안내 발송은 웹에서 한다. */
export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listHomepageOrders);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [query, setQuery] = useState("");

  const orders = useMemo(
    () =>
      (data?.orders ?? []).filter(
        (o) => (filter === null || (filter === "unpaid" ? o.unpaid : o.group === filter)) && matches(query, o.churchName, o.managerName, o.managerPhone),
      ),
    [data?.orders, filter, query],
  );

  const renderItem = ({ item }: { item: Order }) => {
    const match = MATCH[item.match] ?? { label: "기타", tone: "neutral" as const };
    const digits = item.managerPhone.replace(/\D/g, "");
    return (
      <View className="gap-stack rounded-card bg-card p-inset">
        <View className="flex-row items-center gap-item">
          <Text className="flex-1 text-[17px] text-foreground">{item.churchName || "(교회명 없음)"}</Text>
          <Text className="text-[17px] font-semibold text-foreground">{`${item.quantity}명`}</Text>
        </View>
        <Text className="text-[13px] text-muted-foreground">{`${dateTime(item.orderTime)} · ${won(item.totalPrice)}`}</Text>
        <View className="flex-row flex-wrap items-center gap-stack">
          <Badge tone={item.group === "cancelled" ? "neutral" : item.unpaid ? "warn" : "good"}>{item.payment}</Badge>
          {item.group === "cancelled" ? null : <Badge tone={match.tone}>{match.label}</Badge>}
        </View>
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
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "홈페이지 신청", headerBackTitle: "더보기" }} />
      <FlatList
        className="flex-1"
        data={orders}
        keyExtractor={(o) => o.orderNo}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {failed && !data ? <LoadFailed what="홈페이지 신청" onRetry={() => void reload()} /> : null}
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
                        onPress={() => setFilter(on ? null : f.key)}
                        className={cn("min-h-[64px] w-[48%] grow justify-center gap-inline rounded-card px-inset py-stack", on ? "bg-primary active:bg-primary/90" : "bg-card active:bg-secondary")}
                      >
                        <Text className={cn("text-[15px] font-semibold", on ? "text-primary-foreground" : "text-foreground")}>{`${f.label} ${t.count}`}</Text>
                        <Text className={cn("text-[13px]", on ? "text-primary-foreground" : "text-muted-foreground")}>
                          {f.key === "unpaid" ? `${t.people}명 · ${won(t.amount)}` : `${t.people}명`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text className="text-[13px] text-muted-foreground">
                  {data.syncedAt ? `${dateTime(data.syncedAt)} 동기화 기준 · 동기화와 안내 발송은 웹에서 합니다` : "아직 동기화한 적이 없습니다. 동기화는 웹에서 합니다"}
                </Text>
                <Input value={query} onChangeText={setQuery} placeholder="교회·담당자 검색" autoCorrect={false} accessibilityLabel="신청 검색" className="bg-card" />
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={data ? <Notice>{data.orders.length ? "조건에 맞는 신청이 없습니다." : "가져온 홈페이지 신청이 없습니다. 웹의 홈페이지 신청 관리에서 동기화하면 나타납니다."}</Notice> : undefined}
      />
    </>
  );
}
