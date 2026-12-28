import { TableExport } from "@/components/app/TableExport";
import { CampBackground } from "@/components/app/CampBackground";
import { LodgingBoard, LodgingRoomDetail, WaitingPanel, type WaitingGroup } from "@/components/app/LodgingBoard";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { assignLodging, unassignLodging } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { actualBoardRooms, genderLabel, type BoardRoom } from "@/lib/lodging-board-data";
import { listLodgingBoard } from "@/lib/lodging-board-api";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

/** 실제 배치: 동일한 숙소 카드 보드에서 방 상세를 보고, 미배치 교회 선택 후 배치한다. */
export default function LodgingsScreen() {
  const { churchId } = useLocalSearchParams<{ churchId?: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const session = useReadySession();
  const canRelease = session?.role === "admin" || session?.role === "staff";
  const { data, failed, loading, refreshing, reload, refresh } = useApi(listLodgingBoard);
  const [selection, setPicked] = useState<WaitingGroup | null | undefined>(undefined);
  const [roomId, setRoomId] = useState<string>();
  const [overflowRoom, setOverflowRoom] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const boardY = useRef(0);

  const metadata = canRelease ? data?.simulation : undefined;
  const waiting: WaitingGroup[] = [...(metadata?.actualUnassigned ?? data?.unassigned ?? [])]
    .sort((a,b) => Number(b.churchId === churchId) - Number(a.churchId === churchId));
  const picked = selection === undefined ? waiting.find(w => w.churchId === churchId && (w.gender === "M" || w.gender === "F"))
    : waiting.find(w => w.churchId === selection?.churchId && w.gender === selection?.gender);
  const rooms = data ? actualBoardRooms({ ...data, simulation: metadata }) : [];
  const selectedRoom = rooms.find(r => r.id === roomId);
  const canChoose = (room: BoardRoom) => room.active && (!picked || ((picked.gender === "M" || picked.gender === "F")
    && (!room.gender || room.gender === picked.gender)));

  const run = async (work: () => Promise<string>, failedText: string) => {
    if (busyRef.current || failed || refreshing) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const done = await work();
      success();
      toast.show({ message: done });
      setPicked(null);
      setRoomId(undefined);
      await reload();
    } catch (error) {
      if (isAuthError(error)) void signOut();
      else toast.show({ message: apiMessage(error, failedText) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const assign = (room: BoardRoom) => {
    if (!picked || failed || refreshing || !canChoose(room)) return;
    if (room.capacity > 0 && room.capacity - room.occupied < picked.count && overflowRoom !== room.id) {
      setOverflowRoom(room.id);
      return;
    }
    setOverflowRoom(null);
    const group = picked, gender = group.gender;
    if (gender !== "M" && gender !== "F") return toast.show({ message: "성별 미확인 인원은 확인 후 배정해 주세요." });
    void run(async () => {
      const r = await assignLodging({ lodgingId: room.id, churchId: group.churchId, gender });
      return `${group.churchName} ${genderLabel(group.gender)} ${r.assigned}명을 ${room.name}에 배정했습니다`;
    }, "배정하지 못했습니다. 다시 시도해 주세요.");
  };

  return <>
    <CampBackground />
    <Stack.Screen options={{ headerShown: true, title: "숙소배치", headerBackTitle: "뒤로" }} />
    <ScrollView ref={scroll} className="flex-1" contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      <View style={readable} className="gap-item">
        {canRelease ? <>
          <Button variant="tinted" onPress={() => router.push("/lodging-simulation")}>가상 배치 계산</Button>
          <Button variant="tinted" onPress={() => router.push("/lodging-gender-plan")}>층별 숙소 성별 추천</Button>
        </> : null}
        {failed && !data ? <LoadFailed what="숙소 현황" onRetry={() => void reload()} /> : null}
        {failed && data ? <><Notice>최신 숙소 현황을 불러오지 못했습니다. 이전 자료를 표시합니다. 배치 및 해제 전 새로고침하세요.</Notice><Button variant="tinted" onPress={() => void reload()}>다시 시도</Button></> : null}
        {loading && !data ? <SkeletonRows /> : null}
        {data ? <>
          {canRelease && !metadata ? <Notice>현재 서버는 열린 방 목록만 제공합니다. 전체 숙소 보기와 가상 배치는 서버 업데이트 후 사용할 수 있습니다.</Notice> : null}
          {!failed ? <TableExport kind="rooms" /> : null}
          <Notice>미배치 교회에서 선택한 뒤 방을 누르면 배정할 수 있습니다. 방만 누르면 현재 배치 교회를 확인합니다.</Notice>
          {picked ? <View className="gap-stack rounded-card border border-primary bg-card p-inset">
            <Text className="font-semibold">{picked.churchName} · {genderLabel(picked.gender)} {picked.count}명 배치할 방을 선택하세요.</Text>
            <Button variant="ghost" onPress={() => { setPicked(null); setOverflowRoom(null); }}>선택 해제</Button>
          </View> : null}
          <View onLayout={e => { boardY.current = e.nativeEvent.layout.y; }}>
            <LodgingBoard rooms={rooms} summary={metadata?.actualAssigned} canChoose={picked ? canChoose : undefined}
              onRoomPress={r => { setRoomId(r.id); setOverflowRoom(null); }} />
          </View>
          <WaitingPanel waiting={waiting} picked={picked} onPick={failed || busy || refreshing ? undefined : w => {
            setPicked(picked?.churchId === w.churchId && picked.gender === w.gender ? null : w);
            setOverflowRoom(null);
            scroll.current?.scrollTo({ y: boardY.current, animated: true });
          }} />
        </> : null}
      </View>
    </ScrollView>
    <LodgingRoomDetail room={selectedRoom} onClose={() => { setRoomId(undefined); setOverflowRoom(null); }}>
      {selectedRoom && picked && canChoose(selectedRoom) ? <>
        <Text>{picked.churchName} · {genderLabel(picked.gender)} {picked.count}명</Text>
        <Button variant={selectedRoom.capacity > 0 && selectedRoom.capacity - selectedRoom.occupied < picked.count ? "tinted" : "default"}
          disabled={busy || failed || refreshing} onPress={() => assign(selectedRoom)}>
          {selectedRoom.capacity <= 0 ? "여기에 배정" :
            selectedRoom.capacity - selectedRoom.occupied >= picked.count ? `여기에 배정 (남은 자리 ${selectedRoom.capacity - selectedRoom.occupied})` :
            overflowRoom === selectedRoom.id ? `정원 ${picked.count - (selectedRoom.capacity - selectedRoom.occupied)}명 초과 확인 후 배정` :
              `정원 넘겨 배정 (남은 자리 ${Math.max(0, selectedRoom.capacity - selectedRoom.occupied)})`}
        </Button>
      </> : picked && selectedRoom ? <Notice>선택한 인원을 배정할 수 없는 방입니다.</Notice> : null}
      {selectedRoom && canRelease && selectedRoom.active && !picked ? selectedRoom.churches.map(c =>
        <Button key={c.churchId} variant="tinted" disabled={busy || failed || refreshing}
          accessibilityLabel={`${c.churchName} ${selectedRoom.name} 배정 해제`}
          onPress={() => void run(async () => {
            const r = await unassignLodging({ lodgingId: selectedRoom.id, churchId: c.churchId });
            return `${c.churchName} ${r.released}명을 ${selectedRoom.name}에서 뺐습니다. 미배정 목록에서 다시 넣을 수 있습니다`;
          }, "배정을 해제하지 못했습니다. 다시 시도해 주세요.")}>
          {`${c.churchName} ${c.count}명 빼기`}
        </Button>) : null}
    </LodgingRoomDetail>
  </>;
}
