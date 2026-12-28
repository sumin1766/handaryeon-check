import { test } from "node:test";
import { strict as assert } from "node:assert";
import { recommendLodgingGenders,normalizeGenderPlanFloor,type GenderPlanRoom } from "./lodging-gender-plan";
const room=(id:string,building:string,floor:string,capacity:number,gender:string|null="F",other:Partial<GenderPlanRoom>={}):GenderPlanRoom=>({id,name:id,building,floor,capacity,gender,active:true,occupiedMale:0,occupiedFemale:0,occupiedUnknown:0,...other});
const demand={M:40,F:70,unknown:0};
test("education cannot alternate even if physical shortage; sanctuary may alternate",()=>{
  const f=(b:string)=>[room("a",b,"3층",35),room("b",b,"4층",20,"M"),room("c",b,"04F",20,"M"),room("d",b,"5층",35)];
  const edu=recommendLodgingGenders(f("교육관"),demand);
  assert.equal(edu.valid,true);assert.equal(edu.unassigned.M,5);assert.equal(edu.unassigned.F,0);
  const main=recommendLodgingGenders(f("본당"),demand);
  assert.equal(main.valid,true);assert.deepEqual(main.unassigned,{M:0,F:0,unknown:0});
  assert.deepEqual(main.floors.map(x=>[x.floor,x.gender]),[["3층","F"],["4층","M"],["5층","F"]]);
});
test("occupied room floors locked and actual mixed or unknown blocks",()=>{
  const rooms=[room("a","교육관","3층",35,"F",{occupiedFemale:1}),room("b","교육관","4층",40,"M",{occupiedMale:1}),room("c","교육관","5층",35,"F",{occupiedFemale:1})];
  assert.equal(recommendLodgingGenders(rooms,demand).valid,false);
  assert.equal(recommendLodgingGenders([room("a","본당","1층",100,"M",{occupiedFemale:2,occupiedMale:1})],demand).valid,false);
  assert.equal(recommendLodgingGenders([room("a","본당","1층",100,"M",{occupiedUnknown:1})],demand).valid,false);
});
test("closed rooms never counted or changed; occupied closed rooms lock open floor",()=>{
  const rooms=[room("a","본당","1층",60,"F"),room("b","본당","1F",100,"M",{active:false,occupiedMale:1}),room("c","본당","2층",70,"F")];
  const before=JSON.stringify(rooms),p=recommendLodgingGenders(rooms,demand);
  assert.equal(p.valid,true);assert.deepEqual(p.capacity,{M:60,F:70});assert.deepEqual(p.changes,[{roomId:"a",gender:"M"}]);assert.equal(JSON.stringify(rooms),before);
  assert.equal(p.rooms.find(x=>x.roomId==="b")?.active,false);
});
test("numeric floor normalization, unsorted groups, duplicate ids and unknown education levels",()=>{
  for(const n of ["4층","04F","F4","지상４층"])assert.equal(normalizeGenderPlanFloor(n)?.number,4);
  for(const n of ["지하 1층","B1","-1층"])assert.equal(normalizeGenderPlanFloor(n)?.number,-1);
  assert.equal(recommendLodgingGenders([room("a","교육관","옥상",100)],demand).valid,false);
  assert.equal(recommendLodgingGenders([room("a","본당","1F",100),room("a","본당","2F",100)],demand).valid,false);
});
test("synthetic current aggregate: full demand, same sexes within floors; closed 300 excluded",()=>{
  const rooms=[room("e2","교육관","2층",20,"M"),room("e3","교육관","3층",280,"M"),room("e4","교육관","4층",280,"F"),room("e5","교육관","5층",205,"F"),room("m1","본당","1층",127,"F"),room("m2a","본당","2층",125,"F"),room("m2b","본당","2층",40,"M"),room("m3","본당","3층",40,"F"),room("m4","본당","4층",40,"M"),room("closed","교육관","2층",300,"M",{active:false})];
  const p=recommendLodgingGenders(rooms,{M:371,F:362,unknown:0});
  assert.equal(p.valid,true);assert.equal(p.capacity.M+p.capacity.F,1157);assert.deepEqual(p.unassigned,{M:0,F:0,unknown:0});assert.equal(p.rooms.find(r=>r.roomId==="m2a")?.gender,p.rooms.find(r=>r.roomId==="m2b")?.gender);
  assert.ok(p.floors.filter(f=>f.building==="교육관").map(f=>f.gender).join("").match(/^M*F*$|^F*M*$/));
});
test("occupied closed-only middle floor can make alternating education plan infeasible",()=>{
  const rooms=[room("a","교육관","3층",35,"F",{occupiedFemale:1}),room("b","교육관","4층",0,"M",{active:false,occupiedMale:1}),room("c","교육관","5층",35,"F",{occupiedFemale:1})];
  assert.equal(recommendLodgingGenders(rooms,demand).valid,false);
});
