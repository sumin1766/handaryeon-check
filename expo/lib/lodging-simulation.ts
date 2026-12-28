// Local, deterministic what-if allocation. No database calls or external AI services.
// Shared contract with mobile: only room metadata and church/gender head counts.
export type SimulationGender = "M" | "F";
export type SimulationRoom = {
  id: string;
  name: string;
  building: string | null;
  floor: string | null;
  capacity: number;
  active: boolean;
  gender: string | null;
  sort_order?: number | null;
  note?: string | null;
};
export type SimulationGroup = {
  churchId: string;
  churchName: string;
  gender: SimulationGender | null;
  count: number;
};
export type SimulationRates = Readonly<Record<string, number>>;
export type SimulationRoomResult = {
  roomId: string;
  gender: SimulationGender | null;
  targetPct: number;
  targetBeds: number;
  occupied: number;
  groups: SimulationGroup[];
};
export type SimulationResult = {
  rooms: SimulationRoomResult[];
  remaining: SimulationGroup[];
  total: { M: number; F: number; unknown: number };
  assigned: { M: number; F: number };
  unassigned: { M: number; F: number; unknown: number };
  openRooms: number;
  usedRooms: number;
  targetFilledRooms: number;
  openCapacity: number;
  targetBeds: number;
  byGender: Record<SimulationGender, { openRooms: number; usedRooms: number; targetFilledRooms: number }>;
};

