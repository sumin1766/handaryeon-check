import type { BoardRoom, LodgingSnapshot } from "./lodging-board-data";
import { calculateEstimatedLodgingGroups, hasConfirmedLodgingRatio, homepageRatioBasis } from "./lodging-simulation";
import type { GenderPlanDemand, GenderPlanResult, GenderPlanRoom } from "./lodging-gender-plan";

export type GenderPlannerSnapshot = { rooms: GenderPlanRoom[]; applyAvailable: boolean };
const integer = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** The optional new endpoint metadata is checked against the existing board. Old servers cannot
 * establish actual occupant sex; never infer it from room gender or an aggregate church count. */
export function genderPlannerSnapshot(s: LodgingSnapshot | undefined): GenderPlannerSnapshot | undefined {
  const value = s?.genderPlan;
  if (!s || !value || typeof value.applyAvailable !== "boolean" || !Array.isArray(value.rooms) || value.rooms.length !== s.rooms.length) return;
  const expected = new Map(s.rooms.map(r => [r.id, r]));
  const seen = new Set<string>();
  for (const r of value.rooms) {
    const room = expected.get(r?.id);
    if (!room || seen.has(r.id) || r.name !== room.name || r.building !== room.building || r.floor !== room.floor ||
        r.gender !== room.gender || r.active !== room.active || r.capacity !== room.capacity ||
        ![r.occupiedMale, r.occupiedFemale, r.occupiedUnknown].every(integer) ||
        r.occupiedMale + r.occupiedFemale + r.occupiedUnknown !== room.occupied) return;
    seen.add(r.id);
  }
  return value;
}

export function estimatedGenderDemand(s: LodgingSnapshot | undefined): GenderPlanDemand | undefined {
  if (!s || !hasConfirmedLodgingRatio(s.homepage)) return;
  const e = calculateEstimatedLodgingGroups(s.homepage.lodging, homepageRatioBasis(s.homepage));
  return { M: e.male, F: e.female, unknown: 0 };
}

export function genderPlannerFingerprint(s: LodgingSnapshot | undefined): string | undefined {
  const p = genderPlannerSnapshot(s);
  if (!p || !s) return;
  // Includes actual occupant locks, exact Imweb source, season and server capability.
  // Stable ordering avoids a spurious stale warning when the API only reorders rooms.
  const sorted = [...p.rooms].sort((a,b) => a.id.localeCompare(b.id));
  return JSON.stringify([s.seasonId, s.homepage, p.applyAvailable, sorted]);
}

/** A visually proposed room gender is not a real assignment. Preserve every existing occupancy
 * count, do not invent occupants, and omit the church identities from the recommendation display. */
export function recommendedBoardRooms(source: readonly BoardRoom[], plan: GenderPlanResult): BoardRoom[] {
  const proposals = new Map(plan.rooms.map(r => [r.roomId, r]));
  return source.map(room => {
    const proposal = proposals.get(room.id);
    if (!proposal) throw new Error("성별 추천의 방 정보가 일치하지 않습니다.");
    return {
      ...room,
      gender: proposal.gender,
      churches: [],
      genderRecommendation: { before: room.gender, changed: proposal.changed, locked: proposal.locked },
    };
  });
}

export function buildGenderApplyInput(s: LodgingSnapshot, result: GenderPlanResult, targetPct: number) {
  const info = genderPlannerSnapshot(s);
  if (!info?.applyAvailable || !result.valid || !result.changes.length)
    throw new Error("현재는 실제 숙소 성별을 적용할 수 없습니다.");
  return { seasonId: s.seasonId, rooms: info.rooms, changes: result.changes, demand: result.demand, targetPct };
}
