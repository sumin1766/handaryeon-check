import { useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Badge, Group, Notice, SectionTitle, Chips } from "@/components/app/parts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { boardTotals, buildingLabel, floorLabel, genderLabel, groupRooms, type BoardRoom } from "@/lib/lodging-board-data";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";

export type WaitingGroup = { churchId: string; churchName: string; gender: string | null; count: number };
export type RoomChoice = (room: BoardRoom) => boolean;
const tone = (gender: string | null, dark: boolean) =>
  gender === "M" ? { backgroundColor: dark ? "#102638" : "#e1f2fb", borderColor: dark ? "#4a7599" : "#7ebcde", textColor: dark ? "#b5dcff" : "#144b79" } :
  gender === "F" ? { backgroundColor: dark ? "#391c2d" : "#fce7f0", borderColor: dark ? "#9d617d" : "#e5a9c0", textColor: dark ? "#ffd6e6" : "#9f315a" } :
  { backgroundColor: dark ? "#292b30" : "#eceff2", borderColor: dark ? "#5e6470" : "#c5cbd2", textColor: dark ? "#d0d4db" : "#4c5564" };

export function LodgingGauge({ label, occupied, capacity, gender, showTarget = false }: { label: string; occupied: number; capacity: number; gender?: "M" | "F"; showTarget?: boolean }) {
  const colors = useThemeColors();
  const pct = capacity > 0 ? occupied / capacity * 100 : 0;
  const fill = occupied > capacity ? colors.destructive : gender === "M" ? "#4388bd" : gender === "F" ? "#c35b8b" : colors.primary;
  return <View className="gap-inline">
    <View className="flex-row justify-between gap-stack">
      <Text className="text-[13px] font-semibold">{label}</Text>
      <Text className="text-[13px]">{occupied.toLocaleString()} / {capacity.toLocaleString()}명 · {capacity > 0 ? pct.toFixed(1) + "%" : "-"}</Text>
    </View>
    <View className="h-[9px] overflow-hidden rounded-full bg-secondary">
      <View style={{ backgroundColor: fill, width: Math.min(100, Math.max(0, pct)) + "%" as `${number}%`, height: "100%" }} />
      {showTarget && capacity > 0 ? <View style={{ position: "absolute", left: "80%", height: "100%", width: 2, backgroundColor: colors.foreground }} /> : null}
    </View>
  </View>;
}

function RoomCard({ room, onPress, dim }: { room: BoardRoom; onPress: () => void; dim: boolean }) {
  const dark = useAppColorScheme() === "dark";
  const colors = useThemeColors();
  const c = tone(room.gender, dark);
  const pct = room.capacity > 0 ? room.occupied / room.capacity * 100 : 0;
  const over = room.capacity > 0 && room.occupied > room.capacity;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`${buildingLabel(room)} ${floorLabel(room)} ${room.name}, ${genderLabel(room.gender)}, ${room.occupied}명 / 정원 ${room.capacity}명${!room.active ? ", 닫힘" : ""}`}
    accessibilityHint="방 상세 보기"
    onPress={onPress}
    style={{ flex: 1, minWidth: 0, borderRadius: 9, padding: 12, borderWidth: 2, borderColor: c.borderColor, backgroundColor: c.backgroundColor, opacity: dim || !room.active ? 0.46 : 1 }}>
    <View className="flex-row flex-wrap items-center justify-between gap-inline">
      <Text className="min-w-0 flex-1 text-[14px] font-bold" numberOfLines={2}>{room.name}</Text>
      <Text style={{ color: c.textColor }} className="text-[11px] font-semibold">{genderLabel(room.gender)}</Text>
    </View>
    {!room.active ? <Text className="text-[11px] font-semibold">닫힘</Text> : null}
    {room.genderRecommendation ? <Text className="text-[11px] font-semibold" style={{ color: c.textColor }}>
      {room.genderRecommendation.changed ? `${genderLabel(room.genderRecommendation.before)} → ${genderLabel(room.gender)} (추천)` : `${genderLabel(room.gender)} 유지`}
      {room.genderRecommendation.locked ? " · 배정 잠금" : ""}
    </Text> : null}
    <View className="flex-row flex-wrap items-baseline gap-inline">
      <Text className="text-[22px] font-bold" style={{ color: over ? colors.destructive : colors.foreground }}>{room.occupied}</Text>
      <Text className="text-[12px]">/ {room.capacity}</Text>
      <Text className="text-[11px] font-semibold">{room.capacity > 0 ? pct.toFixed(1) + "%" : "-"}</Text>
    </View>
    <View style={{ height: 6, marginTop: 4, borderRadius: 3, backgroundColor: colors.background, overflow: "hidden" }}>
      <View style={{ backgroundColor: over ? colors.destructive : colors.primary, height: 6, width: Math.max(0, Math.min(100, pct)) + "%" as `${number}%` }} />
    </View>
    <Text className="mt-inline text-[11px]" style={{ color: over ? colors.destructive : c.textColor }}>{over ? `초과 ${room.occupied - room.capacity}명` : `남은 ${Math.max(0, room.capacity - room.occupied)}명`}</Text>
    {room.targetBeds !== undefined ? <Text className="text-[11px] font-semibold">가상 목표 {room.targetPct}% · {room.targetBeds}명</Text> : null}
    {room.note ? <Text className="text-[11px]" numberOfLines={2}>{room.note}</Text> : null}
  </Pressable>;
}

