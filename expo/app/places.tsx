import { TableExport } from "@/components/app/TableExport";
import { CampBackground } from "@/components/app/CampBackground";
import { Stack } from "expo-router";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { listPlaces, type ListPlacesOutput, updatePlace } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { matches } from "@/lib/format";
import { isAuthError, signOut } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

type Place = ListPlacesOutput["places"][number];

/** 장소배치: 장소별 용도와 메모를 보고 고친다 (장소 추가·삭제는 웹 설정). */
export default function PlacesScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const { data, failed, loading, refreshing, reload, refresh, setData } = useApi(listPlaces);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string; purpose: string; note: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const places = (data?.places ?? []).filter((p) => matches(query, p.name, p.purpose, p.note));

  const save = async () => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const next = await updatePlace(editing);
      setData((d) => ({ places: d.places.map((p) => (p.id === next.id ? next : p)) }));
      setEditing(null);
      toast.show({ message: `${next.name} 용도를 저장했습니다` });
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, "저장하지 못했습니다. 다시 시도해 주세요.") });
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }: { item: Place }) => {
    const open = editing?.id === item.id;
    return (
      <View className="overflow-hidden rounded-card bg-card">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.name} ${open ? "접기" : "용도 고치기"}`}
          onPress={() => setEditing(open ? null : { id: item.id, purpose: item.purpose ?? "", note: item.note ?? "" })}
          className="min-h-[56px] justify-center gap-inline px-inset py-item active:bg-secondary"
        >
          <Text className="text-[17px] text-foreground">{item.name}</Text>
          <Text className="text-[15px] text-muted-foreground">{item.purpose || "용도 미정"}</Text>
          {item.note && !open ? <Text className="text-[13px] text-muted-foreground">{item.note}</Text> : null}
        </Pressable>
        {open && editing ? (
          <View className="gap-item px-inset pb-inset">
            <Input value={editing.purpose} onChangeText={(v) => setEditing({ ...editing, purpose: v })} placeholder="용도" accessibilityLabel="용도" />
            <Input value={editing.note} onChangeText={(v) => setEditing({ ...editing, note: v })} placeholder="메모 (선택)" multiline accessibilityLabel="메모" />
            <Button disabled={saving} onPress={() => void save()}>
              {saving ? "저장하는 중…" : "저장"}
            </Button>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "장소배치", headerBackTitle: "더보기" }} />
      <FlatList
        data={places}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View className="h-[8px]" />}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-item pb-item">
            {failed && !data ? <LoadFailed what="장소 목록" onRetry={() => void reload()} /> : null}
            {loading && !data ? <SkeletonRows /> : null}
            {data && !failed ? <TableExport kind="places" /> : null}
            {data?.places.length ? (
              <Input value={query} onChangeText={setQuery} placeholder="장소·용도 검색" autoCorrect={false} accessibilityLabel="장소 검색" className="bg-card" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          data ? <Notice>{data.places.length ? "검색과 맞는 장소가 없습니다." : "등록된 장소가 없습니다. 장소는 웹 설정의 장소 관리에서 추가합니다."}</Notice> : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}
