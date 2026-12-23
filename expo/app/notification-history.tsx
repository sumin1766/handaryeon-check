import { CampBackground } from "@/components/app/CampBackground";
import { Badge, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  HISTORY_SOURCES, HISTORY_TYPES, historyTime, listNotificationHistory,
  type HistoryRecord, type HistorySource, type HistoryType,
} from "@/lib/notification-history";
import { useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function Filter<T extends string>({ title, options, value, onChange, columns }: {
  title: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  columns: 2 | 4;
}) {
  // Flex basis ensures long Korean labels wrap without clipping on small phones.
  return (
    <View className="gap-2">
      <Text className="text-[13px] font-semibold text-muted-foreground">{title}</Text>
      <View className="flex-row flex-wrap gap-1.5">
        {options.map((option) => {
          const active = value === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={`${title}: ${option.label}`}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(option.value)}
              style={{ flexBasis: columns === 2 ? "47%" : "22%" }}
              className={cn("min-h-[44px] grow items-center justify-center rounded-control px-1.5 py-1", active ? "bg-primary" : "bg-card active:bg-secondary")}
            >
              <Text className={cn("text-center text-[13px] font-semibold", active ? "text-primary-foreground" : "text-foreground")}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function HistoryCard({ item }: { item: HistoryRecord }) {
  const type = HISTORY_TYPES.find((entry) => entry.value === item.type)?.label ?? "유형 미기록";
  const source = HISTORY_SOURCES.find((entry) => entry.value === item.source)?.label ?? "출처 미기록";
  const statuses = {
    accepted: ["발송 접수", "neutral"], delivered: ["수신 완료", "good"],
    failed: ["실패", "warn"], unknown: ["상태 미확인", "neutral"],
  } as const;
  const [status, tone] = statuses[item.status] ?? statuses.unknown;
  const tail = item.recipientMasked?.match(/\d{4}\s*$/)?.[0]?.trim();
  return (
    <View className="gap-1.5 rounded-card bg-card px-inset py-3">
      <View className="flex-row items-start gap-2">
        <Text className="flex-1 text-[16px] font-semibold text-foreground">{item.churchName || "교회명 미기록"}</Text>
        <Badge tone={tone}>{status}</Badge>
      </View>
      <Text className="text-[14px] text-foreground">{type}</Text>
      <Text className="text-[12px] text-muted-foreground">
        {`${historyTime(item.occurredAt)} · ${source}${tail ? ` · 수신 끝자리 ${tail}` : ""}`}
      </Text>
    </View>
  );
}

function NotificationHistory({ seasonId }: { seasonId?: string }) {
  const [type, setType] = useState<HistoryType>("all");
  const [source, setSource] = useState<HistorySource>("all");
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors[cursors.length - 1];
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

  return (
    <HistoryList
      key={JSON.stringify([seasonId, type, source, cursor])}
      input={{ seasonId, type, source, cursor }}
      paddingBottom={insets.bottom + 24}
      tint={colors.primary}
      pageIndex={cursors.length}
      goBack={() => setCursors((current) => current.slice(0, -1))}
      goForward={(next) => setCursors((current) => current.at(-1) === cursor ? [...current, next] : current)}
      filters={(
        <View className="gap-item pb-3">
          <Text className="text-[13px] text-muted-foreground">
            홈페이지와 모바일 앱의 발송 기록입니다. 수신 완료와 발송 접수는 다릅니다.
          </Text>
          <Filter title="안내 유형" options={HISTORY_TYPES} value={type} onChange={(value) => {
            setType(value);
            setCursors([undefined]);
          }} columns={2} />
          <Filter title="발송 출처" options={HISTORY_SOURCES} value={source} onChange={(value) => {
            setSource(value);
            setCursors([undefined]);
          }} columns={4} />
        </View>
      )}
    />
  );
}

function HistoryList({ input, filters, paddingBottom, tint, pageIndex, goBack, goForward }: {
  input: Parameters<typeof listNotificationHistory>[0];
  filters: React.ReactElement;
  paddingBottom: number;
  tint: string;
  pageIndex: number;
  goBack: () => void;
  goForward: (cursor: string) => void;
}) {
  const { data, failed, loading, refreshing, reload, refresh } = useApi(() => listNotificationHistory(input));
  const checkinMessage = input.type === "checkin_notice" && data?.checkinAvailability === "not_started"
    ? "체크인 안내 내역은 캠프 당일부터 확인할 수 있어요."
    : input.type === "all" || input.type === "checkin_notice"
    ? data?.checkinAvailability === "unconfigured"
      ? "캠프 당일 체크인 안내는 연결된 발송 템플릿이 없어 조회할 수 없습니다."
      : data?.checkinAvailability === "unavailable"
        ? "캠프 당일 체크인 안내 기록을 가져오지 못했습니다."
        : null
    : null;
  return (
    <FlatList
      className="flex-1"
      testID="notification-history"
      data={data?.items ?? []}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <HistoryCard item={item} />}
      ItemSeparatorComponent={() => <View className="h-2" />}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={tint} />}
      ListHeaderComponent={(
        <View className="gap-2 pb-2">
          {filters}
          {failed ? <LoadFailed what="알림톡 발송 내역" onRetry={() => void reload()} /> : null}
          {loading && !data ? <SkeletonRows /> : null}
          {checkinMessage ? <Notice>{checkinMessage}</Notice> : null}
          {data ? <Text className="text-[13px] font-semibold text-muted-foreground">{`기록 ${pageIndex}페이지 · ${data.items.length}건`}</Text> : null}
        </View>
      )}
      ListEmptyComponent={data && !(checkinMessage && input.type === "checkin_notice") ? <Notice>선택한 조건의 발송 기록이 없습니다.</Notice> : undefined}
      ListFooterComponent={pageIndex > 1 || data?.nextCursor ? (
        <View className="flex-row justify-between gap-2 pt-3">
          {pageIndex > 1 ? <Button variant="tinted" onPress={goBack}>이전</Button> : <View />}
          {data?.nextCursor ? <Button variant="tinted" onPress={() => goForward(data.nextCursor!)}>다음</Button> : null}
        </View>
      ) : undefined}
    />
  );
}

export default function NotificationHistoryScreen() {
  const session = useReadySession();
  const { seasonId } = useLocalSearchParams<{ seasonId?: string }>();
  // Do not issue a data request even if this URL is opened directly.
  if (session?.role !== "admin") return null;
  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "알림톡 발송 내역", headerBackTitle: "홈페이지 신청" }} />
      <NotificationHistory seasonId={typeof seasonId === "string" ? seasonId : undefined} />
    </>
  );
}