function GenderRoomSummary({ rooms }: { rooms: readonly BoardRoom[] }) {
  const dark = useAppColorScheme() === "dark";
  const active = rooms.filter(r => r.active);
  return <View className="flex-row flex-wrap gap-stack">
    {(["M","F"] as const).map(g => {
      const next = active.filter(r => r.gender === g);
      const before = active.filter(r => r.genderRecommendation?.before === g);
      const capacity = (rs: readonly BoardRoom[]) => rs.reduce((sum,r) => sum+r.capacity,0);
      const c = tone(g,dark);
      return <View key={g} style={{flexGrow:1,backgroundColor:c.backgroundColor,borderColor:c.borderColor,borderWidth:1,borderRadius:8,padding:8}}>
        <Text className="font-bold" style={{color:c.textColor}}>{genderLabel(g)} 추천 {next.length}실 · {capacity(next)}명</Text>
        <Text variant="caption">현재 {before.length}실 · {capacity(before)}명</Text>
      </View>
    })}
  </View>;
}

export function LodgingBoard({ rooms, canChoose, onRoomPress, simulation = false, summary, estimated = false, recommendation = false }: {
  rooms: readonly BoardRoom[];
  canChoose?: RoomChoice;
  onRoomPress: (room: BoardRoom) => void;
  simulation?: boolean;
  summary?: { M: number; F: number; unknown?: number; targetBeds?: number };
  estimated?: boolean;
  recommendation?: boolean;
}) {
  const [search, setSearch] = useState("");
  const total = boardTotals(rooms);
  const grouped = useMemo(() => groupRooms(rooms), [rooms]);
  const { width, fontScale } = useWindowDimensions();
  const columns = Math.max(1, Math.min(3, Math.floor((Math.min(width - 40, 640) + 8) / (fontScale > 1.25 ? 220 : 150))));
  const query = search.trim().toLowerCase();
  const match = (room: BoardRoom) => !query || [room.name, room.building, room.floor, ...room.churches.map(g => g.churchName)].some(t => t?.toLowerCase().includes(query));
  return <View className="gap-item">
    <Input accessibilityLabel={recommendation ? "숙소 검색" : "숙소 또는 교회 검색"} placeholder={recommendation ? "숙소 검색…" : "숙소 / 교회 검색…"} value={search} onChangeText={setSearch} />
    <Group className="gap-item p-inset">
      <View className="flex-row flex-wrap justify-between gap-stack">
        <View><Text variant="caption">전체 정원</Text><Text className="text-[22px] font-bold">{total.capacity.toLocaleString()}명</Text></View>
        <View><Text variant="caption">{recommendation ? "현재 배정" : "배정"}</Text><Text className="text-[22px] font-bold">{total.occupied.toLocaleString()}명</Text></View>
        <View><Text variant="caption">남은 자리</Text><Text className="text-[22px] font-bold">{(total.capacity - total.occupied).toLocaleString()}명</Text></View>
      </View>
      {recommendation ? <GenderRoomSummary rooms={rooms} /> : null}
      <Text variant="caption">{recommendation ? "현재 사용" : "사용"} 방 {total.used} / 열린 방 {total.open}곳</Text>
      <LodgingGauge label={recommendation ? "현재 전체 배정" : "전체"} occupied={total.occupied} capacity={total.capacity} showTarget={!simulation && !recommendation} />
      {simulation && summary ? <>
        <Text className="text-[13px] font-semibold">{estimated ? "예상 " : ""}남자 {summary.M}명 · 여자 {summary.F}명</Text>
        <Text variant="caption">목표 배정 가능 {summary.targetBeds ?? 0}명{estimated ? "" : ` · 성별 미확인 ${summary.unknown ?? 0}명`}</Text>
      </> : summary ? <Text variant="caption">남녀 실제 배정 인원 · 성별 미확인 {summary.unknown ?? 0}명</Text> : <Text variant="caption">성별별 방 정원 기준 (공용방 별도)</Text>}
      <LodgingGauge label={recommendation ? "현재 배정 / 남 추천 정원" : summary ? "남자" : "남자 지정 방"} occupied={summary?.M ?? total.M.occupied} capacity={total.M.capacity} gender="M" showTarget={!simulation && !recommendation} />
      <LodgingGauge label={recommendation ? "현재 배정 / 여 추천 정원" : summary ? "여자" : "여자 지정 방"} occupied={summary?.F ?? total.F.occupied} capacity={total.F.capacity} gender="F" showTarget={!simulation && !recommendation} />
      {grouped.map(({ name, floors }) => {
        const t = boardTotals(floors.flatMap(f => f.rooms));
        return <View key={name} className="gap-inline rounded-control border border-border p-stack">
          <Text className="text-[14px] font-semibold">{name}</Text>
          {recommendation ? <GenderRoomSummary rooms={floors.flatMap(f => f.rooms)} /> : null}
          <Text variant="caption">정원 {t.capacity}명 / {recommendation ? "현재 배정" : "배정"} {t.occupied}명 / 남은 자리 {t.capacity - t.occupied}명</Text>
        </View>;
      })}
    </Group>
    {query ? <Text variant="caption">검색 일치 방 {rooms.filter(match).length}곳</Text> : null}
    {grouped.map(({ name, floors }) => <View key={name} className="gap-stack">
      <Text accessibilityRole="header" className="text-lg font-bold">{name}</Text>
      {floors.map(f => <View key={f.name} className="gap-stack">
        <Text className="text-[13px] font-semibold text-muted-foreground">{f.name}</Text>
        {recommendation ? <GenderRoomSummary rooms={f.rooms} /> : null}
        {Array.from({ length: Math.ceil(f.rooms.length / columns) }, (_, i) => (
          <View key={i} className="flex-row gap-stack">
            {f.rooms.slice(i * columns, (i + 1) * columns).map(room => <RoomCard key={room.id} room={room} onPress={() => onRoomPress(room)}
              dim={!match(room) || (canChoose ? !canChoose(room) : false)} />)}
            {Array.from({ length: Math.max(0, columns - f.rooms.slice(i * columns, (i + 1) * columns).length) }, (_, i) => <View key={`empty-${i}`} style={{ flex: 1 }} />)}
          </View>
        ))}
      </View>)}
    </View>)}
    {rooms.length === 0 ? <Notice>등록된 방이 없습니다. 방은 웹 설정에서 추가합니다.</Notice> : null}
  </View>;
}

