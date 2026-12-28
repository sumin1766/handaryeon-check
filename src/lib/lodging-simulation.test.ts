import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateLodgingSimulation as calc, groupRegisteredLodging, projectSimulationPeople, validSimulationRate, calculateEstimatedLodgingGroups, homepageRatioBasis, hasHomepageLodgingSource, hasConfirmedLodgingRatio, HOMEPAGE_ESTIMATE_GROUP, type SimulationRoom, type SimulationGroup } from "./lodging-simulation";
const room=(id:string,capacity:number,gender:string|null,active=true,building="교육관"):SimulationRoom=>({id,name:id,building,floor:"1층",capacity,gender,active});
const group=(churchId:string,gender:"M"|"F"|null,count:number):SimulationGroup=>({churchId,churchName:churchId,gender,count});
test("registered roster includes only actual lodging flag, unknown not converted to M",()=>{
  const x=groupRegisteredLodging([
    {church_id:"a",lodging:true,gender:"M"},{church_id:"a",lodging:true,gender:"F"},{church_id:"a",lodging:true,gender:"unknown"},
    {church_id:"b",lodging:false,gender:"M"}
  ],new Map([["a","교회 A"]]));
  assert.deepEqual(x,{groups:[group("a","M",1),group("a","F",1),group("a",null,1)].map(g=>({...g,churchName:"교회 A"})),nonLodging:1});
});
test("80 percent floors per room; used room != target filled, zero usable beds never allocate",()=>{
  const r=calc([room("a",3,"M"),room("b",1,"M"),room("c",4,"F")],[group("a","M",4),group("b","F",2)]);
  assert.deepEqual(r.rooms.map(x=>[x.targetBeds,x.occupied]), [[2,2],[0,0],[3,2]]);
  assert.equal(r.usedRooms,2);assert.equal(r.targetFilledRooms,1);assert.equal(r.openRooms,3);assert.equal(r.unassigned.M,2);
});
test("per-room override, per-building target and inherited property safe",()=>{
  const r=calc([room("a",10,"M"),room("b",10,"M",true,"본당"),room("c",10,"M",true,"constructor")],
    [group("a","M",100)],{"교육관":50,"본당":70},{a:100});
  assert.deepEqual(r.rooms.map(x=>x.targetBeds),[10,7,8]);
});
test("valid rates",()=>{
  for (const x of [0,1,80,100]) assert.equal(validSimulationRate(x),true);
  for (const x of [-1,101,NaN,Infinity,2.2,"80",null]) assert.equal(validSimulationRate(x),false);
  assert.throws(()=>calc([],[],{교육관:101}),/충원율/);
  assert.throws(()=>calc([],[],{},{a:-1}),/충원율/);
});
test("closed, invalid room gender and zero capacity excluded; unknown sex remains unassigned",()=>{
  const r=calc([room("closed",100,"M",false),room("zero",0,"F"),room("bad",40,"other"),room("flex",4,null)],
    [group("a","M",3),group("b","F",5),group("x",null,2)],{"교육관":100});
  assert.deepEqual(r.rooms.map(x=>x.occupied),[0,0,0,4]);assert.equal(r.rooms[3].gender,"F");
  assert.deepEqual(r.unassigned,{M:3,F:1,unknown:2});assert.equal(r.openRooms,3);
});
test("no mixing flexible rooms; partition reaches all if possible",()=>{
  const r=calc([room("a",5,null),room("b",4,null),room("c",3,null)],[group("a","M",7),group("b","F",5)],{교육관:100});
  assert.deepEqual(r.assigned,{M:7,F:5});assert.equal(r.usedRooms,3);assert.ok(r.rooms.every(x=>new Set(x.groups.map(g=>g.gender)).size<=1));
});
test("no opposite-sex assignment to dedicated rooms",()=>{
  const r=calc([room("a",10,"M"),room("b",6,"F")],[group("a","M",1),group("b","F",14)],{교육관:100});
  assert.deepEqual(r.assigned,{M:1,F:6});assert.deepEqual(r.unassigned,{M:0,F:8,unknown:0});
});
test("zero percent and no rooms preserve totals",()=>{
  const r=calc([room("a",10,"M")],[group("a","M",4),group("b","F",2),group("c",null,1)],{교육관:0});
  assert.equal(r.targetBeds,0);assert.equal(r.usedRooms,0);assert.equal(r.targetFilledRooms,0);
  assert.deepEqual(r.unassigned,r.total);assert.deepEqual(calc([],[],{}).assigned,{M:0,F:0});
});
test("largest dedicated rooms first, prefer fitting church group, deterministic",()=>{
  const rooms=[room("small",3,"M"),room("big",8,"M")];
  const gs=[group("a","M",7),group("b","M",1)];Object.freeze(rooms);rooms.forEach(Object.freeze);Object.freeze(gs);gs.forEach(Object.freeze);
  const r=calc(rooms,gs,{교육관:100});assert.deepEqual(r.rooms.map(x=>x.occupied),[0,8]);assert.equal(r.usedRooms,1);
  assert.deepEqual(r,calc(rooms,gs,{교육관:100}));
});
test("projection ignores previous real lodging assignment and never mutates real records",()=>{
  const src=[
    {id:"2",church_id:"a",gender:"M",lodging:true,lodging_id:"real-room",name:"가상 A"},
    {id:"1",church_id:"a",gender:"M",lodging:true,lodging_id:null,name:"가상 B"},
    {id:"3",church_id:"a",gender:"F",lodging:false,lodging_id:"legacy",name:"비숙박"},
    {id:"4",church_id:"a",gender:"?",lodging:true,lodging_id:"real-room",name:"미확인"},
  ];
  const before=JSON.stringify(src);src.forEach(Object.freeze);Object.freeze(src);
  const r=calc([room("test",1,"M")],groupRegisteredLodging(src,new Map()).groups,{교육관:100});
  const projected=projectSimulationPeople(src,r);
  assert.equal(projected.length,3);assert.equal(projected.find(p=>p.id==="1")?.lodging_id,"test");assert.equal(projected.find(p=>p.id==="2")?.lodging_id,null);assert.equal(projected.find(p=>p.id==="4")?.lodging_id,null);
  assert.equal(JSON.stringify(src),before);
});
test("counts valid and no duplicate room ids",()=>{
  assert.throws(()=>calc([room("a",1,"M"),room("a",1,"F")],[]),/중복/);
  assert.throws(()=>calc([],[group("a","M",1.5)]),/인원 수/);
});
test("bounded exhaustive flexible partition matches optimum with dedicated capacity",()=>{
  let seed=21;const rnd=(max:number)=>{seed=(seed*48271)%2147483647;return seed%max};
  for(let i=0;i<300;i++){
    const n=1+rnd(7), caps=Array.from({length:n},()=>1+rnd(8));
    const m=rnd(25),f=rnd(25),dedM=rnd(10),dedF=rnd(10);
    const rooms=[room("M",dedM,"M"),room("F",dedF,"F"),...caps.map((cap,j)=>room("x"+j,cap,null))];
    let opt=0;
    for(let mask=0;mask<(1<<n);mask++){
      let cm=dedM,cf=dedF;
      for(let j=0;j<n;j++)if(mask&(1<<j)) cm+=caps[j];else cf+=caps[j];
      opt=Math.max(opt,Math.min(m,cm)+Math.min(f,cf));
    }
    const r=calc(rooms,[group("a","M",m),group("b","F",f)],{교육관:100});
    assert.equal(r.assigned.M+r.assigned.F,opt,"case "+i);
    assert.equal(r.assigned.M+r.unassigned.M,m);assert.equal(r.assigned.F+r.unassigned.F,f);
    assert.ok(r.rooms.every(x=>x.occupied<=x.targetBeds&&x.occupied===x.groups.reduce((n,g)=>n+g.count,0)&&new Set(x.groups.map(g=>g.gender)).size<=1));
  }
});

