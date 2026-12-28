import { describe, expect, test } from "bun:test";
import { recommendLodgingGenders, type GenderPlanRoom } from "./lodging-gender-plan";
import type { LodgingSnapshot, BoardRoom } from "./lodging-board-data";
import { buildGenderApplyInput, estimatedGenderDemand, genderPlannerFingerprint, genderPlannerSnapshot, recommendedBoardRooms } from "./lodging-gender-plan-data";
const make = (building="교육관"): GenderPlanRoom[] => [
  {id:"3",name:"3층 방",building,floor:"3층",gender:"F",capacity:35,active:true,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0},
  {id:"4a",name:"4층 A",building,floor:"4층",gender:"M",capacity:20,active:true,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0},
  {id:"4b",name:"4층 B",building,floor:"4F",gender:"F",capacity:20,active:true,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0},
  {id:"5",name:"5층 방",building,floor:"5층",gender:"F",capacity:35,active:true,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0}
];
const demand={M:40,F:70,unknown:0};
const snapshot=(rooms=make(),applyAvailable=true):LodgingSnapshot=>({
  seasonId:"fixture",rooms:rooms.map(r=>({...r,occupied:r.occupiedMale+r.occupiedFemale+r.occupiedUnknown,churches:[]} as BoardRoom)),
  groups:[],actualUnassigned:[],actualAssigned:{M:0,F:0,unknown:0},nonLodging:0,
  homepage:{orderCount:175,lodging:733,unclassified:0,confirmedMale:182,confirmedFemale:178,confirmedUnknown:0},
  genderPlan:{rooms,applyAvailable}
});
describe("native gender recommendation safety",()=>{
 test("education contiguous hard boundaries cannot use illegal F-M-F",()=>{
   const source=make(), before=JSON.stringify(source);
   const result=recommendLodgingGenders(source,demand,80);
   expect(result.valid).toBe(true);
   expect(result.unassigned).toEqual({M:5,F:0,unknown:0});
   expect(result.rooms.find(r=>r.roomId==="4a")?.gender).toEqual(result.rooms.find(r=>r.roomId==="4b")?.gender);
   expect(result.floors.map(f=>f.gender).join("")).not.toBe("FMF");
   expect(JSON.stringify(source)).toBe(before);
 });
 test("main building independent floors accommodate all 110 without splitting a floor",()=>{
   const result=recommendLodgingGenders(make("본당"),demand,80);
   expect(result.unassigned).toEqual({M:0,F:0,unknown:0}); expect(result.floors.map(f=>f.gender).join("")).toBe("FMF");
 });
 test("Imweb estimated ratio is exact and legacy does not invent occupant metadata",()=>{
   const s=snapshot(); expect(estimatedGenderDemand(s)).toEqual({M:371,F:362,unknown:0});
   expect(genderPlannerSnapshot({...s,genderPlan:undefined})).toBeUndefined();
   expect(genderPlannerSnapshot({...s,genderPlan:{rooms:make().slice(1),applyAvailable:true}})).toBeUndefined();
   expect(genderPlannerSnapshot({...s,genderPlan:{rooms:make().map((r,i)=>i===0?{...r,occupiedFemale:1}:r),applyAvailable:true}})).toBeUndefined();
 });
 test("occupied and closed rooms lock gender; unknown floor blocks non-destructive plan",()=>{
   const input=make(); input[0].occupiedMale=12; input[1].occupiedFemale=1; input[2].occupiedMale=1;
   expect(recommendLodgingGenders(input,demand).valid).toBe(false);
   const closed={...make()[0],id:"closed",active:false,occupiedMale:1};
   const result=recommendLodgingGenders([...make(),closed],demand);
   expect(result.rooms.find(r=>r.roomId==="3")?.gender).toBe("M");
   expect(result.changes.map(r=>r.roomId)).not.toContain("closed");
   expect(recommendLodgingGenders([{...make()[0],floor:null}],demand).valid).toBe(false);
 });
 test("preview preserves occupancy and original names, fingerprints detect any stale apply",()=>{
   const s=snapshot(),before=JSON.stringify(s);
   const plan=recommendLodgingGenders(s.genderPlan!.rooms,demand);
   const visual=recommendedBoardRooms(s.rooms,plan);
   expect(visual.map(r=>r.occupied)).toEqual(s.rooms.map(r=>r.occupied));
   expect(visual.map(r=>r.name)).toEqual(s.rooms.map(r=>r.name));
   expect(visual.every(r=>r.churches.length===0)).toBe(true);
   expect(JSON.stringify(s)).toBe(before);
   expect(genderPlannerFingerprint(s)).toBe(genderPlannerFingerprint(snapshot([...make()].reverse())));
   expect(genderPlannerFingerprint(s)).not.toBe(genderPlannerFingerprint(snapshot(make().map((r,i)=>i===0?{...r,occupiedMale:1}:r))));
   expect(buildGenderApplyInput(s,plan,80)).toEqual({seasonId:s.seasonId,rooms:s.genderPlan!.rooms,changes:plan.changes,demand,targetPct:80});
   expect(()=>buildGenderApplyInput(snapshot(make(),false),plan,80)).toThrow();
 });
});
