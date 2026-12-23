import { CampBackground } from "@/components/app/CampBackground";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text as NativeText, View } from "react-native";

import { Badge, Group, Divider, LoadFailed, Notice, ScreenTitle, SectionTitle, Icon } from "@/components/app/parts";
import { Meter } from "@/components/native";
import { Text } from "@/components/ui/Text";
import { getDashboard, type GetDashboardOutput } from "@/lib/api.gen";
import { readable } from "@/lib/layout";
import { useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { useTabInsets } from "@/lib/use-tab-insets";

type Cells = GetDashboardOutput["lodging"];
const COLUMNS: { key: keyof Cells; label: string }[] = [
  { key: "maleStudent", label: "남학생" },
  { key: "femaleStudent", label: "여학생" },
  { key: "maleAdult", label: "남어른" },
  { key: "femaleAdult", label: "여어른" },
];

function Figure({ value, unit, label }: { value: number; unit: string; label: string }) {
  return (
    <View className="flex-1 gap-inline">
      <Text className="text-[13px] text-muted-foreground">{label}</Text>
      <View className="flex-row items-baseline gap-inline">
        <Text numberOfLines={1} adjustsFontSizeToFit className="shrink text-[28px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {value.toLocaleString("ko-KR")}
        </Text>
        <Text className="text-[15px] text-muted-foreground">{unit}</Text>
      </View>
    </View>
  );
}

function MatrixRow({ label, cells, total }: { label: string; cells: Cells; total: number }) {
  return (
    <View className="min-h-[52px] flex-row items-center px-inset py-item">
      <Text className="w-[46px] text-[15px] font-semibold text-foreground">{label}</Text>
      {COLUMNS.map((c) => (
        <Text key={c.key} numberOfLines={1} adjustsFontSizeToFit className="flex-1 text-right text-[17px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {cells[c.key]}
        </Text>
      ))}
      <Text numberOfLines={1} adjustsFontSizeToFit className="w-[42px] text-right text-[17px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
        {total}
      </Text>
    </View>
  );
}

function StatusRow({ label, count, tone, filter }: { filter: "submitted" | "needs_review" | "unpaid" | "applied"; label: string; count: number; tone: "warn" | "neutral" }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${count}건, 사전접수 열기`}
      onPress={() => router.navigate({ pathname: "/intake", params: { filter, request: String(Date.now()) } })}
      className="min-h-[52px] flex-row items-center gap-item px-inset py-item active:bg-secondary"
    >
      <Text className="flex-1 text-[17px] text-foreground">{label}</Text>
      <Badge tone={count > 0 ? tone : "neutral"}>{`${count}건`}</Badge>
      <Icon sf="chevron.right" md="chevron_right" size={16} />
    </Pressable>
  );
}

function Homepage({ stats }: { stats: NonNullable<GetDashboardOutput["homepage"]> }) {
  const card = (label: string, people: number, churches: number, total = false) => (
    <View className="flex-1 rounded-card bg-card p-3 gap-1">
      <Text className="text-[14px] text-muted-foreground">{label}</Text>
      {!total && stats.unclassified ? <Text>집계 중</Text> : (
        <>
          <Text numberOfLines={1} adjustsFontSizeToFit className={total ? "text-[26px] font-bold text-primary" : "text-[26px] font-bold text-foreground"}>
            {people.toLocaleString("ko-KR")}<Text className="text-[15px]" style={{color: total ? "#563c98" : "#201d29"}}> 명</Text>
          </Text>
          <Text className="text-[14px] text-muted-foreground">{churches}개 교회</Text>
        </>
      )}
    </View>
  );
  return (
    <View className="gap-item pb-group">
      <SectionTitle>홈페이지 접수 현황</SectionTitle>
      <View className="flex-row gap-item">
        {card("전체 접수", stats.people, stats.churches, true)}
        {card("숙박 인원", stats.lodging, stats.lodgingChurches)}
      </View>
      <View className="flex-row gap-item">
        {card("비숙박 인원", stats.nonLodging, stats.nonLodgingChurches)}
        <View className="flex-1 justify-center rounded-card bg-card p-3 gap-2">
          {[stats.external, stats.segye].map((value, i) => (
            <View key={i} className="flex-row items-center gap-1">
              <Text numberOfLines={1} adjustsFontSizeToFit className="text-[13px] text-foreground">{i ? "세계로" : "세계로 제외"}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit className="flex-1 text-right text-[28px] font-bold" style={{color: i ? "#59850e" : "#563c98"}}>{value.toLocaleString("ko-KR")}<NativeText style={{ fontSize: 19 }}>명</NativeText></Text>
            </View>
          ))}
        </View>
      </View>
      <Text className="text-[12px] text-muted-foreground">취소 제외 · 같은 교회는 전체에서 한 번, 숙박 유형별로 각각 집계</Text>
    </View>
  );
}

export default function DashboardScreen() {
  const insets = useTabInsets();
  const colors = useThemeColors();
  const session = useReadySession();
  const { data, failed, loading, refreshing, reload, refresh } = useApi(getDashboard);

  const arrived = data?.checkedInChurches ?? 0;
  const churches = data?.churchCount ?? 0;

  return (
    <>
      <CampBackground />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <View style={readable}>
          <ScreenTitle title="대시보드" caption={session?.season?.name ?? "활성 시즌 없음"} />

          {!session?.season ? <Notice>활성 시즌이 없습니다. 웹 설정에서 시즌을 활성화하면 현황이 표시됩니다.</Notice> : null}
          {failed && data ? <Notice>새로고침에 실패해 이전 현황을 표시합니다. 아래로 당겨 다시 시도하세요.</Notice> : null}
          {failed && !data ? <LoadFailed what="현황" onRetry={() => void reload()} /> : null}

          {data?.homepage ? <Homepage stats={data.homepage} /> : data?.homepage === null ? <Notice>홈페이지 접수 현황을 불러오지 못했습니다. 아래로 당겨 다시 시도하세요.</Notice> : null}

          {/* 도착 현황: 현장에서 가장 자주 확인하는 한 가지 */}
          <View className="gap-item pb-group pt-stack">
            <View className="flex-row items-baseline gap-stack">
              <Text
                className={loading && !data ? "text-[64px] font-bold leading-[72px] text-muted-foreground" : "text-[64px] font-bold leading-[72px] text-primary"}
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {loading && !data ? "–" : arrived}
              </Text>
              <Text className="text-[22px] font-semibold text-foreground">{`/ ${churches} 교회 도착`}</Text>
            </View>
            <Meter label="도착한 교회" value={arrived} max={Math.max(churches, 1)} valueText={`${churches}곳 중 ${arrived}곳 도착`} bare />
            <Text className="text-[15px] text-muted-foreground">{`도착 인원 ${(data?.actualTotal ?? 0).toLocaleString("ko-KR")}명 · 접수 인원 ${(data?.peopleTotal ?? 0).toLocaleString("ko-KR")}명`}</Text>
          </View>

          <SectionTitle>접수 인원</SectionTitle>
          <Group className="mb-group">
            <View className="flex-row gap-item px-inset py-inset">
              <Figure label="전체" value={data?.peopleTotal ?? 0} unit="명" />
              <Figure label="숙박" value={data?.lodgingTotal ?? 0} unit="명" />
              <Figure label="비숙박" value={data?.nonLodgingTotal ?? 0} unit="명" />
            </View>
            <Divider />
            <View className="flex-row items-center px-inset pt-item">
              <View className="w-[46px]" />
              {COLUMNS.map((c) => (
                <Text key={c.key} numberOfLines={1} adjustsFontSizeToFit className="flex-1 text-right text-[12px] text-muted-foreground">
                  {c.label}
                </Text>
              ))}
              <Text className="w-[42px] text-right text-[13px] text-muted-foreground">합계</Text>
            </View>
            <MatrixRow label="숙박" cells={data?.lodging ?? { maleStudent: 0, femaleStudent: 0, maleAdult: 0, femaleAdult: 0 }} total={data?.lodgingTotal ?? 0} />
            <Divider />
            <MatrixRow label="비숙박" cells={data?.nonLodging ?? { maleStudent: 0, femaleStudent: 0, maleAdult: 0, femaleAdult: 0 }} total={data?.nonLodgingTotal ?? 0} />
          </Group>

          <SectionTitle>{`사전접수 ${data?.preRegistrations.total ?? 0}건`}</SectionTitle>
          <Group>
            <StatusRow filter="submitted" label="검토대기" count={data?.preRegistrations.submitted ?? 0} tone="warn" />
            <Divider />
            <StatusRow filter="needs_review" label="재검토 필요" count={data?.preRegistrations.needsReview ?? 0} tone="warn" />
            <Divider />
            <StatusRow filter="unpaid" label="회비 미납" count={data?.preRegistrations.unpaid ?? 0} tone="warn" />
            <Divider />
            <StatusRow filter="applied" label="확정" count={data?.preRegistrations.applied ?? 0} tone="neutral" />
          </Group>
        </View>
      </ScrollView>
    </>
  );
}