test("homepage 733 bookings uses exact confirmed linked 182:178 ratio, no invented person names",()=>{
  const summary={orderCount:100,lodging:733,unclassified:0,confirmedMale:182,confirmedFemale:178,confirmedUnknown:0};
  assert.equal(hasHomepageLodgingSource(summary),true);
  const estimate=calculateEstimatedLodgingGroups(summary.lodging,homepageRatioBasis(summary));
  assert.equal(estimate.male,371);assert.equal(estimate.female,362);assert.equal(estimate.ratioSource,"confirmed");
  assert.equal(estimate.male+estimate.female,733);
  assert.equal(estimate.groups.length,2);
  assert.ok(estimate.groups.every(g=>g.churchId===HOMEPAGE_ESTIMATE_GROUP && g.churchName==="홈페이지 예상 인원" && !("name" in g)));
  const r=calc([room("a",500,"M"),room("b",500,"F")],estimate.groups,{"교육관":100});
  assert.deepEqual(r.assigned,{M:371,F:362});
});
test("homepage zero classified confirmed roster requires confirmed ratio, never guesses 50:50",()=>{
  const summary={orderCount:10,lodging:733,unclassified:0,confirmedMale:0,confirmedFemale:0,confirmedUnknown:4};
  assert.equal(hasHomepageLodgingSource(summary),true);
  assert.equal(hasConfirmedLodgingRatio(summary),false);
  assert.throws(()=>calculateEstimatedLodgingGroups(733,{M:0,F:0,unknown:4}),/확정 명단 남녀 비율/);
});
test("homepage estimate extreme ratios and malformed values",()=>{
  assert.deepEqual(calculateEstimatedLodgingGroups(5,{M:0,F:3,unknown:0}).groups.map(g=>g.gender),["F"]);
  assert.deepEqual(calculateEstimatedLodgingGroups(5,{M:3,F:0,unknown:0}).groups.map(g=>g.gender),["M"]);
  assert.equal(calculateEstimatedLodgingGroups(5,{M:1,F:1,unknown:0},0).male,0);
  assert.equal(calculateEstimatedLodgingGroups(5,{M:1,F:1,unknown:0},100).male,5);
  assert.throws(()=>calculateEstimatedLodgingGroups(5,{M:1,F:1,unknown:0},101),/비율/);
  assert.throws(()=>calculateEstimatedLodgingGroups(-1,{M:1,F:1,unknown:0}),/인원 수/);
  assert.throws(()=>calculateEstimatedLodgingGroups(5,{M:-1,F:1,unknown:0}),/인원 수/);
});
test("no homepage source differs from valid active orders with zero lodging",()=>{
  const empty={orderCount:0,lodging:0,unclassified:0,confirmedMale:0,confirmedFemale:0,confirmedUnknown:0};
  assert.equal(hasHomepageLodgingSource(empty),false);
  assert.equal(hasHomepageLodgingSource(undefined),false);
  assert.equal(hasHomepageLodgingSource({...empty,orderCount:2}),true);
  assert.equal(hasHomepageLodgingSource({...empty,orderCount:2,unclassified:-1}),false);
  assert.equal(calculateEstimatedLodgingGroups(0,{M:1,F:1,unknown:0}).groups.length,0);
});
