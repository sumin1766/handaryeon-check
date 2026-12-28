// Web-only v3: the selected rate is a first-pass benchmark, NOT a hard cap.
// Keep the v2 shared/mobile module and authenticated API contract untouched.
import { DEFAULT_LODGING_SIMULATION_RATE, validSimulationRate, type SimulationGender, type SimulationRoom, type SimulationGroup, type SimulationRates } from "./lodging-simulation";

export type SimulationRoomResult = {
  roomId: string;
  gender: SimulationGender | null;
  targetPct: number;
  targetBeds: number;
  physicalCapacity: number;
  reserve: boolean;
  occupied: number;
  overTarget: number;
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
  eligiblePhysicalCapacity: number;
  targetBeds: number;
  overTargetPeople: number;
  overTargetRooms: number;
  reservePeople: number;
  reserveUsedRooms: number;
  byGender: Record<SimulationGender, { openRooms: number; usedRooms: number; targetFilledRooms: number }>;
};

type RoomWork = { room: SimulationRoom; result: SimulationRoomResult; order: number };
const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const roomOrder = (a: RoomWork, b: RoomWork) => b.result.targetBeds - a.result.targetBeds || a.order - b.order;
function safeCapacity(value: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
function placeGroup(room: RoomWork, gender: SimulationGender, group: SimulationGroup, count: number) {
  if (count <= 0) return;
  const existing = room.result.groups.find(g => g.churchId === group.churchId && g.gender === gender);
  if (existing) existing.count += count;
  else room.result.groups.push({ ...group, count });
  room.result.gender = gender;
  room.result.occupied += count;
  group.count -= count;
}
function packRooms(rooms: RoomWork[], gender: SimulationGender, groups: SimulationGroup[]) {
  // First pass: keep church groups intact whenever possible and fill larger target rooms first.
  rooms.sort(roomOrder);
  for (const room of rooms) {
    let beds = room.result.targetBeds;
    while (beds > 0) {
      const available = groups.filter(g => g.gender === gender && g.count > 0)
        .sort((a, b) => b.count - a.count || compareIds(a.churchId, b.churchId));
      if (!available.length) break;
      const group = available.find(g => g.count <= beds) ?? available[0];
      const take = Math.min(beds, group.count);
      placeGroup(room, gender, group, take);
      beds -= take;
    }
  }
}
function balanceOverflow(rooms: RoomWork[], gender: SimulationGender, groups: SimulationGroup[]) {
  // Second pass: level the EXTRA occupancy percentage above each room's own first-pass
  // target. Compare the next bed, so equal-size rooms differ by at most one overflow person.
  // Capacity is the hard limit. Explicit 0% reserves are supplied in a separate, last pass.
  const remaining = groups.filter(g => g.gender === gender && g.count > 0)
    .sort((a,b) => b.count-a.count || compareIds(a.churchId,b.churchId));
  const candidates = rooms.filter(w=>w.result.physicalCapacity>w.result.occupied);
  for (const group of remaining) {
    while (group.count > 0 && candidates.length > 0) {
      let best = 0;
      for (let i=1;i<candidates.length;i++) {
        const a=candidates[i], b=candidates[best];
        const nextA=(a.result.occupied+1-a.result.targetBeds)/a.result.physicalCapacity;
        const nextB=(b.result.occupied+1-b.result.targetBeds)/b.result.physicalCapacity;
        if (nextA < nextB || (nextA === nextB && a.order < b.order)) best=i;
      }
      const room=candidates[best];
      placeGroup(room,gender,group,1);
      if (room.result.occupied >= room.result.physicalCapacity) candidates.splice(best,1);
    }
    if (!candidates.length) break;
  }
}
type PathNode = { roomId:string; prev:PathNode|null; count:number; target:number };
type SubsetChoice = { capacity:number; target:number; path:PathNode|null };
// Exact physical subset sums (one gender per flexible room). For the SAME sum,
// keeping one target-preferred representative cannot change physical feasibility.
// Target preference among these retained subsets is a deterministic secondary heuristic.
function subsetChoices(rooms:RoomWork[], demand:number, targetScore:(maleTarget:number)=>number):SubsetChoice[] {
  const states=new Map<number,PathNode|null>([[0,null]]);
  for(const room of rooms) {
    const size=Math.min(room.result.physicalCapacity,demand);
    for(const [sum,tail] of [...states.entries()]) {
      const next=sum+size;
      const target=(tail?.target??0)+room.result.targetBeds;
      const path={roomId:room.room.id,prev:tail,count:(tail?.count??0)+1,target};
      const existing=states.get(next);
      if(!states.has(next)||targetScore(target)>targetScore(existing?.target??0)||
        (targetScore(target)===targetScore(existing?.target??0)&&path.count<(existing?.count??0))) states.set(next,path);
    }
  }
  return [...states].map(([capacity,path])=>({capacity,target:path?.target??0,path}));
}
function partitionFlexible(rooms:RoomWork[], dedicated:RoomWork[], m:number, f:number):Set<string> {
  // Primary objective is EXACT maximum physical assignment, not the soft target.
  // Separate reserve and normal subset sums so the secondary objective is also
  // exact: avoid 0%-reserve occupancy wherever normal physical beds suffice.
  if (!m) return new Set();
  if (!f) return new Set(rooms.map(r=>r.room.id));
  const demand=m+f;
  const normal=rooms.filter(r=>!r.result.reserve).sort(roomOrder);
  const reserve=rooms.filter(r=>r.result.reserve).sort((a,b)=>a.order-b.order);
  const capSum=(rs:RoomWork[])=>rs.reduce((n,r)=>n+Math.min(r.result.physicalCapacity,demand),0);
  const targetSum=(rs:RoomWork[])=>rs.reduce((n,r)=>n+r.result.targetBeds,0);
  const dm=dedicated.filter(r=>r.room.gender==="M");
  const df=dedicated.filter(r=>r.room.gender==="F");
  const dmc=capSum(dm),dfc=capSum(df);
  const dmn=capSum(dm.filter(r=>!r.result.reserve)),dfn=capSum(df.filter(r=>!r.result.reserve));
  const dmt=targetSum(dm),dft=targetSum(df),nt=targetSum(normal);
  const nc=capSum(normal),rc=capSum(reserve);
  const scoreTarget=(mt:number)=>Math.min(m,dmt+mt)+Math.min(f,dft+nt-mt);
  const normalChoices=subsetChoices(normal,demand,scoreTarget);
  const reserveChoices=subsetChoices(reserve,demand,()=>0);
  let bestScore=-1,bestNormal=-1,bestTarget=-1,bestFair=Infinity;
  let bestMale:PathNode|null=null,bestReserve:PathNode|null=null;
  for(const n of normalChoices) for(const r of reserveChoices) {
    const male=Math.min(m,dmc+n.capacity+r.capacity);
    const female=Math.min(f,dfc+nc-n.capacity+rc-r.capacity);
    const score=male+female;
    const normalScore=Math.min(m,dmn+n.capacity)+Math.min(f,dfn+nc-n.capacity);
    const targetScore=scoreTarget(n.target);
    const fair=Math.abs((m-male)/m-(f-female)/f);
    if(score>bestScore||(score===bestScore&&(
      normalScore>bestNormal||(normalScore===bestNormal&&(targetScore>bestTarget||
      (targetScore===bestTarget&&fair<bestFair)))))) {
      bestScore=score;bestNormal=normalScore;bestTarget=targetScore;bestFair=fair;
      bestMale=n.path;bestReserve=r.path;
    }
  }
  const maleRooms=new Set<string>();
  for(let p=bestMale;p;p=p.prev)maleRooms.add(p.roomId);
  for(let p=bestReserve;p;p=p.prev)maleRooms.add(p.roomId);
  return maleRooms;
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
      physicalCapacity: eligible ? safeCapacity(room.capacity) : 0,
      reserve: eligible && safeCapacity(room.capacity)>0 && targetPct===0,
      occupied: 0, overTarget:0, groups: [],
    } };
  });
  const remaining = groups.map(g => {
    if (!Number.isSafeInteger(g.count) || g.count < 0) throw new Error("등록 인원 수가 올바르지 않습니다.");
    return { ...g, gender: g.gender === "M" || g.gender === "F" ? g.gender : null };
  });
  const totalFor = (g: SimulationGender | null) => remaining.reduce((sum, row) => sum + (row.gender === g ? row.count : 0), 0);
  const total = { M: totalFor("M"), F: totalFor("F"), unknown: totalFor(null) };
  const eligible = work.filter(w => w.result.physicalCapacity > 0);
  const dedicated = eligible.filter(w=>w.room.gender==="M"||w.room.gender==="F");
  const flexible = eligible.filter(w => w.room.gender == null || w.room.gender === "").sort(roomOrder);
  const maleRooms = partitionFlexible(flexible,dedicated,total.M,total.F);
  for (const gender of ["M","F"] as const) {
    const locked=dedicated.filter(w=>w.room.gender===gender);
    const flex=flexible.filter(w=>maleRooms.has(w.room.id)===(gender==="M"));
    const selected=[...locked,...flex];
    packRooms(locked,gender,remaining);
    packRooms(flex,gender,remaining);
    balanceOverflow(selected.filter(w=>!w.result.reserve),gender,remaining);
    balanceOverflow(selected.filter(w=>w.result.reserve),gender,remaining);
  }
  for (const w of work) w.result.overTarget=Math.max(0,w.result.occupied-w.result.targetBeds);
  const unassigned = { M: totalFor("M"), F: totalFor("F"), unknown: totalFor(null) };
  const open = work.filter(w => w.room.active === true);
  const used = open.filter(w => w.result.occupied > 0);
  const filled = used.filter(w => w.result.targetBeds > 0 && w.result.occupied >= w.result.targetBeds);
  const overTarget = used.filter(w=>w.result.overTarget>0);
  const reserveUsed = used.filter(w=>w.result.reserve);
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
    eligiblePhysicalCapacity: eligible.reduce((sum,w)=>sum+w.result.physicalCapacity,0),
    targetBeds: open.reduce((sum, w) => sum + w.result.targetBeds, 0),
    overTargetPeople: overTarget.reduce((sum,w)=>sum+w.result.overTarget,0),
    overTargetRooms: overTarget.length,
    reservePeople: reserveUsed.reduce((sum,w)=>sum+w.result.occupied,0),
    reserveUsedRooms: reserveUsed.length,
    byGender: { M: genderSummary("M"), F: genderSummary("F") },
  };
}
