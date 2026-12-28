import type { ListLodgingsOutput } from "./api.gen";
import type { GenderPlannerSnapshot } from "./lodging-gender-plan-data";
import { hasHomepageLodgingSource, type HomepageLodgingSummary, type SimulationGroup, type SimulationRoom, type SimulationResult } from "./lodging-simulation";

type ActualRoom = ListLodgingsOutput["rooms"][number];
export type BoardRoom = SimulationRoom & {
  occupied: number;
  churches: { churchId: string; churchName: string; count: number }[];
  targetBeds?: number;
  targetPct?: number;
  genderRecommendation?: { before: string | null; changed: boolean; locked: boolean };
};
export type LodgingSnapshot = {
  seasonId: string;
  seasonName?: string | null;
  rooms: BoardRoom[];
  groups: SimulationGroup[];
  actualUnassigned: SimulationGroup[];
  actualAssigned: { M: number; F: number; unknown: number };
  nonLodging: number;
  homepage?: HomepageLodgingSummary;
  genderPlan?: GenderPlannerSnapshot;
};
export type LodgingBoardData = ListLodgingsOutput & { simulation?: LodgingSnapshot };
const nonnegativeInteger = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const nullableString = (v: unknown): boolean => v === null || typeof v === "string";
const churchGroup = (v: unknown): v is BoardRoom["churches"][number] => {
  const row = v as BoardRoom["churches"][number] | null;
  return !!row && typeof row.churchId === "string" && typeof row.churchName === "string" && nonnegativeInteger(row.count);
};

// New metadata is optional for old servers. Never estimate missing gender/closed-room data.
export function validLodgingSnapshot(v: unknown): v is LodgingSnapshot {
  const data = v as LodgingSnapshot | null;
  if (!data || typeof data.seasonId !== "string" || !data.seasonId || !nonnegativeInteger(data.nonLodging)
    || !Array.isArray(data.rooms) || !Array.isArray(data.groups) || !Array.isArray(data.actualUnassigned)
    || !data.actualAssigned || ![data.actualAssigned.M, data.actualAssigned.F, data.actualAssigned.unknown].every(nonnegativeInteger)) return false;
  const ids = new Set<string>();
  for (const room of data.rooms) {
    if (!room || typeof room.id !== "string" || !room.id || ids.has(room.id) ||
      typeof room.name !== "string" || !nullableString(room.building) || !nullableString(room.floor) ||
      !nullableString(room.gender) || typeof room.active !== "boolean" || !nonnegativeInteger(room.capacity) ||
      !nonnegativeInteger(room.occupied) || !Array.isArray(room.churches) || !room.churches.every(churchGroup) ||
      room.churches.reduce((n, g) => n + g.count, 0) !== room.occupied) return false;
    ids.add(room.id);
  }
  for (const groups of [data.groups, data.actualUnassigned]) {
    const groupIds = new Set<string>();
    for (const group of groups) {
      if (!churchGroup(group) || !(group.gender === "M" || group.gender === "F" || group.gender === null)) return false;
      const key = JSON.stringify([group.churchId, group.gender]);
      if (groupIds.has(key)) return false;
      groupIds.add(key);
    }
  }
  return true;
}

export function normalizeLodgingBoardData(data: LodgingBoardData): LodgingBoardData {
  if (!validLodgingSnapshot(data.simulation)) return { ...data, simulation: undefined };
  const { homepage, ...base } = data.simulation;
  const simulation = hasHomepageLodgingSource(homepage) ? { ...base, homepage } : base;
  return { ...data, simulation };
}

export function actualBoardRooms(data: LodgingBoardData): BoardRoom[] {
  // Legacy response contains only active rooms. Continue to display exactly those
  // and preserve legacy actions rather than making up inactive rooms.
  return data.simulation?.rooms ?? data.rooms.map((room: ActualRoom) => ({ ...room, active: true }));
}

export function simulatedBoardRooms(source: readonly BoardRoom[], result: SimulationResult): BoardRoom[] {
  const map = new Map(result.rooms.map(room => [room.roomId, room]));
  return source.map(room => {
    const pretend = map.get(room.id);
    if (!pretend) throw new Error("가상 배치 결과의 방 정보가 일치하지 않습니다.");
    return {
      ...room,
      gender: pretend.gender ?? room.gender,
      occupied: pretend.occupied,
      churches: pretend.groups.map(g => ({ churchId: g.churchId, churchName: g.churchName, count: g.count })),
      targetBeds: pretend.targetBeds,
      targetPct: pretend.targetPct,
    };
  });
}

export function buildingLabel(room: SimulationRoom): string { return room.building ?? "기타"; }
export function floorLabel(room: SimulationRoom): string { return room.floor ?? "-"; }
export function genderLabel(g: string | null): string {
  return g === "M" ? "남" : g === "F" ? "여" : g == null || g === "" ? "공용" : "미확인";
}
export function groupRooms(rooms: readonly BoardRoom[]) {
  const buildings = new Map<string, Map<string, BoardRoom[]>>();
  for (const room of rooms) {
    const name = buildingLabel(room), floor = floorLabel(room);
    const floors = buildings.get(name) ?? new Map<string, BoardRoom[]>();
    const group = floors.get(floor) ?? [];
    group.push(room);
    floors.set(floor, group);
    buildings.set(name, floors);
  }
  return [...buildings].map(([name, floors]) => ({ name, floors: [...floors].map(([name, rooms]) => ({ name, rooms })) }));
}
export function boardTotals(rooms: readonly BoardRoom[]) {
  const open = rooms.filter(r => r.active);
  return {
    capacity: open.reduce((n, r) => n + r.capacity, 0),
    occupied: rooms.reduce((n, r) => n + r.occupied, 0),
    open: open.length, used: open.filter(r => r.occupied > 0).length,
    M: { capacity: open.filter(r => r.gender === "M").reduce((n, r) => n + r.capacity, 0),
      occupied: rooms.filter(r => r.gender === "M").reduce((n, r) => n + r.occupied, 0) },
    F: { capacity: open.filter(r => r.gender === "F").reduce((n, r) => n + r.capacity, 0),
      occupied: rooms.filter(r => r.gender === "F").reduce((n, r) => n + r.occupied, 0) },
  };
}
export function snapshotFingerprint(s: LodgingSnapshot) {
  // Only fields relevant to calculating or drawing a result; no resident names.
  return JSON.stringify([s.seasonId, s.rooms, s.groups, s.nonLodging, s.homepage]);
}
