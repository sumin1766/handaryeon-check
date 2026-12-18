import { CampBackground } from "@/components/app/CampBackground";
import { router } from "expo-router";
import { type ReactElement, useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";

import { SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { listPreRegistrations, type ListPreRegistrationsOutput } from "@/lib/api.gen";
import { matches, statusLabel, won } from "@/lib/format";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { useTabInsets } from "@/lib/use-tab-insets";

import { Badge, LoadFailed, SkeletonRows } from "./parts";

type PreReg = ListPreRegistrationsOutput["rows"][number];
type Filter = "all" | "submitted" | "needs_review" | "applied" | "unpaid";

function statusTone(r: PreReg): "good" | "warn" | "neutral" {
  if (r.cancelled) return "neutral";
  return r.status === "applied" ? "good" : "warn";
}

function Row({ reg }: { reg: PreReg }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${reg.churchName}, ${reg.headCount}명, ${statusLabel(reg.status)}`}
      onPress={() => router.push({ pathname: "/prereg/[id]", params: { id: reg.id } })}
      className="mb-stack min-h-[64px] gap-stack rounded-card bg-card px-inset py-item active:bg-secondary"
    >
      <View className="flex-row items-center gap-item">
        <Text className="flex-1 text-[17px] font-semibold text-foreground">{reg.churchName}</Text>
        <Text className="text-[17px] font-semibold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{`${reg.headCount}명`}</Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-stack">
        <Badge tone={statusTone(reg)}>{reg.cancelled ? "홈페이지 취소" : statusLabel(reg.status)}</Badge>
        <Badge tone={reg.paid ? "good" : "warn"}>{reg.paid ? "납부 확인" : "미납"}</Badge>
        {reg.needsAdditionalPayment ? <Badge tone="warn">추가 납부</Badge> : null}
        <Text className="flex-1 text-right text-[13px] text-muted-foreground" numberOfLines={1}>
          {`${reg.managerName} · ${won(reg.expectedFee)}`}
        </Text>
      </View>
    </Pressable>
  );
}

/** 사전접수 목록: 검색과 상태별 보기. 수정은 접수담당자 이상이 상세 화면에서 웹 관리로 이어서 한다. */
export function PreRegList({ header, initial }: { header: ReactElement; initial: Filter }) {
  const insets = useTabInsets();
  const colors = useThemeColors();
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listPreRegistrations);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(initial);

  const rows = data?.rows ?? [];
  const shown = useMemo(
    () =>
      rows.filter((r) => {
        if (!matches(query, r.churchName, r.denomination, r.managerName, r.managerPhone)) return false;
        if (filter === "submitted" || filter === "needs_review") return !r.cancelled && r.status === filter;
        if (filter === "applied") return !r.cancelled && r.status === "applied";
        if (filter === "unpaid") return !r.cancelled && !r.paid;
        return true;
      }),
    [rows, query, filter],
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <FlatList
        data={shown}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => <Row reg={item} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-inset">
            {header}
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder="교회, 담당자, 연락처 검색"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="사전접수 검색"
              className="bg-card"
            />
            <SegmentedControl<Filter>
              options={[
                { label: "전체", value: "all" },
                { label: "대기", value: "submitted" },
                { label: "재검토", value: "needs_review" },
                { label: "확정", value: "applied" },
                { label: "미납", value: "unpaid" },
              ]}
              value={filter}
              onChange={setFilter}
            />
            {data ? <Text className="text-[13px] text-muted-foreground">{`${shown.length}건 · ${shown.reduce((s, r) => s + r.headCount, 0)}명`}</Text> : null}
            {failed && !data ? <LoadFailed what="사전접수" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows /> : null}
          </View>
        }
        ListEmptyComponent={
          data ? (
            <View className="items-center gap-stack py-pause">
              <Text className="text-[17px] font-semibold text-foreground">{rows.length ? "해당하는 접수가 없습니다" : "아직 사전접수가 없습니다"}</Text>
              <Text className="text-center text-[15px] text-muted-foreground">
                {rows.length ? "검색어나 상태를 바꿔 보세요." : "교회가 신청서를 제출하면 여기에 나타납니다."}
              </Text>
            </View>
          ) : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}