export function WaitingPanel({ waiting, picked, onPick, simulation, estimated = false }: {
  waiting: readonly WaitingGroup[];
  picked?: WaitingGroup;
  onPick?: (group: WaitingGroup) => void;
  simulation?: boolean;
  estimated?: boolean;
}) {
  const [sort, setSort] = useState<"desc" | "asc" | "name">("desc");
  const dark = useAppColorScheme() === "dark";
  const groups = [...waiting].sort((a, b) => sort === "name" ? a.churchName.localeCompare(b.churchName, "ko") :
    (sort === "desc" ? b.count - a.count : a.count - b.count) || a.churchName.localeCompare(b.churchName, "ko"));
  const count = (g: "M"|"F"|null) => groups.filter(x => g === null ? x.gender !== "M" && x.gender !== "F" : x.gender === g).reduce((n,x) => n+x.count,0);
  return <Group className="gap-stack p-inset">
    <Text accessibilityRole="header" className="text-lg font-bold">{estimated ? "가상 미배치 예상 인원" : simulation ? "가상 미배치 교회" : "미배치 교회"}</Text>
    <Text className="text-[14px]">남 {count("M")}명 · 여 {count("F")}명{count(null) ? ` · 미확인 ${count(null)}명` : ""}</Text>
    {!estimated ? <Chips options={[{ label: "많은 순", value: "desc" }, { label: "적은 순", value: "asc" }, { label: "교회 가나다", value: "name" }]} value={sort} onChange={setSort} /> : null}
    {(["M","F",null] as const).map(g => {
      const entries = groups.filter(x => g === null ? x.gender !== "M" && x.gender !== "F" : x.gender === g);
      if (!entries.length) return null;
      return <View key={g ?? "unknown"} className="gap-inline">
        <SectionTitle>{`${g ? genderLabel(g) : "성별 미확인"} ${count(g)}명`}</SectionTitle>
        {entries.map(group => {
          const selected = picked?.churchId === group.churchId && picked.gender === group.gender;
          const c = tone(g, dark);
          const contents = <><Text className="min-w-0 flex-1 text-[14px] font-semibold">{group.churchName}</Text><Text style={{ color: c.textColor }} className="text-[14px] font-bold">{group.count}명</Text>{selected ? <Badge tone="accent">선택됨</Badge> : null}</>;
          const style = { borderRadius: 8, borderWidth: selected ? 2 : 1, borderColor: c.borderColor, backgroundColor: c.backgroundColor };
          return onPick && g ? <Pressable accessibilityRole="button" accessibilityState={{ selected }} key={JSON.stringify([group.churchId, group.gender])}
            onPress={() => onPick(group)} className="min-h-[48px] flex-row items-center gap-stack p-stack" style={style}>{contents}</Pressable>
            : <View key={JSON.stringify([group.churchId, group.gender])} className="min-h-[48px] flex-row items-center gap-stack p-stack" style={style}>{contents}</View>;
        })}
      </View>;
    })}
    {groups.length === 0 ? <Notice>미배치 숙박 인원이 없습니다.</Notice> : null}
  </Group>;
}

