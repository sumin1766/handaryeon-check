import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Chips, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { SegmentedControl } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getChurch, saveChurchRoster } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { categoryLabel } from "@/lib/format";
import { success } from "@/lib/haptics";
import { CATEGORY_OPTIONS, type EditRow, LODGING_OPTIONS, type LodgingType, newEditRow, rosterChanges, toEditRows } from "@/lib/roster-edit";
import { isAuthError, signOut } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const lodgingLabel = (t: LodgingType) => LODGING_OPTIONS.find((o) => o.value === t)?.label ?? "";

export default function RosterEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { data, failed, loading, reload } = useApi(() => getChurch({ id }), id);
  const [original, setOriginal] = useState<EditRow[] | null>(null);
  const [rows, setRows] = useState<EditRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // The list is taken once: a background reload must not wipe what is being typed.
  useEffect(() => {
    if (!data || original) return;
    const next = toEditRows(data.people);
    setOriginal(next);
    setRows(next);
  }, [data, original]);

  const changes = useMemo(() => rosterChanges(original ?? [], rows), [original, rows]);
  const patch = (key: string, value: Partial<EditRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...value } : r)));

  const add = () => {
    const row = newEditRow();
    setRows((rs) => [row, ...rs]);
    setOpen(row.key);
  };

  const save = async () => {
    if (saving || !changes.count) return;
    if (changes.unnamed) return setMessage("이름이 비어 있는 참석자가 있습니다. 지우려면 삭제를 눌러 주세요.");
    setSaving(true);
    setMessage(null);
    try {
      const result = await saveChurchRoster({ churchId: id, updates: changes.updates, removes: changes.removes, adds: changes.adds });
      success();
      toast.show({
        message: result.historyLogged
          ? `명단 저장 완료 (수정 ${result.updated} · 삭제 ${result.removed} · 추가 ${result.added})`
          : "명단은 저장됐지만 변경 이력 기록에 실패했습니다",
      });
      router.back();
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else setMessage(apiMessage(error, "명단을 저장하지 못했습니다. 고친 내용은 그대로 있으니 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  };

  const renderRow = ({ item }: { item: EditRow }) => {
    const expanded = open === item.key;
    return (
      <View className="overflow-hidden rounded-card bg-card">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.name || "새 참석자"} ${expanded ? "접기" : "고치기"}`}
          onPress={() => setOpen(expanded ? null : item.key)}
          className="min-h-[52px] flex-row items-center gap-item px-inset py-stack active:bg-secondary"
        >
          <View className="flex-1 gap-inline">
            <Text className={cn("text-[17px] text-foreground", item.removed && "text-muted-foreground line-through")}>{item.name.trim() || "새 참석자"}</Text>
            <Text className="text-[13px] text-muted-foreground">{`${categoryLabel(item.category)} · ${lodgingLabel(item.lodgingType)}`}</Text>
          </View>
          {item.removed ? <Badge tone="warn">삭제 예정</Badge> : !item.id ? <Badge tone="accent">추가</Badge> : null}
        </Pressable>
        {expanded ? (
          <View className="gap-item px-inset pb-inset">
            <Input value={item.name} onChangeText={(v) => patch(item.key, { name: v })} placeholder="이름" autoCorrect={false} accessibilityLabel="이름" />
            <Input
              value={item.phone}
              onChangeText={(v) => patch(item.key, { phone: v.replace(/[^0-9-]/g, "") })}
              placeholder="연락처 (선택)"
              keyboardType="phone-pad"
              accessibilityLabel="연락처"
            />
            <Chips options={CATEGORY_OPTIONS} value={item.category} onChange={(v) => patch(item.key, { category: v })} />
            <SegmentedControl<LodgingType> options={LODGING_OPTIONS} value={item.lodgingType} onChange={(v) => patch(item.key, { lodgingType: v })} />
            <Input value={item.memo} onChangeText={(v) => patch(item.key, { memo: v })} placeholder="비고 (선택)" accessibilityLabel="비고" />
            <Button
              variant="ghost"
              onPress={() => {
                if (item.id) patch(item.key, { removed: !item.removed });
                else setRows((rs) => rs.filter((r) => r.key !== item.key));
              }}
            >
              {item.removed ? "삭제 취소" : item.id ? "이 참석자 삭제" : "추가 취소"}
            </Button>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "명단 수정", headerBackTitle: "교회" }} />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 }}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {failed && !original ? <LoadFailed what="명단" onRetry={() => void reload()} /> : null}
            {loading && !original ? <SkeletonRows count={5} /> : null}
            {original ? (
              <>
                <Text className="text-[28px] font-bold text-foreground">{data?.name ?? ""}</Text>
                <Text className="text-[15px] text-muted-foreground">참석자를 눌러 고칩니다. 저장을 누르기 전에는 아무것도 바뀌지 않습니다.</Text>
                <Button variant="tinted" onPress={add}>
                  참석자 추가
                </Button>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={original ? <Notice>등록된 참석자가 없습니다. 참석자 추가로 첫 명단을 만들 수 있습니다.</Notice> : undefined}
      />
      {original ? (
        <View className="gap-stack bg-background px-margin pt-stack" style={{ paddingBottom: insets.bottom + 12 }}>
          {message ? <Text className="text-[15px] text-destructive">{message}</Text> : null}
          <Button className="min-h-[52px]" disabled={saving || !changes.count} onPress={() => void save()}>
            {saving
              ? "저장하는 중…"
              : changes.count
                ? `저장 (수정 ${changes.updates.length} · 삭제 ${changes.removes.length} · 추가 ${changes.adds.length})`
                : "바뀐 내용 없음"}
          </Button>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
