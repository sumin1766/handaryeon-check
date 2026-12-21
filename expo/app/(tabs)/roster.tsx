import { TableExport } from "@/components/app/TableExport";
import { CampBackground } from "@/components/app/CampBackground";
import { isAuthError, signOut } from "@/lib/session";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";

import { Badge, LoadFailed, ScreenTitle, SkeletonRows } from "@/components/app/parts";
import { SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { searchAttendees, listChurches, type ListChurchesOutput } from "@/lib/api.gen";
import { matches } from "@/lib/format";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { useTabInsets } from "@/lib/use-tab-insets";

type Church = ListChurchesOutput["churches"][number];
type Filter = "all" | "waiting" | "arrived";

function ChurchRow({ church }: { church: Church }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${church.name}, ${church.total}명, ${church.isCheckedIn ? "도착" : "미도착"}`}
      onPress={() => router.push({ pathname: "/church/[id]", params: { id: church.id } })}
      className="mb-stack min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset py-item active:bg-secondary"
    >
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] font-semibold text-foreground">{church.name}</Text>
        <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
          {[church.denomination, church.contactName, church.source === "onsite" ? "현장접수" : null].filter(Boolean).join(" · ") || "담당자 미등록"}
        </Text>
      </View>
      <View className="items-end gap-inline">
        <Text className="text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{`${church.total}명`}</Text>
        {church.isCheckedIn ? <Badge tone="good">{`도착 ${church.actualCount ?? church.total}`}</Badge> : <Badge>미도착</Badge>}
      </View>
    </Pressable>
  );
}

export default function RosterScreen() {
  const insets = useTabInsets();
  const colors = useThemeColors();
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listChurches);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const term = query.trim();
  const [result, setResult] = useState<{ term: string; ids?: Set<string> }>();
  useFocusEffect(useCallback(() => {
    setResult(undefined);
    if (term.length < 2 || term.length > 60 || !data) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { churchIds } = await searchAttendees({ query: term });
        if (active) setResult({ term, ids: new Set(churchIds) });
      } catch (error) {
        if (!active) return;
        if (isAuthError(error)) return void signOut();
        setResult({ term });
      }
    }, 450);
    return () => { active = false; clearTimeout(timer); };
  }, [term, data]));
  const churches = data?.churches ?? [];
  const shown = useMemo(
    () =>
      churches.filter(
        (c) =>
          (filter === "all" || (filter === "arrived") === c.isCheckedIn) &&
          (matches(query, c.name, c.denomination, c.contactName, c.phone) || (result?.term === term && result.ids?.has(c.id))),
      ),
    [churches, filter, query, term, result],
  );
  const arrived = churches.filter((c) => c.isCheckedIn).length;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <ChurchRow church={item} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-inset">
            <ScreenTitle title="명단" caption={`${churches.length}교회 중 ${arrived}곳 도착`} />
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="교회, 교단, 담당자, 참가자 검색"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="교회 검색"
              className="bg-card"
            />
            {term.length >= 2 && term.length <= 60 && !result?.ids && (
              <Text className="text-muted-foreground">{result ? "참가자 검색 실패 · 아래로 당겨 다시 시도하세요." : "참가자 검색 중…"}</Text>
            )}
            <SegmentedControl<Filter>
              options={[
                { label: "전체", value: "all" },
                { label: "미도착", value: "waiting" },
                { label: "도착", value: "arrived" },
              ]}
              value={filter}
              onChange={setFilter}
            />
            {data && !failed ? <TableExport kind="roster" ids={shown.map(c=>c.id)} /> : null}
            {failed && !data ? <LoadFailed what="명단" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows /> : null}
          </View>
        }
        ListEmptyComponent={
          data ? (
            <View className="items-center gap-stack py-pause">
              <Text className="text-[17px] font-semibold text-foreground">{churches.length ? "찾는 교회가 없습니다" : "아직 접수된 교회가 없습니다"}</Text>
              <Text className="text-center text-[15px] text-muted-foreground">
                {churches.length ? "검색어나 도착 여부를 바꿔 보세요." : "사전접수를 확정하거나 현장접수를 등록하면 여기에 나타납니다."}
              </Text>
            </View>
          ) : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}