export function LodgingRoomDetail({ room, onClose, children, simulation = false, estimated = false }: { room?: BoardRoom; onClose: () => void; children?: ReactNode; simulation?: boolean; estimated?: boolean }) {
  const colors = useThemeColors();
  return <Modal visible={!!room} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <SafeAreaView style={{flex:1, backgroundColor: colors.background}}>
      <View className="flex-row items-center justify-between border-b border-border px-inset py-stack">
        <Text accessibilityRole="header" className="flex-1 text-xl font-bold">{room?.name ?? ""}</Text>
        <Button variant="ghost" onPress={onClose}>닫기</Button>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        {room ? <View className="gap-item">
          <Text variant="caption">{buildingLabel(room)} · {floorLabel(room)} · {room.active ? "열림" : "닫힘"}</Text>
          {simulation ? <Notice>가상 결과입니다. 실제 숙소 배정은 변경되지 않습니다.</Notice> : null}
          <LodgingGauge label={genderLabel(room.gender)} occupied={room.occupied} capacity={room.capacity} />
          {room.targetBeds !== undefined ? <Text>목표 {room.targetPct}% · {room.targetBeds}명</Text> : null}
          {room.note ? <Text>{room.note}</Text> : null}
          {room.genderRecommendation ? <View className="gap-stack rounded-card border border-border p-inset">
            <Text className="font-semibold">현재 {genderLabel(room.genderRecommendation.before)} → 추천 {genderLabel(room.gender)}</Text>
            <Text variant="caption">현재 실제 배정 {room.occupied}명 · {room.genderRecommendation.locked ? "배정 인원 성별로 잠금" : "성별 설정 추천"}입니다. 사람을 배정하거나 이동하지 않습니다.</Text>
          </View> : <>
          <SectionTitle>{estimated ? "가상 배치 예상 인원" : simulation ? "가상 배치 교회" : "배치 교회"}</SectionTitle>
          {room.churches.length ? <Group className="gap-stack p-inset">
            {room.churches.map(group => <View key={group.churchId} className="flex-row items-center justify-between gap-item"><Text className="min-w-0 flex-1">{group.churchName}</Text><Text>{group.count}명</Text></View>)}
          </Group> : <Notice>배치된 인원이 없습니다.</Notice>}
          </>}
          {children}
        </View> : null}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
