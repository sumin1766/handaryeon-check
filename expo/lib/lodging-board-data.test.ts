import { describe, expect, mock, test } from "bun:test";
import {
  actualBoardRooms, boardTotals, groupRooms, normalizeLodgingBoardData, simulatedBoardRooms, snapshotFingerprint,
  validLodgingSnapshot, type BoardRoom, type LodgingBoardData, type LodgingSnapshot,
} from "./lodging-board-data";
import { calculateLodgingSimulation, validSimulationRate } from "./lodging-simulation";

const room = (id: string, gender: string | null, capacity: number, active = true, building = "교육관"): BoardRoom => ({
  id, name: id, gender, capacity, active, building, floor: "2층", occupied: 0, churches: [],
});
const meta = (): LodgingSnapshot => ({
  seasonId: "fixture-winter", seasonName: "가상 캠프", nonLodging: 3,
  rooms: [
    { ...room("M1", "M", 7), occupied: 2, churches: [{ churchId: "X", churchName: "가상교회", count: 2 }] },
    room("F1", "F", 5), room("Any", null, 5), room("Closed", "F", 10, false),
  ],
  groups: [
    { churchId: "X", churchName: "가상교회", gender: "M", count: 7 },
    { churchId: "X", churchName: "가상교회", gender: "F", count: 6 },
    { churchId: "Y", churchName: "가상2교회", gender: null, count: 2 },
  ],
  actualUnassigned: [{ churchId: "X", churchName: "가상교회", gender: "M", count: 5 }],
  actualAssigned: { M: 2, F: 0, unknown: 0 },
});
const legacy = (): LodgingBoardData => ({
  rooms: [{ id: "legacy", name: "legacy", building: "교육관", floor: "1층", gender: "M", capacity: 5,
    occupied: 1, churches: [{churchId: "X", churchName: "가상교회", count: 1}] }],
  unassigned: [{churchId: "X", churchName: "가상교회", gender: "M", count: 3}],
});
describe("lodging read-only UI data and web-shared solver", () => {
  test("legacy response stays usable and simulation is not invented", () => {
    const original = legacy();
    const data = normalizeLodgingBoardData(original);
    expect(data.simulation).toBeUndefined();
    expect(data.rooms).toEqual(original.rooms);
    expect(actualBoardRooms(data)).toEqual([{...original.rooms[0], active: true}]);
    expect(data.unassigned).toEqual(original.unassigned);
  });
  test("complete additive response retains closed rooms and actual occupancy", () => {
    const snapshot = meta();
    expect(validLodgingSnapshot(snapshot)).toBe(true);
    const data = normalizeLodgingBoardData({...legacy(), simulation: snapshot});
    expect(actualBoardRooms(data)).toEqual(snapshot.rooms);
    expect(boardTotals(actualBoardRooms(data))).toMatchObject({ capacity:17, occupied:2, open:3, used:1 });
    expect(groupRooms(actualBoardRooms(data))[0].floors[0].rooms).toHaveLength(4);
  });
  test("missing, malformed, duplicated or incompatible metadata fails closed", () => {
    expect(validLodgingSnapshot(undefined)).toBe(false);
    expect(validLodgingSnapshot({...meta(), groups: undefined})).toBe(false);
    expect(validLodgingSnapshot({...meta(), actualAssigned: {M: 2, F: 0, unknown: -1}})).toBe(false);
    expect(validLodgingSnapshot({...meta(), rooms: [...meta().rooms, meta().rooms[0]]})).toBe(false);
    expect(validLodgingSnapshot({...meta(), rooms: [{...meta().rooms[0], occupied: 3}]})).toBe(false);
    expect(validLodgingSnapshot({...meta(), groups: [...meta().groups, meta().groups[0]]})).toBe(false);
    const malformed = {...meta(), actualUnassigned: [...meta().actualUnassigned, {...meta().actualUnassigned[0], count: -1}]};
    expect(normalizeLodgingBoardData({...legacy(), simulation: malformed}).simulation).toBeUndefined();
  });
  test("target floor, closed room, one sex in flexible room, known counts and unknown", () => {
    const snapshot = meta();
    const before = JSON.stringify(snapshot);
    const result = calculateLodgingSimulation(snapshot.rooms, snapshot.groups, {"교육관": 80});
    expect(result.rooms.map(r => r.targetBeds)).toEqual([5, 4, 4, 0]);
    expect(result.rooms[3].occupied).toBe(0);
    expect(result.total).toEqual({ M: 7, F: 6, unknown: 2 });
    expect(result.unassigned.unknown).toBe(2);
    expect(result.assigned.M + result.assigned.F + result.unassigned.M + result.unassigned.F).toBe(13);
    expect(result.rooms.every(r => r.groups.every(g => g.gender === r.gender))).toBe(true);
    expect(result.rooms.every(r => r.occupied <= r.targetBeds)).toBe(true);
    expect(result.openRooms).toBe(3);
    expect(result.usedRooms).toBe(3);
    const visual = simulatedBoardRooms(snapshot.rooms, result);
    expect(visual[3].occupied).toBe(0);
    expect(visual.map(r => r.occupied)).toEqual(result.rooms.map(r => r.occupied));
    expect(visual[0].targetBeds).toBe(5);
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(snapshot.rooms[0].occupied).toBe(2);
  });
  test("zero fill and oversubscription leave people unassigned", () => {
    const snapshot = meta();
    const zero = calculateLodgingSimulation(snapshot.rooms, snapshot.groups, {"교육관":0});
    expect(zero.usedRooms).toBe(0);
    expect(zero.unassigned).toEqual({M:7,F:6,unknown:2});
    const limited = calculateLodgingSimulation(snapshot.rooms, snapshot.groups, {"교육관":10});
    expect(limited.rooms.every(r=>r.occupied<=r.targetBeds)).toBe(true);
  });
  test("building and per-room overrides retain valid percentages only", () => {
    const s = meta();
    const r = calculateLodgingSimulation(s.rooms, s.groups, {"교육관":100}, {M1:50, F1:0});
    expect(r.rooms.map(r=>r.targetBeds)).toEqual([3,0,5,0]);
    for (const value of [-1,101,2.5,NaN,Infinity,"80"]) expect(validSimulationRate(value)).toBe(false);
    expect(() => calculateLodgingSimulation(s.rooms,s.groups,{"교육관":101})).toThrow();
  });
  test("flex room partition covers maximum population under single-sex restriction", () => {
    const rooms = [room("four",null,4),room("three",null,3),room("two",null,2)];
    const groups = [
      {churchId:"M",churchName:"남 교회",gender:"M" as const,count:5},
      {churchId:"F",churchName:"여 교회",gender:"F" as const,count:4},
    ];
    const r = calculateLodgingSimulation(rooms,groups,{"교육관":100});
    expect(r.assigned).toEqual({M:5,F:4});
    expect(r.rooms.every(x=>x.groups.every(g=>g.gender===x.gender))).toBe(true);
    expect(r.targetFilledRooms).toBe(3);
  });
  test("new roster/season snapshot invalidates old result indicator", () => {
    const s=meta();
    expect(snapshotFingerprint(s)).toEqual(snapshotFingerprint(structuredClone(s)));
    expect(snapshotFingerprint(s)).not.toEqual(snapshotFingerprint({...s,seasonId:"fixture-other"}));
    expect(snapshotFingerprint(s)).not.toEqual(snapshotFingerprint({...s,groups:[...s.groups,{churchId:"Z",churchName:"교회",gender:"F",count:1}]}));
  });
});

describe("generated API compatibility with existing authenticated GET route", () => {
  test("new metadata survives generated decoder; no POST/PATCH or external calls", async () => {
    let payload: LodgingBoardData = {...legacy(),simulation:meta()};
    const calls: string[] = [];
    // Use the actual generated decoder with a deliberately local transport.
    mock.module("./lovable-api", () => ({
      ApiError: class extends Error {},
      setTokenProvider: () => {},
      api: { get: async (path: string) => { calls.push("GET " + path); return structuredClone(payload); },
        post: () => { throw new Error("operation not authorized"); }, patch: () => { throw new Error("operation not authorized"); } },
    }));
    mock.module("./api-auth", () => ({getAccessToken: () => Promise.resolve(null)}));
    const {listLodgingBoard} = await import("./lodging-board-api");
    expect((await listLodgingBoard()).simulation).toEqual(payload.simulation);
    payload = legacy();
    expect((await listLodgingBoard()).simulation).toBeUndefined();
    expect(calls).toEqual(["GET /api/public/mobile-lodgings","GET /api/public/mobile-lodgings"]);
  });
});
