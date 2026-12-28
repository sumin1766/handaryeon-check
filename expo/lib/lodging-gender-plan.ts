// Offline deterministic floor-level room-gender recommendation. No person names or writes.
export type Gender = "M" | "F";
export type GenderPlanRoom = {
  id: string; name: string; building: string | null; floor: string | null;
  capacity: number; active: boolean; gender: string | null;
  occupiedMale: number; occupiedFemale: number; occupiedUnknown: number;
};
export type GenderPlanDemand = { M: number; F: number; unknown: number };
export type GenderPlanChange = { roomId: string; gender: Gender };
export type GenderPlanResult = {
  valid: boolean; reason: string | null;
  rooms: { roomId: string; gender: Gender | null; currentGender: string | null; changed: boolean; locked: boolean; capacity: number; building: string | null; floor: string | null; name: string; active: boolean }[];
  floors: { building: string; floor: string; gender: Gender; capacity: number; roomCount: number; locked: boolean }[];
  capacity: { M: number; F: number }; targetCapacity: { M: number; F: number };
  demand: GenderPlanDemand; unassigned: GenderPlanDemand; changes: GenderPlanChange[]; warnings: string[];
};
type FloorGroup = { key:string; building:string; floor:string; number:number|null; education:boolean; rooms:GenderPlanRoom[]; capacity:number; target:number; locked:Gender|null };
const norm = (s:string|null) => (s??"").normalize("NFKC").replace(/\s+/g,"").toLowerCase();
export function normalizeGenderPlanFloor(raw:string|null):{key:string;number:number|null;label:string}|null {
  const s=norm(raw);
  if(!s||s==="-"||s==="미확인"||s==="미지정")return null;
  const basement=s.match(/^(?:지하|b)(\d+)(?:층|f)?$/);
  const above=s.match(/^(?:지상)?(-?\d+)(?:층|f)?$/)||s.match(/^f(-?\d+)$/);
  const n=basement?-Number(basement[1]):above?Number(above[1]):null;
  if(n!==null&&Number.isSafeInteger(n)&&Math.abs(n)<1000)return{key:"n:"+n,number:n,label:n<0?"지하 "+Math.abs(n)+"층":n+"층"};
  return {key:"s:"+s,number:null,label:(raw??"").trim()};
}
const int = (v:number) => Number.isSafeInteger(v)&&v>=0;
const gender = (g:string|null):Gender|null=>g==="M"||g==="F"?g:null;
const occupancy=(r:GenderPlanRoom)=>r.occupiedMale+r.occupiedFemale+r.occupiedUnknown;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const changed=(g:FloorGroup,s:Gender)=>g.rooms.filter(r=>r.gender!==s).length;
type State={male:number;targetMale:number;changeCount:number;choices:Gender[]};
function bestState(a:State,b:State|undefined):boolean {
  return !b||a.changeCount<b.changeCount||(a.changeCount===b.changeCount&&a.choices.join("")<b.choices.join(""));
}
export function recommendLodgingGenders(rooms:readonly GenderPlanRoom[],demand:GenderPlanDemand,targetPct=80):GenderPlanResult {
  const warnings:string[]=[];
  const initial=rooms.map(r=>({roomId:r.id,gender:gender(r.gender),currentGender:r.gender,changed:false,locked:occupancy(r)>0,capacity:r.capacity,building:r.building,floor:r.floor,name:r.name,active:r.active}));
  const invalid=(reason:string):GenderPlanResult=>({valid:false,reason,rooms:initial,floors:[],capacity:{M:0,F:0},targetCapacity:{M:0,F:0},demand:{...demand},unassigned:{...demand},changes:[],warnings});
  if(![demand.M,demand.F,demand.unknown,targetPct].every(int)||targetPct>100)return invalid("숙박 인원 또는 목표 충원율이 올바르지 않습니다.");
  if(demand.M+demand.F===0)return invalid("확인된 남녀 숙박 인원이 없습니다.");
  const by=new Map<string,FloorGroup>(), ids=new Set<string>(), closedLocks:{key:string;sex:Gender;room:GenderPlanRoom}[]=[];
  for(const r of rooms) {
    if(ids.has(r.id)||!r.id||![r.capacity,r.occupiedMale,r.occupiedFemale,r.occupiedUnknown].every(int))return invalid("숙소 자료에 중복 또는 잘못된 정원이 있습니다.");
    ids.add(r.id);
    const building=norm(r.building), f=normalizeGenderPlanFloor(r.floor);
    // Closed rooms are never counted or changed. Occupied closed rooms still lock
    // an identifiable floor, so no recommendation creates a conflict around them.
    const hasPeople=occupancy(r)>0;
    if(!r.active&&!hasPeople)continue;
    if(!building||!f)return invalid(r.name+"의 건물·층 정보가 없습니다. 먼저 확인해 주세요.");
    const key=JSON.stringify([building,f.key]);
    if(building==="교육관"&&f.number===null)return invalid(r.name+"의 교육관 층 순서를 확인할 수 없습니다.");
    if(r.occupiedUnknown>0||(r.occupiedMale>0&&r.occupiedFemale>0))return invalid(r.name+"의 실제 배정 성별이 혼합되었거나 미확인입니다.");
    const sex=r.occupiedMale>0?"M":r.occupiedFemale>0?"F":null;
    if(!r.active){if(sex)closedLocks.push({key,sex,room:r});continue;}
    const g=by.get(key)??{key,building:r.building!.trim(),floor:f.label,number:f.number,education:building==="교육관",rooms:[],capacity:0,target:0,locked:null};
    if(g.locked&&sex&&g.locked!==sex)return invalid(g.building+" "+g.floor+"에 실제 남녀가 함께 배정되어 있습니다.");
    if(sex)g.locked=sex;
    if(occupancy(r)>r.capacity)warnings.push(r.name+"은 실제 정원을 초과해 배정되어 있습니다.");
    g.rooms.push(r);g.capacity+=r.capacity;g.target+=Math.floor(r.capacity*targetPct/100);by.set(key,g);
  }
  if(!by.size)return invalid("열린 숙소가 없습니다.");
  for(const item of closedLocks){
    const f=normalizeGenderPlanFloor(item.room.floor)!;
    const g=by.get(item.key)??{key:item.key,building:item.room.building!.trim(),floor:f.label,number:f.number,education:norm(item.room.building)==="교육관",rooms:[],capacity:0,target:0,locked:null};
    if(g.locked&&g.locked!==item.sex)return invalid(g.building+" "+g.floor+"의 닫힌 숙소에 실제 성별 충돌이 있습니다.");
    g.locked=item.sex;by.set(item.key,g);
    warnings.push(item.room.name+"은 닫혀 있어 변경하지 않으며 해당 층 성별을 고정합니다.");
  }
  const groups=[...by.values()].sort((a,b)=>cmp(norm(a.building),norm(b.building))||(a.number??999)-(b.number??999)||cmp(a.key,b.key));
  const edu=groups.filter(g=>g.education), others=groups.filter(g=>!g.education);
  const order=[...edu,...others];
  const total=order.reduce((v,g)=>v+g.capacity,0), totalTarget=order.reduce((v,g)=>v+g.target,0);
  const seeds:State[]=[];
  // All floors in the education building must be split by at most one boundary,
  // either male below/female above or female below/male above (all same also OK).
  for(const bottom of ["M","F"] as const) for(let cut=0;cut<=edu.length;cut++){
    const choices=edu.map((_,i):Gender=>i<cut?bottom:bottom==="M"?"F":"M");
    if(edu.some((g,i)=>g.locked&&g.locked!==choices[i]))continue;
    seeds.push({male:edu.reduce((n,g,i)=>n+(choices[i]==="M"?g.capacity:0),0),
      targetMale:edu.reduce((n,g,i)=>n+(choices[i]==="M"?g.target:0),0),
      changeCount:edu.reduce((n,g,i)=>n+changed(g,choices[i]),0),choices});
  }
  if(!seeds.length)return invalid("교육관의 실제 배정이 남녀 연속 층 규칙과 충돌합니다. 기존 배치를 먼저 확인해 주세요.");
  // Other buildings: every floor stays together, but no adjacency rule.
  // DP keeps an exact capacity/target pair with the fewest room setting changes.
  let states=new Map<string,State>();
  const put=(m:Map<string,State>,s:State)=>{const k=s.male+":"+s.targetMale;if(bestState(s,m.get(k)))m.set(k,s);};
  for(const s of seeds)put(states,s);
  for(const g of others){
    const next=new Map<string,State>();
    for(const s of states.values())for(const sex of (g.locked?[g.locked]:["M","F"] as const)){
      put(next,{male:s.male+(sex==="M"?g.capacity:0),targetMale:s.targetMale+(sex==="M"?g.target:0),changeCount:s.changeCount+changed(g,sex),choices:[...s.choices,sex]});
    }
    if(next.size>200000)return invalid("숙소 조합이 너무 많아 안전하게 추천할 수 없습니다.");
    states=next;
  }
  const score=(s:State)=>{
    const f=total-s.male;
    const shortage=Math.max(0,demand.M-s.male)+Math.max(0,demand.F-f);
    const overTarget=Math.max(0,demand.M-s.targetMale)+Math.max(0,demand.F-(totalTarget-s.targetMale));
    // Balance remaining capacity proportionally to demand, i.e. even expected utilization.
    const imbalance=Math.abs(demand.M/(s.male||1)-demand.F/(f||1));
    return [shortage,overTarget,imbalance,s.changeCount];
  };
  let chosen:State|undefined, best:number[]|undefined;
  for(const s of states.values()){
    const val=score(s);let take=!best;
    if(best){for(let i=0;i<val.length;i++){if(Math.abs(val[i]-best[i])<1e-10)continue;take=val[i]<best[i];break;}if(val.every((v,i)=>Math.abs(v-best![i])<1e-10))take=s.choices.join("")<(chosen?.choices.join("")??"");}
    if(take){chosen=s;best=val;}
  }
  if(!chosen)return invalid("층별 성별 규칙을 충족하는 조합이 없습니다.");
  const map=new Map<string,Gender>(),floors:GenderPlanResult["floors"]=[];
  order.forEach((g,i)=>{const sex=chosen!.choices[i];g.rooms.forEach(r=>map.set(r.id,sex));floors.push({building:g.building,floor:g.floor,gender:sex,capacity:g.capacity,roomCount:g.rooms.length,locked:g.locked!==null});});
  const changes:GenderPlanChange[]=rooms.flatMap(r=>{const sex=map.get(r.id);return sex&&sex!==r.gender?[{roomId:r.id,gender:sex}]:[];});
  const capacity={M:chosen.male,F:total-chosen.male},targetCapacity={M:chosen.targetMale,F:totalTarget-chosen.targetMale};
  return{valid:true,reason:null,rooms:initial.map(r=>({...r,gender:map.get(r.roomId)??r.gender,changed:map.has(r.roomId)&&r.currentGender!==map.get(r.roomId)})),floors,capacity,targetCapacity,demand:{...demand},
    unassigned:{M:Math.max(0,demand.M-capacity.M),F:Math.max(0,demand.F-capacity.F),unknown:demand.unknown},changes,warnings};
}
