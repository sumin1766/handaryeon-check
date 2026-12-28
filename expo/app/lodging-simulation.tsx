import { Stack } from "expo-router";
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CampBackground } from "@/components/app/CampBackground";
import { LodgingBoard, LodgingRoomDetail, WaitingPanel } from "@/components/app/LodgingBoard";
import { RateSlider } from "@/components/app/RateSlider";
import { Chips, Group, LoadFailed, Notice, SkeletonRows } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { apiMessage } from "@/lib/api-message";
import { readable } from "@/lib/layout";
import { groupRooms, simulatedBoardRooms, snapshotFingerprint, type LodgingSnapshot } from "@/lib/lodging-board-data";
import {
  calculateEstimatedLodgingGroups, calculateLodgingSimulation, DEFAULT_LODGING_SIMULATION_RATE,
  hasConfirmedLodgingRatio, hasHomepageLodgingSource, homepageRatioBasis, validSimulationRate, type EstimatedLodgingGroups, type SimulationResult,
} from "@/lib/lodging-simulation";
import { listLodgingBoard } from "@/lib/lodging-board-api";
import { isAuthError, signOut } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

type RateDraft = Record<string, string>;
type SimulationSource = "homepage" | "roster";
const defaultRate = String(DEFAULT_LODGING_SIMULATION_RATE);
const owns = (draft: RateDraft, key: string) => Object.prototype.hasOwnProperty.call(draft, key);
const readDraft = (draft: RateDraft, key: string, fallback: string) => owns(draft, key) ? draft[key] : fallback;
class SimulationInputError extends Error {}
function parseRate(text: string): number {
  const rate = /^\d{1,3}$/.test(text) ? Number(text) : NaN;
  if (!validSimulationRate(rate)) throw new SimulationInputError("충원율은 0~100 사이의 정수로 입력하세요.");
  return rate;
}
function displayRate(value: string, fallback?: string): number {
  const parsed = value === "" ? NaN : Number(value);
  const inherited = fallback === undefined ? NaN : Number(fallback);
  return validSimulationRate(parsed) ? parsed : validSimulationRate(inherited) ? inherited : DEFAULT_LODGING_SIMULATION_RATE;
}
function RateField({label, value, onChange, placeholder, disabled = false, inheritable = false}: {
  label: string; value: string; onChange: (s: string) => void; placeholder?: string; disabled?: boolean; inheritable?: boolean;
}) {
  const sliderValue = displayRate(value,placeholder);
  const hasInvalid = value !== "" && (!/^\d{1,3}$/.test(value) || !validSimulationRate(Number(value)));
  return <View className="gap-inline rounded-control border border-border px-stack py-stack">
    <View className="flex-row items-center gap-stack">
      <Text className="min-w-0 flex-1 text-[15px] font-semibold">{label}</Text>
      {inheritable && value === "" ? <Text variant="caption">기본값</Text> : null}
      <Input keyboardType="number-pad" maxLength={3} placeholder={placeholder} accessibilityLabel={`${label} 충원율`}
        editable={!disabled} value={value} onChangeText={onChange} className="w-[78px] text-right" />
      <Text>%</Text>
    </View>
    <RateSlider label={`${label} 충원율 슬라이더`} value={sliderValue} disabled={disabled} onChange={n => onChange(String(n))} />
    <View className="flex-row justify-between items-center">
      <Text className="text-[11px] text-muted-foreground">0%</Text>
      {inheritable && value !== "" ? <Button variant="ghost" disabled={disabled} onPress={() => onChange("")}>건물 기본값 사용</Button> : <Text className="text-[11px] text-muted-foreground">{inheritable ? "건물별 기본값 적용" : "1% 단위"}</Text>}
      <Text className="text-[11px] text-muted-foreground">100%</Text>
    </View>
    {hasInvalid ? <Text className="text-[12px] text-destructive">0~100 사이의 정수를 입력하거나 슬라이더를 조정하세요.</Text> : null}
  </View>;
}
type Calculation = { snapshot: LodgingSnapshot; result: SimulationResult; source: SimulationSource; estimate?: EstimatedLodgingGroups };

