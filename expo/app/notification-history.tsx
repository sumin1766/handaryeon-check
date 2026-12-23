import { CampBackground } from "@/components/app/CampBackground";
import { Badge, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  HISTORY_TYPES, listNotificationHistory, type HistoryRecord, type HistoryType,
} from "@/lib/notification-history";
import { useReadySession } from "@/lib/session";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Palette = { foreground: string; background: string; border: string };
// Keep these category colors aligned with the web history filters and badges.
const typePalettes: Record<HistoryType, { light: Palette; dark: Palette }> = {
  all: {
    light: { foreground: "#374151", background: "#F3F4F6", border: "#D1D5DB" },
    dark: { foreground: "#E5E7EB", background: "#272C36", border: "#64748B" },
  },
  registration_confirmed: {
    light: { foreground: "#24466D", background: "#DDEBF7", border: "#9FBED8" },
    dark: { foreground: "#D8E8FA", background: "#2B3D50", border: "#607E9B" },
  },
  roster_reminder: {
    light: { foreground: "#503875", background: "#ECE2F5", border: "#BDA8D4" },
    dark: { foreground: "#EEE2FB", background: "#3D334C", border: "#8B76A5" },
  },
  checkin_notice: {
    light: { foreground: "#76384D", background: "#F7DEE5", border: "#D8A3B2" },
    dark: { foreground: "#F8E0E8", background: "#4E333E", border: "#A47487" },
  },
  fee_reminder: {
    light: { foreground: "#654619", background: "#F6E9CB", border: "#CCB77A" },
    dark: { foreground: "#F6E7C9", background: "#473D2C", border: "#A58D5C" },
  },
  fee_paid: {
    light: { foreground: "#2D563F", background: "#DBEFE1", border: "#99BFA8" },
    dark: { foreground: "#D8EFE1", background: "#2A4136", border: "#648B75" },
  },
};

function TypeFilter({ value, onChange }: {
  value: HistoryType;
  onChange: (value: HistoryType) => void;
}) {
  const scheme = useAppColorScheme();
  return (
    <View className="gap-2">
      <Text className="text-[13px] font-semibold text-muted-foreground">안내 유형</Text>
      <View className="flex-row flex-wrap gap-1.5">
        {HISTORY_TYPES.map((option) => {
          const active = value === option.value;
          const { foreground, background, border } = typePalettes[option.value][scheme];
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={`안내 유형: ${option.label}`}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(option.value)}
              style={{
                flexBasis: "47%",
                backgroundColor: background,
                borderColor: active ? foreground : border,
                borderWidth: active ? 2 : 1,
              }}
              className="min-h-[44px] grow items-center justify-center rounded-control px-1.5 py-1 active:opacity-80"
            >
              <Text style={{ color: foreground }} className="text-center text-[13px] font-semibold">
                {option.label}{active ? " ✓" : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center gap-2">
      <Text className="w-[76px] shrink-0 text-[13px] text-muted-foreground">{label}</Text>
      <View className="flex-1 items-start">{children}</View>
    </View>
  );
}

function HistoryCard({ item }: { item: HistoryRecord }) {
  const scheme = useAppColorScheme();
  const type = HISTORY_TYPES.find((entry) => entry.value === item.type);
  const { foreground, background } = (typePalettes[item.type] ?? typePalettes.all)[scheme];
  const statuses = {
    accepted: ["발송 접수", "neutral"], delivered: ["수신 완료", "good"],
    failed: ["실패", "warn"], unknown: ["미확인", "neutral"],
  } as const;
  const [status, tone] = statuses[item.status] ?? statuses.unknown;
  const oldPhoneTail = item.recipientMasked?.match(/\d{4}\s*$/)?.[0]?.trim();
  const recipient = item.recipientPhone?.trim() || (oldPhoneTail ? `끝자리 ${oldPhoneTail}` : "미확인");
  return (
    <View className="gap-2 rounded-card bg-card px-inset py-3">
      <Text
        style={{ color: foreground, backgroundColor: background }}
        className="self-start rounded-full px-2.5 py-1 text-[12px] font-semibold"
      >
        {type?.label ?? "유형 미기록"}
      </Text>
      <Field label="교회명">
        <Text className="text-[15px] font-semibold text-foreground">{item.churchName?.trim() || "미확인"}</Text>
      </Field>
      <Field label="담당자명">
        <Text className="text-[14px] text-foreground">{item.managerName?.trim() || "미확인"}</Text>
      </Field>
      <Field label="수신 번호">
        <Text className="text-[14px] text-foreground">{recipient}</Text>
      </Field>
      <Field label="상태">
        <Badge tone={tone}>{status}</Badge>
      </Field>
    </View>
  );
}

function NotificationHistory({ seasonId }: { seasonId?: string }) {
  const [type, setType] = useState<HistoryType>("all");
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors[cursors.length - 1];
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

  return (
    <HistoryList
      key={JSON.stringify([seasonId, type, cursor])}
      input={{ seasonId, type, cursor }}
      paddingBottom={insets.bottom + 24}
      tint={colors.primary}
      pageIndex={cursors.length}
      goBack={() => setCursors((current) => current.slice(0, -1))}
      goForward={(next) => setCursors((current) => current.at(-1) === cursor ? [...current, next] : current)}
      filters={(
        <View className="gap-item pb-3">
          <TypeFilter value={type} onChange={(value) => {
            setType(value);
            setCursors([undefined]);
          }} />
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