export const DEFAULT_LODGING_SIMULATION_RATE = 80;
export function validSimulationRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0 && value <= 100;
}
export function groupRegisteredLodging(
  people: readonly { church_id: string; lodging: boolean; gender: string | null }[],
  churchNames: ReadonlyMap<string, string>,
): { groups: SimulationGroup[]; nonLodging: number } {
  const groups = new Map<string, SimulationGroup>();
  let nonLodging = 0;
  for (const p of people) {
    if (p.lodging !== true) { nonLodging++; continue; }
    const gender = p.gender === "M" || p.gender === "F" ? p.gender : null;
    const key = JSON.stringify([p.church_id, gender]);
    const g = groups.get(key) ?? { churchId: p.church_id, churchName: churchNames.get(p.church_id) ?? "", gender, count: 0 };
    g.count++;
    groups.set(key, g);
  }
  return { groups: [...groups.values()], nonLodging };
}
type RoomWork = { room: SimulationRoom; result: SimulationRoomResult; order: number };
const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const roomOrder = (a: RoomWork, b: RoomWork) => b.result.targetBeds - a.result.targetBeds || a.order - b.order;
function safeCapacity(value: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
function packRooms(rooms: RoomWork[], gender: SimulationGender, groups: SimulationGroup[]) {
  // Prefer keeping a church group intact where possible, then split only as needed.
  rooms.sort(roomOrder);
  for (const room of rooms) {
    let beds = room.result.targetBeds;
    while (beds > 0) {
      const available = groups.filter(g => g.gender === gender && g.count > 0)
        .sort((a, b) => b.count - a.count || compareIds(a.churchId, b.churchId));
      if (!available.length) break;
      const group = available.find(g => g.count <= beds) ?? available[0];
      const take = Math.min(beds, group.count);
      room.result.groups.push({ ...group, count: take });
      room.result.gender = gender;
      room.result.occupied += take;
      group.count -= take;
      beds -= take;
    }
  }
}
type PathNode = { index: number; prev: PathNode | null; count: number };
function partitionFlexible(rooms: RoomWork[], m: number, f: number): Set<number> {
  // One gender per unspecified room. Exact integer subset-sum partition maximizes
  // covered people; tie-break deterministically. Never reserve more M rooms once
  // M is covered, since it can only reduce usable F capacity.
  if (!m) return new Set();
  if (!f) return new Set(rooms.map((_, i) => i));
  const all = rooms.reduce((sum, r) => sum + Math.min(r.result.targetBeds, m + f), 0);
  const cap = m + Math.max(0, ...rooms.map(r => Math.min(r.result.targetBeds, m + f)));
  const states = new Map<number, PathNode | null>([[0, null]]);
  for (let i = 0; i < rooms.length; i++) {
    const size = Math.min(rooms[i].result.targetBeds, m + f);
    for (const [sum, tail] of [...states.entries()]) {
      if (sum >= m || sum + size > cap) continue;
      const next = sum + size;
      const count = (tail?.count ?? 0) + 1;
      const existing = states.get(next);
      if (!states.has(next) || (existing?.count ?? 0) > count) {
        states.set(next, { index: i, prev: tail, count });
      }
    }
  }
  let bestScore = -1, bestUsed = Infinity, bestMale = -1, best: PathNode | null = null;
  for (const [sum, tail] of states) {
    const male = Math.min(m, sum), female = Math.min(f, all - sum);
    const score = male + female;
    if (score < bestScore) continue;
    const maleRooms = new Set<number>();
    for (let p = tail; p; p = p.prev) maleRooms.add(p.index);
    let mLeft = m, fLeft = f, used = 0;
    // rooms already sorted by largest target capacity: count actually used rooms.
    for (let i = 0; i < rooms.length; i++) {
      const size = rooms[i].result.targetBeds;
      if (maleRooms.has(i) && mLeft > 0) { used++; mLeft -= size; }
      else if (!maleRooms.has(i) && fLeft > 0) { used++; fLeft -= size; }
    }
    // Among retained equally covering partitions, prefer fewer used flexible rooms.
    // Not a claim of global minimum across dedicated and flexible rooms.
    if (score > bestScore || used < bestUsed || (used === bestUsed && male > bestMale)) {
      bestScore = score; bestMale = male; bestUsed = used; best = tail;
    }
  }
  const indices = new Set<number>();
  for (let p = best; p; p = p.prev) indices.add(p.index);
  return indices;
}
export function calculateLodgingSimulation(
  rooms: readonly SimulationRoom[],
  groups: readonly SimulationGroup[],
  buildingRates: SimulationRates = {},
  roomRates: SimulationRates = {},
): SimulationResult {
  for (const rate of [...Object.values(buildingRates), ...Object.values(roomRates)]) {
    if (!validSimulationRate(rate)) throw new Error("충원율은 0~100 사이의 정수여야 합니다.");
  }
  const ids = new Set<string>();
  const work: RoomWork[] = rooms.map((room, order) => {
    if (ids.has(room.id)) throw new Error("숙소 ID가 중복되었습니다.");
    ids.add(room.id);
    const building = room.building ?? "기타";
    const targetPct = Object.hasOwn(roomRates, room.id) ? roomRates[room.id]
      : Object.hasOwn(buildingRates, building) ? buildingRates[building]
      : DEFAULT_LODGING_SIMULATION_RATE;
    const eligible = room.active === true && (room.gender === "M" || room.gender === "F" || room.gender == null || room.gender === "");
    return { room, order, result: {
      roomId: room.id,
      gender: room.gender === "M" || room.gender === "F" ? room.gender : null,
      targetPct, targetBeds: eligible ? Math.floor(safeCapacity(room.capacity) * targetPct / 100) : 0,
      occupied: 0, groups: [],
    } };
  });
  const remaining = groups.map(g => {
    if (!Number.isSafeInteger(g.count) || g.count < 0) throw new Error("등록 인원 수가 올바르지 않습니다.");
    return { ...g, gender: g.gender === "M" || g.gender === "F" ? g.gender : null };
  });
  const totalFor = (g: SimulationGender | null) => remaining.reduce((sum, row) => sum + (row.gender === g ? row.count : 0), 0);
  const total = { M: totalFor("M"), F: totalFor("F"), unknown: totalFor(null) };
  const eligible = work.filter(w => w.result.targetBeds > 0);
  packRooms(eligible.filter(w => w.room.gender === "M"), "M", remaining);
  packRooms(eligible.filter(w => w.room.gender === "F"), "F", remaining);
  const flexible = eligible.filter(w => w.room.gender == null || w.room.gender === "").sort(roomOrder);
  const maleIndices = partitionFlexible(flexible, totalFor("M"), totalFor("F"));
  packRooms(flexible.filter((_, i) => maleIndices.has(i)), "M", remaining);
  packRooms(flexible.filter((_, i) => !maleIndices.has(i)), "F", remaining);
  const unassigned = { M: totalFor("M"), F: totalFor("F"), unknown: totalFor(null) };
  const open = work.filter(w => w.room.active === true);
  const used = open.filter(w => w.result.occupied > 0);
  const filled = used.filter(w => w.result.occupied === w.result.targetBeds);
  const genderSummary = (gender: SimulationGender) => ({
    openRooms: open.filter(w => w.room.gender === gender).length,
    usedRooms: used.filter(w => w.result.gender === gender).length,
    targetFilledRooms: filled.filter(w => w.result.gender === gender).length,
  });
  return {
    rooms: work.map(w => w.result),
    remaining: remaining.filter(g => g.count > 0), total,
    assigned: { M: total.M - unassigned.M, F: total.F - unassigned.F }, unassigned,
    openRooms: open.length, usedRooms: used.length, targetFilledRooms: filled.length,
    openCapacity: open.reduce((sum, { room }) => sum + safeCapacity(room.capacity), 0),
    targetBeds: open.reduce((sum, w) => sum + w.result.targetBeds, 0),
    byGender: { M: genderSummary("M"), F: genderSummary("F") },
  };
}

// Create a hypothetical display roster from aggregate allocation. Real person IDs and
// names remain on the authorized client; no mutation, no names used by the solver.
export function projectSimulationPeople<T extends { id: string; church_id: string; gender: string | null; lodging: boolean; lodging_id: string | null }>(
  source: readonly T[], result: SimulationResult | null,
): T[] {
  const projected = source.filter(p => p.lodging === true).map(p => ({ ...p, lodging_id: null } as T));
  const queues = new Map<string, T[]>();
  for (const p of projected) {
    const gender = p.gender === "M" || p.gender === "F" ? p.gender : null;
    if (!gender) continue;
    const key = JSON.stringify([p.church_id, gender]);
    const rows = queues.get(key) ?? [];
    rows.push(p); queues.set(key, rows);
  }
  for (const rows of queues.values()) rows.sort((a, b) => compareIds(a.id, b.id));
  const consumed = new Map<string, number>();
  for (const room of result?.rooms ?? []) for (const group of room.groups) {
    const key = JSON.stringify([group.churchId, group.gender]);
    const rows = queues.get(key) ?? [];
    const start = consumed.get(key) ?? 0;
    if (start + group.count > rows.length) throw new Error("등록 명단이 계산 결과와 달라졌습니다. 다시 계산해 주세요.");
    for (let i = start; i < start + group.count; i++) rows[i].lodging_id = room.roomId;
    consumed.set(key, start + group.count);
  }
  return projected;
}

// Homepage bookings do not contain individual genders. Use ONLY the confirmed,
// same-season lodging roster as the ratio basis; allocate aggregate people, not names.
export type ConfirmedLodgingRatioBasis = { M: number; F: number; unknown: number };
export type HomepageLodgingSummary = {
  orderCount: number;
  lodging: number;
  unclassified: number;
  confirmedMale: number;
  confirmedFemale: number;
  confirmedUnknown: number;
};
export type EstimatedLodgingGroups = {
  groups: SimulationGroup[];
  male: number;
  female: number;
  malePercent: number;
  ratioSource: "confirmed" | "manual";
  namedMale: number;
  namedFemale: number;
  namedUnknown: number;
};
export const HOMEPAGE_ESTIMATE_GROUP = "__homepage_estimate__";
export function validMaleRatio(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}
export function calculateEstimatedLodgingGroups(
  homepageLodging: number,
  basis: ConfirmedLodgingRatioBasis,
  malePercent?: number,
): EstimatedLodgingGroups {
  for (const n of [homepageLodging, basis.M, basis.F, basis.unknown]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("홈페이지 또는 확정 명단 인원 수가 올바르지 않습니다.");
  }
  if (malePercent !== undefined && !validMaleRatio(malePercent)) throw new Error("남자 비율은 0~100% 범위여야 합니다.");
  const classified = basis.M + basis.F;
  if (malePercent === undefined && classified === 0) throw new Error("확정 명단 남녀 비율 확인 후 계산할 수 있습니다.");
  // Keep the exact fraction for the calculation; rounding is just for display.
  const ratio = malePercent !== undefined ? malePercent / 100 : basis.M / classified;
  const male = Math.round(homepageLodging * ratio);
  const female = homepageLodging - male;
  const groups: SimulationGroup[] = [];
  if (male > 0) groups.push({churchId: HOMEPAGE_ESTIMATE_GROUP, churchName: "홈페이지 예상 인원", gender: "M", count: male});
  if (female > 0) groups.push({churchId: HOMEPAGE_ESTIMATE_GROUP, churchName: "홈페이지 예상 인원", gender: "F", count: female});
  return { groups, male, female, malePercent: ratio * 100,
    ratioSource: malePercent !== undefined ? "manual" : "confirmed",
    namedMale: basis.M, namedFemale: basis.F, namedUnknown: basis.unknown
  };
}
export function homepageRatioBasis(homepage: HomepageLodgingSummary): ConfirmedLodgingRatioBasis {
  return {M: homepage.confirmedMale, F: homepage.confirmedFemale, unknown: homepage.confirmedUnknown};
}
export function hasHomepageLodgingSource(homepage: HomepageLodgingSummary | undefined | null): homepage is HomepageLodgingSummary {
  return !!homepage && Number.isSafeInteger(homepage.orderCount) && homepage.orderCount > 0 &&
    [homepage.lodging, homepage.unclassified, homepage.confirmedMale, homepage.confirmedFemale, homepage.confirmedUnknown]
      .every(n => Number.isSafeInteger(n) && n >= 0);
}

export function hasConfirmedLodgingRatio(homepage: HomepageLodgingSummary | undefined | null): homepage is HomepageLodgingSummary {
  return hasHomepageLodgingSource(homepage) && homepage.confirmedMale+homepage.confirmedFemale>0;
}