function HomepageBasis({snapshot, estimate}: {snapshot: LodgingSnapshot; estimate?: EstimatedLodgingGroups}) {
  const homepage = snapshot.homepage;
  if (!hasHomepageLodgingSource(homepage)) {
    return <Notice>홈페이지 신청 숙박 자료를 확인할 수 없습니다. 최신 서버에서 다시 조회하거나 등록 명단 기준을 선택하세요.</Notice>;
  }
  return <View className="gap-stack rounded-card border border-primary/40 bg-primary/5 p-inset">
    <Text variant="caption">아임웹 신청 숙박 인원 (취소 제외)</Text>
    <Text className="text-[28px] font-bold">{homepage.lodging.toLocaleString()}명</Text>
    <Text variant="caption">홈페이지 사전접수 확정 숙박 명단: 남 {homepage.confirmedMale}명 · 여 {homepage.confirmedFemale}명 · 미확인 {homepage.confirmedUnknown}명</Text>
    {estimate ? <>
      <Text className="text-[14px] font-semibold">확정 명단 비율 남 {estimate.malePercent.toFixed(1)}% · 여 {(100-estimate.malePercent).toFixed(1)}%</Text>
      <Text className="text-[17px] font-bold">예상 남 {estimate.male.toLocaleString()}명 · 여 {estimate.female.toLocaleString()}명</Text>
    </> : <Notice>확정 명단 남녀 비율 확인 후 계산할 수 있습니다. 등록 명단 기준은 지금도 계산할 수 있습니다.</Notice>}
    {homepage.unclassified > 0 ? <Text variant="caption">숙박 여부 미분류 {homepage.unclassified}명은 예상 숙박 인원과 별도입니다.</Text> : null}
    <Text variant="caption">성별 분포는 실제 신청자 성별 명단이 아니라, 확정 명단의 같은 비율로 환산한 예상치입니다.</Text>
  </View>;
}

