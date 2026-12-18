import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Icon, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Text } from "@/components/ui/Text";
import { listOnsiteChurches, type ListOnsiteChurchesOutput } from "@/lib/api.gen";
import { dateTime } from "@/lib/format";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

type Church = ListOnsiteChurchesOutput["churches"][number];

/** 현장접수로 등록한 교회 목록. 눌러서 납부 표시·명단·숙소 배정으로 이어 간다. */
export default function OnsiteListScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const router = useRouter();
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listOnsiteChurches);
  const churches = data?.churches ?? [];
  const people = churches.reduce((n, c) => n + c.total, 0);

  const renderItem = ({ item }: { item: Church }) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: "/church/[id]", params: { id: item.id } })}
      className="min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset py-item active:bg-secondary"
    >
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] text-foreground">{item.name}</Text>
        <Text className="text-[13px] text-muted-foreground">{`${dateTime(item.createdAt)} · ${item.total}명 (숙박 ${item.lodging})`}</Text>
      </View>
      {item.unassigned > 0 ? <Badge tone="warn">{`숙소 미배정 ${item.unassigned}`}</Badge> : null}
      <Badge tone={item.paidTransfer || item.paidCash ? "good" : "neutral"}>{item.paidTransfer ? "이체" : item.paidCash ? "현금" : "미납"}</Badge>
      <Icon sf="chevron.right" md="chevron_right" size={16} />
    </Pressable>
  );

  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "현장접수 목록", headerBackTitle: "접수" }} />
      <FlatList
        className="flex-1"
        data={churches}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {failed && !data ? <LoadFailed what="현장접수 목록" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows /> : null}
            {data && churches.length ? <Text className="text-[15px] text-muted-foreground">{`${churches.length}곳 · ${people}명`}</Text> : null}
          </View>
        }
        ListEmptyComponent={data ? <Notice>아직 현장접수로 등록한 교회가 없습니다. 접수 탭의 현장접수에서 등록하면 여기에 나타납니다.</Notice> : undefined}
      />
    </>
  );
}
