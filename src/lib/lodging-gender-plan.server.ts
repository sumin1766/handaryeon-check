import { readAll, requireSeason, type Db } from "./mobile-api.server";
import { readHomepageLodgingSummary } from "./imweb-orders.server";
import { calculateEstimatedLodgingGroups, homepageRatioBasis, hasConfirmedLodgingRatio, hasHomepageLodgingSource } from "./lodging-simulation";
import { recommendLodgingGenders, type GenderPlanRoom } from "./lodging-gender-plan";
import type { GenderPlanApplyInput } from "./lodging-gender-plan-schema";
import type { Json } from "@/integrations/supabase/types";

export async function readGenderPlanSnapshot(db:Db,seasonId:string) {
  const rooms=await readAll<Pick<GenderPlanRoom,"id"|"name"|"building"|"floor"|"capacity"|"active"|"gender">>((from,to)=>
    db.from("lodgings").select("id,name,building,floor,capacity,active,gender").eq("season_id",seasonId).order("id").range(from,to));
  const enriched:GenderPlanRoom[]=rooms.map(r=>({...r,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0}));
  const byId=new Map(enriched.map(r=>[r.id,r]));
  // Include every occupant referencing a room, even inconsistent/cross-season data.
  for(let i=0;i<rooms.length;i+=100) {
    const people=await readAll<{lodging_id:string|null;gender:string}>((from,to)=>
      db.from("people").select("lodging_id,gender").in("lodging_id",rooms.slice(i,i+100).map(r=>r.id)).order("id").range(from,to));
    for(const p of people){const r=byId.get(p.lodging_id??""); if(!r)continue;
      if(p.gender==="M")r.occupiedMale++; else if(p.gender==="F")r.occupiedFemale++; else r.occupiedUnknown++;
    }
  }
  const ready=await (db.rpc("lodging_gender_plan_ready" as never) as unknown as PromiseLike<{data:unknown;error:unknown}>).then(r=>!r.error&&r.data===true,()=>false);
  return {rooms:enriched,applyAvailable:ready};
}

export async function readGenderPlanHome(db:Db,seasonId:string){
  const homepage=await readHomepageLodgingSummary(db,seasonId);
  if(!hasHomepageLodgingSource(homepage)||!hasConfirmedLodgingRatio(homepage)||homepage.lodging<=0)
    throw new Error("홈페이지 숙박 신청 및 사전접수 완료 명단의 남녀 비율을 먼저 확인해 주세요.");
  const estimate=calculateEstimatedLodgingGroups(homepage.lodging,homepageRatioBasis(homepage));
  return {homepage, demand:{M:estimate.male,F:estimate.female,unknown:0}};
}
const byIdSort=<T extends {id:string}>(rows:T[])=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
function normalizedRooms(rooms:GenderPlanRoom[]){
  return JSON.stringify(byIdSort(rooms).map(r=>[r.id,r.name,r.building,r.floor,r.capacity,r.active,r.gender,r.occupiedMale,r.occupiedFemale,r.occupiedUnknown]));
}
const normalizedChanges=(changes:GenderPlanApplyInput["changes"])=>JSON.stringify([...changes].sort((a,b)=>a.roomId.localeCompare(b.roomId)).map(c=>[c.roomId,c.gender]));
export function checkGenderPlanInput(input:GenderPlanApplyInput,fresh:GenderPlanRoom[],demand:{M:number;F:number;unknown:number}){
  if(normalizedRooms(input.rooms)!==normalizedRooms(fresh)||input.demand.M!==demand.M||input.demand.F!==demand.F||input.demand.unknown!==demand.unknown)
    throw new Error("숙소 또는 숙박 인원이 바뀌었습니다. 최신 조회 후 다시 추천해 주세요.");
  const plan=recommendLodgingGenders(fresh,demand,input.targetPct);
  if(!plan.valid||plan.changes.length===0||normalizedChanges(input.changes)!==normalizedChanges(plan.changes))
    throw new Error("추천 결과가 바뀌었거나 적용할 수 없습니다. 다시 계산해 주세요.");
  return plan;
}
export async function applyGenderPlan(db:Db,input:GenderPlanApplyInput){
  const season=await requireSeason(db);
  if(season.id!==input.seasonId)throw new Error("시즌이 변경되었습니다.");
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(season.end_date&&season.end_date<date)throw new Error("종료된 시즌에는 적용할 수 없습니다.");
  const [{rooms,applyAvailable},{demand}]=await Promise.all([readGenderPlanSnapshot(db,season.id),readGenderPlanHome(db,season.id)]);
  if(!applyAvailable)throw new Error("안전한 성별 일괄 적용 서버 기능이 아직 준비되지 않았습니다.");
  const plan=checkGenderPlanInput(input,rooms,demand);
  const {data,error}=(await db.rpc("apply_lodging_gender_plan" as never,{p_season:season.id,p_rooms:rooms as unknown as Json,p_changes:plan.changes as unknown as Json} as never)) as unknown as {data:number|null;error:unknown};
  if(error)throw new Error("실제 배정 또는 숙소 정보가 변경되었거나 안전하게 저장할 수 없습니다. 다시 조회해 주세요.");
  if(data!==plan.changes.length)throw new Error("적용 결과를 확인하지 못했습니다. 실제 숙소를 새로 조회해 주세요.");
  return {changed:data};
}