/** Simulation never writes or calls an external model: only a fresh read and a pure local solver. */
export default function LodgingSimulationScreen() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { data, failed, loading, refreshing, reload, refresh, setData } = useApi(listLodgingBoard);
  const snapshot = data?.simulation;
  const [source, setSource] = useState<SimulationSource>("homepage");
  const [allRate, setAllRate] = useState(defaultRate);
  const [buildingRates, setBuildingRates] = useState<RateDraft>({});
  const [roomRates, setRoomRates] = useState<RateDraft>({});
  const [editRooms, setEditRooms] = useState(false);
  const [calculation, setCalculation] = useState<Calculation>();
  const [roomId, setRoomId] = useState<string>();
  const [calculating, setCalculating] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string>();
  const scope = useRef<string | undefined>(undefined);
  const key = snapshot?.seasonId;
  const grouped = snapshot ? groupRooms(snapshot.rooms) : [];
  const effectiveBuild = scope.current === key ? buildingRates : {};
  const effectiveRoom = scope.current === key ? roomRates : {};
  const currentEstimate = snapshot && hasHomepageLodgingSource(snapshot.homepage) && hasConfirmedLodgingRatio(snapshot.homepage)
    ? calculateEstimatedLodgingGroups(snapshot.homepage.lodging, homepageRatioBasis(snapshot.homepage)) : undefined;
  const clearResult = () => { setCalculation(undefined); setRoomId(undefined); setError(undefined); };
  const prepareEdit = () => {
    const same = scope.current === key;
    if (!same) {
      scope.current = key;
      setBuildingRates({});
      setRoomRates({});
    }
    clearResult();
    return same;
  };
  const setBuilding = (name: string, value: string) => {
    const same = prepareEdit();
    setBuildingRates(prev => ({ ...(same ? prev : {}), [name]: value }));
  };
  const setRoom = (id: string, value: string) => {
    const same = prepareEdit();
    setRoomRates(prev => ({ ...(same ? prev : {}), [id]: value }));
  };
  const applyAll = () => {
    try {
      parseRate(allRate);
      prepareEdit();
      setBuildingRates(Object.fromEntries(grouped.map(g => [g.name, allRate])));
      setRoomRates({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "충원율을 확인하세요.");
    }
  };
  const calculate = async () => {
    if (!snapshot || failed || refreshing || busy.current || (source === "homepage" && !currentEstimate)) return;
    busy.current = true;
    setCalculating(true);
    clearResult();
    try {
      for (const g of grouped) parseRate(readDraft(effectiveBuild, g.name, defaultRate));
      for (const room of snapshot.rooms) if (room.active && owns(effectiveRoom, room.id) && effectiveRoom[room.id] !== "") parseRate(effectiveRoom[room.id]);
      const fresh = await listLodgingBoard();
      if (!fresh.simulation) throw new SimulationInputError("서버에서 최신 가상 배치 자료를 제공하지 않습니다.");
      setData(() => fresh);
      const current = fresh.simulation;
      if (current.seasonId !== snapshot.seasonId) throw new SimulationInputError("시즌이 변경되었습니다. 새 시즌의 충원율을 확인하고 다시 계산해 주세요.");
      const freshRooms = groupRooms(current.rooms);
      const oldRoomList = JSON.stringify(snapshot.rooms.map(r => [r.id, r.building, r.capacity, r.active, r.gender]));
      const newRoomList = JSON.stringify(current.rooms.map(r => [r.id, r.building, r.capacity, r.active, r.gender]));
      if (oldRoomList !== newRoomList) throw new SimulationInputError("숙소 목록이 변경되었습니다. 변경된 숙소별 충원율을 확인한 후 다시 계산해 주세요.");
      const rates = Object.fromEntries(freshRooms.map(g => [g.name, parseRate(readDraft(effectiveBuild, g.name, defaultRate))]));
      const overrides = Object.fromEntries(current.rooms.filter(r => r.active && owns(effectiveRoom, r.id) && effectiveRoom[r.id] !== "").map(r => [r.id, parseRate(effectiveRoom[r.id])]));
      // Always use the refreshed Imweb count and linked-confirmed ratio, never the prior render's estimate.
      const estimate = source === "homepage" && hasHomepageLodgingSource(current.homepage) && hasConfirmedLodgingRatio(current.homepage)
        ? calculateEstimatedLodgingGroups(current.homepage.lodging, homepageRatioBasis(current.homepage)) : undefined;
      if (source === "homepage" && !estimate) throw new SimulationInputError("최신 홈페이지 신청 숙박 자료 및 확정 성별 비율을 확인한 후 계산할 수 있습니다. 등록 명단 기준도 선택할 수 있습니다.");
      const result = calculateLodgingSimulation(current.rooms, estimate?.groups ?? current.groups, rates, overrides);
      setCalculation({ snapshot: current, result, source, estimate });
    } catch (err) {
      if (isAuthError(err)) void signOut();
      else setError(err instanceof SimulationInputError ? err.message : apiMessage(err, "최신 등록 인원을 확인하지 못했습니다. 다시 시도해 주세요."));
    } finally {
      busy.current = false;
      setCalculating(false);
    }
  };
  const result = calculation?.snapshot.seasonId === key && calculation?.source === source ? calculation?.result : undefined;
  const board = result && calculation ? simulatedBoardRooms(calculation.snapshot.rooms, result) : [];
  const selected = board.find(r => r.id === roomId);
  const stale = !!snapshot && !!calculation && snapshotFingerprint(snapshot) !== snapshotFingerprint(calculation.snapshot);
  const estimated = calculation?.source === "homepage";

  return <>
    <CampBackground />
    <Stack.Screen options={{ headerShown: true, title: "가상 배치 계산", headerBackTitle: "뒤로" }} />
    <ScrollView className="flex-1" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { if (!busy.current) void refresh(); }} tintColor={colors.primary} />}>
      <View style={readable} className="gap-item">
        <Notice>가상 계산 전용입니다. 홈페이지 신청 숙박 인원 및 확정 명단 성별 비율을 기준으로 예상 배치합니다. 실제 배정은 저장하거나 변경하지 않습니다.</Notice>
        {loading && !data ? <SkeletonRows /> : null}
        {failed ? <><Notice>최신 자료를 확인하지 못했습니다. 다시 불러온 후 계산하세요.</Notice><Button variant="tinted" onPress={() => void reload()}>다시 시도</Button></> : null}
        {data && !snapshot ? <LoadFailed what="가상 배치 자료 (서버 업데이트 필요)" onRetry={() => void reload()} /> : null}
        {snapshot ? <>
          <Text variant="caption">{snapshot.seasonName ?? "현재 시즌"} · 인원 계산 기준</Text>
          <Group className="gap-stack p-inset">
            {calculating ? <Text className="font-semibold">{source === "homepage" ? "홈페이지 신청 기준(예상)" : "등록 명단 기준"}</Text> :
              <Chips options={[{value:"homepage",label:"홈페이지 신청 기준(예상)"},{value:"roster",label:"등록 명단 기준"}]} value={source} onChange={s => { setSource(s); clearResult(); }} />}
            {source === "homepage" ? <HomepageBasis snapshot={snapshot} estimate={currentEstimate} /> :
              <Notice>등록 명단의 실제 숙박 인원 기준입니다. 미제출·미등록 인원은 제외하며, 성별 미확인 인원은 가상 미배치로 남깁니다.</Notice>}
          </Group>
          <Group className="gap-item p-inset">
            <Text accessibilityRole="header" className="text-xl font-bold">숙소별 목표 충원율</Text>
            <RateField label="전체 일괄 적용" value={allRate} disabled={calculating} onChange={setAllRate} />
            <Button variant="tinted" disabled={calculating} onPress={applyAll}>전체 적용</Button>
            {grouped.map(g => <RateField key={g.name} label={g.name} value={readDraft(effectiveBuild,g.name,defaultRate)} onChange={s => setBuilding(g.name,s)} disabled={calculating} />)}
            <Button variant="ghost" disabled={calculating} onPress={() => setEditRooms(v => !v)}>{editRooms ? "방별 설정 접기" : "방별 충원율 상세 설정"}</Button>
            {editRooms ? grouped.map(g => <View key={g.name} className="gap-stack">
              <Text className="font-semibold">{g.name}</Text>
              {g.floors.flatMap(f => f.rooms.filter(r => r.active).map(r => <RateField key={r.id} label={`${f.name} · ${r.name}`}
                value={readDraft(effectiveRoom,r.id,"")} placeholder={readDraft(effectiveBuild,g.name,defaultRate)} onChange={s => setRoom(r.id,s)} disabled={calculating} inheritable />))}
            </View>) : null}
            <Text variant="caption">정원 × 입력 비율의 소수점 이하는 버립니다. 방별 비율을 비우거나 기본값 사용을 누르면 건물별 비율을 적용합니다. 0%는 가상 배치하지 않습니다.</Text>
            <Button disabled={calculating || failed || refreshing || loading || (source === "homepage" && !currentEstimate)} onPress={() => void calculate()}>{calculating ? "최신 등록 인원 확인 및 계산 중…" : "가상 배치 계산"}</Button>
            {error ? <Notice>{error}</Notice> : null}
          </Group>
          {result ? <>
            {stale || failed ? <Notice>등록 인원 또는 숙소 정보가 달라졌을 수 있습니다. 아래 결과는 이전 계산이며 현재 자료는 다시 계산하세요.</Notice> : null}
            <Group className="gap-stack p-inset">
              <Text accessibilityRole="header" className="text-xl font-bold">가상 배치 결과</Text>
              {estimated ? <>
                <Text>홈페이지 숙박 예상 남 {result.total.M}명 · 여 {result.total.F}명</Text>
                <Text variant="caption">계산 당시 확정 명단 남 {calculation?.estimate?.namedMale}명 · 여 {calculation?.estimate?.namedFemale}명 비율</Text>
              </> : <Text>등록 숙박 남 {result.total.M}명 · 여 {result.total.F}명 · 미확인 {result.total.unknown}명</Text>}
              <Text className="text-[24px] font-bold">사용 {result.usedRooms} / 열린 방 {result.openRooms}개</Text>
              <Text>목표 충원 완료 {result.targetFilledRooms}개 · 목표 인원 {result.targetBeds}명</Text>
              <Text>남자 배치 {result.assigned.M}명 · 미배치 {result.unassigned.M}명</Text>
              <Text>여자 배치 {result.assigned.F}명 · 미배치 {result.unassigned.F}명</Text>
              {!estimated ? <Text>성별 미확인 {result.unassigned.unknown}명 미배치</Text> : null}
            </Group>
            <LodgingBoard rooms={board} simulation estimated={estimated} summary={{...result.assigned, unknown: result.unassigned.unknown, targetBeds: result.targetBeds}}
              onRoomPress={r => setRoomId(r.id)} />
            <WaitingPanel waiting={result.remaining} simulation estimated={estimated} />
          </> : <Notice>목표 충원율을 정하고 계산을 누르면 실제 숙소배치 화면과 같은 방 카드 및 미배치 목록으로 결과를 표시합니다.</Notice>}
        </> : null}
      </View>
    </ScrollView>
    <LodgingRoomDetail room={selected} onClose={() => setRoomId(undefined)} simulation estimated={estimated} />
  </>;
}
