// 지난 캠프 사용자 제공 토이론 셋팅표 원본의 두 길이별 롤 개수.
// 숙소 정원/배정에 영향을 주지 않는 참고 자료. 미확인 숙소의 개수를 추정하지 않는다.
export type ToilorReference = {
  building: "본당" | "교육관";
  sourceName: string;
  rolls50: number;
  rolls60: number;
  roomNames: readonly string[];
};

export const TOILOR_REFERENCE: readonly ToilorReference[] = [
  { building: "본당", sourceName: "101호", rolls50: 2, rolls60: 2, roomNames: ["101호"] },
  { building: "본당", sourceName: "102호", rolls50: 1, rolls60: 1, roomNames: ["102호"] },
  { building: "본당", sourceName: "103호", rolls50: 2, rolls60: 2, roomNames: ["103호"] },
  { building: "본당", sourceName: "104호", rolls50: 2, rolls60: 2, roomNames: ["104호"] },
  { building: "본당", sourceName: "새가족교육", rolls50: 3, rolls60: 3, roomNames: ["새가족교육", "새가족교육실"] },
  { building: "본당", sourceName: "202호", rolls50: 2, rolls60: 2, roomNames: ["202호"] },
  { building: "본당", sourceName: "203호", rolls50: 2, rolls60: 2, roomNames: ["203호"] },
  { building: "본당", sourceName: "204호", rolls50: 2, rolls60: 2, roomNames: ["204호"] },
  { building: "본당", sourceName: "301호", rolls50: 2, rolls60: 2, roomNames: ["301호"] },
  { building: "본당", sourceName: "303호", rolls50: 2, rolls60: 2, roomNames: ["303호"] },
  { building: "본당", sourceName: "3층 바닥", rolls50: 2, rolls60: 2, roomNames: ["3층 바닥"] },
  { building: "본당", sourceName: "솔리데오", rolls50: 2, rolls60: 2, roomNames: ["솔리데오"] },
  { building: "본당", sourceName: "한글1호", rolls50: 2, rolls60: 2, roomNames: ["한글1호", "한글1"] },
  { building: "본당", sourceName: "유아실좌측", rolls50: 1, rolls60: 1, roomNames: ["유아실좌측", "유아실 좌측"] },
  { building: "교육관", sourceName: "2층식당안쪽방", rolls50: 2, rolls60: 2, roomNames: ["2층식당안쪽방", "식당 부속실"] },
  { building: "교육관", sourceName: "3청년", rolls50: 5, rolls60: 4, roomNames: ["3청년", "3청년회실"] },
  { building: "교육관", sourceName: "유치부", rolls50: 4, rolls60: 3, roomNames: ["유치부", "유치부실"] },
  { building: "교육관", sourceName: "1청년", rolls50: 3, rolls60: 3, roomNames: ["1청년", "1청년회실"] },
  { building: "교육관", sourceName: "구역방", rolls50: 1, rolls60: 1, roomNames: ["구역방"] },
  { building: "교육관", sourceName: "고등부", rolls50: 4, rolls60: 3, roomNames: ["고등부", "고등부실"] },
  { building: "교육관", sourceName: "초등1부", rolls50: 3, rolls60: 3, roomNames: ["초등1부", "초등1부실"] },
  { building: "교육관", sourceName: "초등2부", rolls50: 4, rolls60: 3, roomNames: ["초등2부", "초등2부실"] },
  { building: "교육관", sourceName: "2청년", rolls50: 4, rolls60: 3, roomNames: ["2청년", "2청년회실"] },
  { building: "교육관", sourceName: "중등부", rolls50: 5, rolls60: 4, roomNames: ["중등부", "중등부실"] },
  { building: "교육관", sourceName: "식당 2층", rolls50: 12, rolls60: 10, roomNames: ["식당 2층", "식당"] },
] as const;

export type ToilorRoom = { id: string; name?: string | null; building?: string | null; active?: boolean | null };

export function toilorTotals(rows: readonly ToilorReference[]) {
  return rows.reduce((sum, row) => ({ rolls50: sum.rolls50 + row.rolls50, rolls60: sum.rolls60 + row.rolls60 }), { rolls50: 0, rolls60: 0 });
}

export function matchToilorReference(room: ToilorRoom) {
  const name = room.name?.trim().normalize("NFC");
  const building = room.building?.trim();
  return TOILOR_REFERENCE.find(row => row.building === building && row.roomNames.includes(name ?? ""));
}

export function summarizeToilorRooms(rooms: readonly ToilorRoom[]) {
  const matched = new Map<ToilorReference, ToilorRoom[]>();
  const missing: ToilorRoom[] = [];
  for (const room of rooms) {
    const ref = matchToilorReference(room);
    if (!ref) { missing.push(room); continue; }
    matched.set(ref, [...(matched.get(ref) ?? []), room]);
  }
  const knownById = new Map<string, ToilorReference>();
  const openReferences: ToilorReference[] = [];
  const ambiguous: ToilorRoom[] = [];
  for (const [reference, candidates] of matched) {
    if (candidates.length !== 1) { ambiguous.push(...candidates); continue; }
    const room = candidates[0];
    if (room.active !== true && room.active !== false) { missing.push(room); continue; }
    knownById.set(room.id, reference);
    if (room.active) openReferences.push(reference);
  }
  return {
    matches: matched,
    knownById,
    openKnownCount: openReferences.length,
    openRoomCount: rooms.filter(room => room.active === true).length,
    openTotals: toilorTotals(openReferences),
    missing: [...missing, ...ambiguous],
  };
}
