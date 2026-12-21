import { TableExport } from "@/components/app/TableExport";
import { CampBackground } from "@/components/app/CampBackground";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Divider, Group, LoadFailed, Notice, SectionTitle, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { assignLodging, listLodgings, type ListLodgingsOutput, unassignLodging } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Waiting = ListLodgingsOutput["unassigned"][number];
type Room = ListLodgingsOutput["rooms"][number];
const genderLabel = (g: string | null) => (g === "M" ? "남" : g === "F" ? "여" : "공용");
const roomTitle = (r: Room) => [r.building, r.floor, r.name].filter(Boolean).join(" ");

/** 숙소배치: 미배정 교회를 고르고 방을 누르면 그 교회의 미배정 숙박 인원이 그 방으로 들어간다. */
export default function LodgingsScreen() {
  const { churchId } = useLocalSearchParams<{ churchId?: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const session = useReadySession();
  const canRelease = session?.role === "admin" || session?.role === "staff";
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listLodgings);
  const [selection, setPicked] = useState<Waiting | null | undefined>(undefined);
  const [overflowRoom, setOverflowRoom] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const waiting = [...(data?.unassigned ?? [])].sort((a, b) => Number(b.churchId === churchId) - Number(a.churchId === churchId));
  const picked = selection === undefined ? waiting.find((w) => w.churchId === churchId)
    : waiting.find((w) => w.churchId === selection?.churchId && w.gender === selection.gender);
  const rooms = useMemo(() => {
    const all = data?.rooms ?? [];
    return picked ? all.filter((r) => !r.gender || r.gender === picked.gender) : all;
  }, [data?.rooms, picked]);

  const run = async (work: () => Promise<string>, failedText: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const done = await work();
      success();
      toast.show({ message: done });
      setPicked(null);
      await reload();
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, failedText) });
    } finally {
      setBusy(false);
    }
  };

  const assign = (room: Room) => {
    if (!picked) return;
    if (room.capacity > 0 && room.capacity - room.occupied < picked.count && overflowRoom !== room.id) {
      setOverflowRoom(room.id);
      return;
    }
    setOverflowRoom(null);
    const group = picked;
    const gender = group.gender;
    if (gender !== "M" && gender !== "F") return toast.show({ message: "이 인원은 앱을 업데이트한 뒤 배정할 수 있습니다" });
    void run(async () => {
      const r = await assignLodging({ lodgingId: room.id, churchId: group.churchId, gender });
      return `${group.churchName} ${genderLabel(group.gender)} ${r.assigned}명을 ${room.name}에 배정했습니다`;
    }, "배정하지 못했습니다. 다시 시도해 주세요.");
  };

  return (
    <>
      <CampBackground />
      <Stack.Screen options={{ headerShown: true, title: "숙소배치", headerBackTitle: "뒤로" }} />
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <View style={readable} className="gap-item">
          {failed && !data ? <LoadFailed what="숙소 현황" onRetry={() => void reload()} /> : null}
          {loading && !data ? <SkeletonRows /> : null}
          {data ? (
            <>
            {data && !failed ? <TableExport kind="rooms" /> : null}
              <SectionTitle>{`미배정 ${waiting.reduce((n, w) => n + w.count, 0)}명`}</SectionTitle>
              {waiting.length ? (
                <Group>
                  {waiting.map((w, i) => {
                    const on = picked?.churchId === w.churchId && picked.gender === w.gender;
                    return (
                      <View key={`${w.churchId}:${w.gender}`}>
                        {i > 0 ? <Divider /> : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          onPress={() => { setOverflowRoom(null); setPicked(on ? null : w); }}
                          className={cn("min-h-[52px] flex-row items-center gap-item px-inset py-stack active:bg-secondary", on && "bg-primary/15")}
                        >
                          <Text className="flex-1 text-[17px] text-foreground">{w.churchName}</Text>
                          <Text className="text-[15px] text-muted-foreground">{`${genderLabel(w.gender)} ${w.count}명`}</Text>
                          {on ? <Badge tone="accent">선택됨</Badge> : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </Group>
              ) : (
                <Notice>숙박 인원이 모두 방에 배정되었습니다.</Notice>
              )}

              <View className="pt-group">
                <SectionTitle>{picked ? `${picked.churchName} ${genderLabel(picked.gender)} ${picked.count}명을 넣을 방` : `방 ${rooms.length}곳`}</SectionTitle>
                <View className="gap-item">
                  {rooms.map((room) => {
                    const left = room.capacity > 0 ? room.capacity - room.occupied : Infinity;
                    return (
                      <View key={room.id} className="gap-stack rounded-card bg-card p-inset">
                        <View className="flex-row items-center gap-item">
                          <Text className="flex-1 text-[17px] font-semibold text-foreground">{roomTitle(room)}</Text>
                          <Badge>{genderLabel(room.gender)}</Badge>
                          <Badge tone={left < 0 ? "warn" : left === 0 ? "neutral" : "good"}>{room.capacity > 0 ? `${room.occupied}/${room.capacity}` : `${room.occupied}명`}</Badge>
                        </View>
                        {room.churches.map((c) => (
                          <View key={c.churchId} className="min-h-[44px] flex-row items-center gap-item">
                            <Text className="flex-1 text-[15px] text-muted-foreground">{`${c.churchName} ${c.count}명`}</Text>
                            {canRelease && !picked ? (
                              <Button
                                variant="ghost"
                                disabled={busy}
                                accessibilityLabel={`${c.churchName} ${room.name} 배정 해제`}
                                onPress={() =>
                                  void run(async () => {
                                    const r = await unassignLodging({ lodgingId: room.id, churchId: c.churchId });
                                    return `${c.churchName} ${r.released}명을 ${room.name}에서 뺐습니다. 미배정 목록에서 다시 넣을 수 있습니다`;
                                  }, "배정을 해제하지 못했습니다. 다시 시도해 주세요.")
                                }
                              >
                                빼기
                              </Button>
                            ) : null}
                          </View>
                        ))}
                        {picked ? (
                          <Button variant={left >= picked.count ? "default" : "tinted"} disabled={busy} onPress={() => assign(room)}>
                            {room.capacity <= 0 ? "여기에 배정" : overflowRoom === room.id && left < picked.count ? `정원 ${picked.count - left}명 초과 확인 후 배정` : left >= picked.count ? `여기에 배정 (남는 자리 ${left})` : `정원 넘겨 배정 (남는 자리 ${Math.max(left, 0)})`}
                          </Button>
                        ) : null}
                      </View>
                    );
                  })}
                  {rooms.length === 0 ? <Notice>{picked ? "이 성별이 쓸 수 있는 방이 없습니다. 방은 웹 설정에서 추가합니다." : "등록된 방이 없습니다. 방은 웹 설정에서 추가합니다."}</Notice> : null}
                </View>
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>
    </>
  );
}
