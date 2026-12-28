import { Stack } from "expo-router";
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CampBackground } from "@/components/app/CampBackground";
import { LodgingBoard, LodgingRoomDetail } from "@/components/app/LodgingBoard";
import { Group, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { applyLodgingGenderPlan } from "@/lib/api.gen";
import { apiMessage } from "@/lib/api-message";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { genderLabel, type LodgingSnapshot } from "@/lib/lodging-board-data";
import { listLodgingBoard } from "@/lib/lodging-board-api";
import { buildGenderApplyInput, estimatedGenderDemand, genderPlannerFingerprint, genderPlannerSnapshot, recommendedBoardRooms } from "@/lib/lodging-gender-plan-data";
import { recommendLodgingGenders, type GenderPlanResult } from "@/lib/lodging-gender-plan";
import { isAuthError, signOut, useReadySession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

const TARGET = 80; // recommendation soft target; physical room capacity is a separate hard boundary
type Calculation = { snapshot: LodgingSnapshot; fingerprint: string; result: GenderPlanResult };
const n = (v: number) => v.toLocaleString();

export default function LodgingGenderPlanScreen() {
  const session = useReadySession();
  const admin = session?.role === "admin";
  const staff = admin || session?.role === "staff";
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const toast = useToast();
  const { data, loading, failed, refreshing, reload, refresh, setData } = useApi(listLodgingBoard);
  const snapshot = staff ? data?.simulation : undefined;
  const planner = genderPlannerSnapshot(snapshot);
  const demand = estimatedGenderDemand(snapshot);
  const fp = genderPlannerFingerprint(snapshot);
  const [calculation, setCalculation] = useState<Calculation>();
  const [roomId, setRoomId] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState<"calculate" | "apply">();
  const [message, setMessage] = useState<string>();
  const busy = useRef(false);
  const sameSeason = calculation && calculation.snapshot.seasonId === snapshot?.seasonId;
  const result = sameSeason ? calculation.result : undefined;
  const stale = !!calculation && (!sameSeason || !fp || calculation.fingerprint !== fp);
  const rooms = result?.valid && calculation ? recommendedBoardRooms(calculation.snapshot.rooms, result) : [];
  const selected = rooms.find(r => r.id === roomId);
  const changed = result?.valid ? result.rooms.filter(r => r.changed) : [];
  const canApply = admin && !!planner?.applyAvailable && !!result?.valid && !!changed.length && !stale && !failed && !refreshing && !running;

  const calculate = async () => {
    if (!staff || !snapshot || !planner || !demand || busy.current || failed || refreshing) return;
    busy.current = true;
    setRunning("calculate");
    setCalculation(undefined); setRoomId(undefined); setConfirm(false); setMessage(undefined);
    try {
      const fresh = await listLodgingBoard();
      setData(() => fresh);
      const s = fresh.simulation;
      const details = genderPlannerSnapshot(s);
      const d = estimatedGenderDemand(s);
      const f = genderPlannerFingerprint(s);
      if (!s || !details || !d || !f) throw new Error("최신 숙박 인원 및 방별 실제 배정 성별 정보를 확인할 수 없습니다.");
      if (s.seasonId !== snapshot.seasonId) throw new Error("시즌이 변경되었습니다. 새 시즌의 숙소 정보로 다시 추천하세요.");
      setCalculation({ snapshot: s, fingerprint: f, result: recommendLodgingGenders(details.rooms, d, TARGET) });
    } catch (err) {
      if (isAuthError(err)) void signOut();
      else setMessage(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : apiMessage(err,"최신 자료를 확인하지 못했습니다."));
    } finally {
      busy.current = false; setRunning(undefined);
    }
  };

  const apply = async () => {
    if (!confirm || !canApply || !calculation || !result || busy.current) return;
    busy.current = true; setRunning("apply"); setConfirm(false); setMessage(undefined);
    try {
      const fresh = await listLodgingBoard();
      setData(() => fresh);
      const s = fresh.simulation;
      if (!s || genderPlannerFingerprint(s) !== calculation.fingerprint || !genderPlannerSnapshot(s)?.applyAvailable)
        throw new Error("추천 이후 숙소 또는 신청 인원이 달라졌습니다. 다시 추천하고 확인해 주세요.");
      // The server rechecks admin, active season, snapshot, optimal recommendation and
      // occupants atomically. This request is only reached after explicit confirmation.
      const reply = await applyLodgingGenderPlan(buildGenderApplyInput(s, result, TARGET));
      if (!Number.isSafeInteger(reply.changed) || reply.changed !== result.changes.length)
        throw new Error("변경 결과를 확인할 수 없습니다. 실제 숙소배치를 새로고침한 뒤 확인해 주세요.");
      success();
      const done = `방 ${reply.changed}곳 성별 설정 변경을 확인했습니다. 사람 배정은 변경되지 않았습니다.`;
      setMessage(done); toast.show({ message: done });
      setCalculation(undefined); setRoomId(undefined);
      await reload();
    } catch (err) {
      if (isAuthError(err)) void signOut();
      else setMessage(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : apiMessage(err,"적용 결과를 확인하지 못했습니다. 실제 숙소배치를 새로고침하여 확인하고 다시 추천하세요."));
      setCalculation(undefined);
    } finally {
      busy.current = false; setRunning(undefined);
    }
  };

  return <>
    <CampBackground />
    <Stack.Screen options={{ headerShown: true, title: "층별 숙소 성별 추천", headerBackTitle: "뒤로" }} />
    <ScrollView className="flex-1" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { if (!busy.current) { setConfirm(false); void refresh(); } }} tintColor={colors.primary} />}>
      <View style={readable} className="gap-item">
        <Notice>추천은 방의 성별 지정 계획입니다. 실제 배정된 사람은 이동하거나 삭제하지 않습니다.</Notice>
        {!staff ? <Notice>관리자 또는 접수담당자만 추천을 확인할 수 있습니다.</Notice> : null}
        {loading && !data ? <SkeletonRows /> : null}
        {failed ? <><Notice>최신 자료를 불러오지 못했습니다. 다시 조회 후 추천하세요.</Notice><Button variant="tinted" disabled={!!running} onPress={() => void reload()}>다시 시도</Button></> : null}
        {staff && data && !planner ? <Notice>현재 서버에서 방별 실제 배정 성별 자료를 제공하지 않습니다. 서버 업데이트 후 추천 기능을 사용할 수 있습니다.</Notice> : null}
        {snapshot && planner ? <>
          <Group className="gap-stack p-inset">
            <Text accessibilityRole="header" className="text-xl font-bold">{snapshot.seasonName ?? "현재 시즌"} 숙박 성별 예상</Text>
            {demand ? <>
              <Text className="text-[24px] font-bold">남 {n(demand.M)}명 · 여 {n(demand.F)}명</Text>
              <Text>아임웹 신청 숙박 {n(snapshot.homepage!.lodging)}명 (취소 제외)</Text>
              <Text variant="caption">홈페이지 확정 명단 남 {n(snapshot.homepage!.confirmedMale)}명 · 여 {n(snapshot.homepage!.confirmedFemale)}명 비율을 적용한 예상 인원입니다.</Text>
              {snapshot.homepage!.confirmedUnknown || snapshot.homepage!.unclassified ? <Text variant="caption">확정 성별 미확인 {n(snapshot.homepage!.confirmedUnknown)}명 · 숙박 여부 미분류 {n(snapshot.homepage!.unclassified)}명 별도</Text> : null}
            </> : <Notice>아임웹 신청 숙박 인원 또는 사전접수 확정 명단의 성별 비율이 없어 아직 추천할 수 없습니다.</Notice>}
            <Text className="font-semibold">추천 기준</Text>
            <Text>• 모든 건물에서 같은 층은 동일한 성별</Text>
            <Text>• 교육관은 남녀 층이 번갈아 배정되지 않도록 연속된 구간, 본당은 층별 독립</Text>
            <Text>• 실제 배정 인원 성별은 잠금, 운영하지 않는 방은 제외</Text>
            <Text variant="caption">실제 정원 부족을 우선 최소화한 뒤 목표 충원율 {TARGET}% 기준의 부족과 기존 성별 변경을 줄입니다.</Text>
            <Button disabled={!demand || !planner || failed || refreshing || loading || !!running}
              onPress={() => void calculate()}>{running === "calculate" ? "최신 자료 확인 중…" : "층별 성별 추천 계산"}</Button>
          </Group>
          {!admin ? <Notice>접수담당자는 추천만 확인할 수 있습니다. 실제 성별 설정 적용은 관리자 권한이 필요합니다.</Notice> :
            !planner.applyAvailable ? <Notice>실제 성별 설정 적용은 서버 안전 검증 기능이 준비된 뒤 사용할 수 있습니다.</Notice> : null}
        </> : null}
        {message ? <Notice>{message}</Notice> : null}
        {stale ? <Notice>추천 기준이 달라졌습니다. 최신 자료로 다시 계산하세요. 이전 추천을 실제 배치에 적용할 수 없습니다.</Notice> : null}
        {result ? <Group className="gap-stack p-inset">
          <Text accessibilityRole="header" className="text-xl font-bold">성별 추천 결과 (가상)</Text>
          {!result.valid ? <Notice>{result.reason ?? "현재 층별 성별 규칙과 실제 배정 인원이 충돌하여 추천할 수 없습니다."}</Notice> : <>
            <View className="flex-row flex-wrap justify-between gap-stack rounded-control border border-border p-stack">
              <View style={{flexGrow:1}}><Text variant="caption">남 추천 정원</Text><Text className="text-[24px] font-bold">{n(result.capacity.M)}명</Text><Text variant="caption">예상 {n(result.demand.M)}명 · 목표 {n(result.targetCapacity.M)}명</Text></View>
              <View style={{flexGrow:1}}><Text variant="caption">여 추천 정원</Text><Text className="text-[24px] font-bold">{n(result.capacity.F)}명</Text><Text variant="caption">예상 {n(result.demand.F)}명 · 목표 {n(result.targetCapacity.F)}명</Text></View>
            </View>
            {result.unassigned.M + result.unassigned.F + result.unassigned.unknown > 0 ?
              <Notice>{`예상 부족: 남 ${n(result.unassigned.M)}명 · 여 ${n(result.unassigned.F)}명${result.unassigned.unknown ? ` · 미확인 ${n(result.unassigned.unknown)}명` : ""}`}</Notice> :
              <Text className="font-semibold">예상 숙박 전원 수용 가능한 방 성별 구성입니다.</Text>}
            <Text>기존 성별 설정에서 변경되는 방 {n(result.changes.length)}곳</Text>
            <View className="gap-stack">
              {result.floors.map(f => <View key={JSON.stringify([f.building,f.floor])}
                className="flex-row items-center justify-between rounded-control border border-border p-stack gap-stack">
                <View className="flex-1"><Text className="font-semibold">{f.building} · {f.floor}</Text>
                  <Text variant="caption">방 {n(f.roomCount)}곳 / 정원 {n(f.capacity)}명{f.locked ? " · 배정 잠금" : ""}</Text></View>
                <Text className="font-bold" style={{color:f.gender === "M" ? "#4388bd" : "#c35b8b"}}>{f.gender === "M" ? "남자" : "여자"}</Text>
              </View>)}
            </View>
          </>}
          {result.warnings.map((w,i) => <Notice key={i}>{w}</Notice>)}
        </Group> : null}
        {result?.valid ? <>
          <Notice>아래 카드는 실제 방과 현재 배정 인원 수를 유지하고, 추천 성별만 표시합니다. 이름·교회별 예상 배정은 표시하지 않습니다.</Notice>
          <LodgingBoard rooms={rooms} recommendation onRoomPress={r => setRoomId(r.id)} />
          {admin ? <Group className="gap-stack p-inset">
            <Text accessibilityRole="header" className="text-xl font-bold">실제 숙소 성별 적용</Text>
            {!changed.length ? <Notice>추천과 현재 성별 설정이 같습니다. 변경할 방이 없습니다.</Notice> : null}
            {!planner?.applyAvailable ? <Notice>서버 안전 검증 기능 미사용 상태입니다. 실제 변경 버튼은 비활성화됩니다.</Notice> : null}
            {confirm && canApply ? <>
              <Notice>{`다음 ${changed.length}곳의 방 성별 설정을 실제로 변경합니다. 기존 배정 인원과 다른 성별이 생기면 서버가 전체 변경을 거부합니다.`}</Notice>
              {result.unassigned.M + result.unassigned.F + result.unassigned.unknown > 0 ? <Notice>{`이 추천으로도 예상 남 ${n(result.unassigned.M)}명 · 여 ${n(result.unassigned.F)}명${result.unassigned.unknown ? ` · 미확인 ${n(result.unassigned.unknown)}명` : ""}을 수용하지 못할 수 있습니다. 적용해도 추가 인원 배정은 되지 않습니다.`}</Notice> : null}
              {changed.map(r => <View key={r.roomId} className="gap-inline rounded-control border border-border p-stack">
                <Text className="font-semibold">{r.building ?? "건물 미확인"} {r.floor ?? "층 미확인"} · {r.name}</Text>
                <Text>{genderLabel(r.currentGender)} → {genderLabel(r.gender)}</Text>
              </View>)}
              <Button onPress={() => void apply()}>확인 후 실제 성별 설정 적용</Button>
              <Button variant="ghost" onPress={() => setConfirm(false)}>취소</Button>
            </> : <Button disabled={!canApply} className={!canApply ? "opacity-50" : undefined}
              onPress={() => setConfirm(true)}>{running === "apply" ? "적용 확인 중…" : "실제 성별 설정 적용…"}</Button>}
          </Group> : null}
        </> : null}
      </View>
    </ScrollView>
    <LodgingRoomDetail room={selected} onClose={() => setRoomId(undefined)} simulation />
  </>;
}
