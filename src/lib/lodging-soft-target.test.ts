import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateLodgingSimulation as calc } from "./lodging-soft-target";
import { groupRegisteredLodging, projectSimulationPeople, validSimulationRate, calculateEstimatedLodgingGroups, homepageRatioBasis, hasHomepageLodgingSource, hasConfirmedLodgingRatio, HOMEPAGE_ESTIMATE_GROUP, type SimulationRoom, type SimulationGroup } from "./lodging-simulation";
const room=(id:string,capacity:number,gender:string|null,active=true,building="교육관"):SimulationRoom=>({id,name:id,building,floor:"1층",capacity,gender,active});
const group=(churchId:string,gender:"M"|"F"|null,count:number):SimulationGroup=>({churchId,churchName:churchId,gender,count});
test("registered roster includes only actual lodging flag, unknown not converted to M",()=>{
  const x=groupRegisteredLodging([
    {church_id:"a",lodging:true,gender:"M"},{church_id:"a",lodging:true,gender:"F"},{church_id:"a",lodging:true,gender:"unknown"},
    {church_id:"b",lodging:false,gender:"M"}
  ],new Map([["a","교회 A"]]));
  assert.deepEqual(x,{groups:[group("a","M",1),group("a","F",1),group("a",null,1)].map(g=>({...g,churchName:"교회 A"})),nonLodging:1});
});
test("80 percent is floor of first-pass target, target overage uses remaining actual beds",()=>{
  const r=calc([room("a",3,"M"),room("b",1,"M"),room("c",4,"F")],[group("a","M",4),group("b","F",2)]);
  assert.deepEqual(r.rooms.map(x=>[x.targetBeds,x.occupied]), [[2,3],[0,1],[3,2]]);
  assert.equal(r.usedRooms,3);assert.equal(r.targetFilledRooms,1);assert.equal(r.openRooms,3);assert.equal(r.unassigned.M,0);assert.equal(r.overTargetPeople,2);assert.equal(r.overTargetRooms,2);assert.equal(r.reservePeople,0);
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
test("zero percent is last-resort reserve, while missing rooms preserve shortage",()=>{
  const r=calc([room("a",10,"M")],[group("a","M",4),group("b","F",2),group("c",null,1)],{교육관:0});
  assert.equal(r.targetBeds,0);assert.equal(r.usedRooms,1);assert.equal(r.targetFilledRooms,0);assert.equal(r.reservePeople,4);assert.equal(r.reserveUsedRooms,1);
  assert.deepEqual(r.unassigned,{M:0,F:2,unknown:1});assert.deepEqual(calc([],[],{}).assigned,{M:0,F:0});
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
    const rates=Object.fromEntries(rooms.map(x=>[x.id,[0,20,40,80,100][rnd(5)]]));
    let opt=0,normalOpt=0;
    for(let mask=0;mask<(1<<n);mask++){
      let cm=dedM,cf=dedF,nm=rates.M>0?dedM:0,nf=rates.F>0?dedF:0;
      for(let j=0;j<n;j++) {
        if(mask&(1<<j)) {cm+=caps[j];if(rates["x"+j]>0)nm+=caps[j];}
        else {cf+=caps[j];if(rates["x"+j]>0)nf+=caps[j];}
      }
      const cov=Math.min(m,cm)+Math.min(f,cf),normalCov=Math.min(m,nm)+Math.min(f,nf);
      if(cov>opt||(cov===opt&&normalCov>normalOpt)){opt=cov;normalOpt=normalCov;}
    }
    const r=calc(rooms,[group("a","M",m),group("b","F",f)],{},rates);
    assert.equal(r.assigned.M+r.assigned.F,opt,"physical case "+i);
    assert.equal(r.rooms.filter(x=>!x.reserve).reduce((n,x)=>n+x.occupied,0),normalOpt,"nonreserve case "+i);
    assert.equal(r.assigned.M+r.unassigned.M,m);assert.equal(r.assigned.F+r.unassigned.F,f);
    assert.ok(r.rooms.every(x=>x.occupied<=x.physicalCapacity&&x.occupied===x.groups.reduce((n,g)=>n+g.count,0)&&new Set(x.groups.map(g=>g.gender)).size<=1));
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

test("homepage 733 with 1차 target 666 allocates all 67 above target within physical capacity evenly",()=>{
  const estimate=calculateEstimatedLodgingGroups(733,{M:182,F:178,unknown:0});
  const rooms=[room("m1",210,"M"),room("m2",210,"M"),room("f1",205,"F"),room("f2",208,"F")];
  const r=calc(rooms,estimate.groups,{교육관:80});
  assert.equal(r.targetBeds,666);assert.equal(r.overTargetPeople,67);assert.equal(r.overTargetRooms,4);
  assert.deepEqual(r.assigned,{M:371,F:362});assert.deepEqual(r.unassigned,{M:0,F:0,unknown:0});
  assert.equal(r.targetFilledRooms,4);assert.equal(r.reservePeople,0);
  assert.deepEqual(r.rooms.map(x=>x.overTarget),[18,17,16,16]);
  assert.ok(r.rooms.every(x=>x.occupied<=x.physicalCapacity));
});
test("overflow distributes equal additional occupancy percentage by room capacity",()=>{
  const r=calc([room("a",10,"M"),room("b",20,"M")],[group("a","M",27)],{교육관:80});
  assert.deepEqual(r.rooms.map(x=>x.occupied),[9,18]);
  assert.deepEqual(r.rooms.map(x=>x.overTarget),[1,2]);
});
test("varied first-pass targets retain each benchmark and balance normalized extra occupancy",()=>{
  const r=calc([room("a",10,"M"),room("b",10,"M")],[group("a","M",17)],{},{a:50,b:80});
  assert.deepEqual(r.rooms.map(x=>x.occupied),[7,10]);
  assert.deepEqual(r.rooms.map(x=>x.overTarget),[2,2]);
});
test("explicit 0 percent reserve unused until nonreserve physical beds exhausted",()=>{
  const rooms=[room("a",10,"M"),room("reserve",10,"M")];
  const small=calc(rooms,[group("a","M",9)],{},{a:80,reserve:0});
  assert.deepEqual(small.rooms.map(x=>x.occupied),[9,0]);
  const large=calc(rooms,[group("a","M",12)],{},{a:80,reserve:0});
  assert.deepEqual(large.rooms.map(x=>x.occupied),[10,2]);
  assert.equal(large.reservePeople,2);assert.equal(large.reserveUsedRooms,1);
});
test("flexible gender allocation maximizes physical coverage even when target-only partition would fail",()=>{
  const r=calc([room("a",10,null),room("b",9,null)],[group("a","M",10),group("b","F",9)],{},{a:10,b:100});
  assert.deepEqual(r.assigned,{M:10,F:9});
  assert.deepEqual(r.rooms.map(x=>x.gender),["M","F"]);
  assert.equal(r.overTargetPeople,9);
});

test("winter aggregate M380/F777 actual cap: 67 male above target all assigned; male 9 and female 415 places left",()=>{
  const estimate=calculateEstimatedLodgingGroups(733,{M:182,F:178,unknown:0});
  // Synthetic room sizes, exact verified aggregate physical caps only.
  const rooms=[room("m1",120,"M"),room("m2",100,"M"),room("m3",80,"M"),room("m4",80,"M"),
    room("f1",200,"F"),room("f2",200,"F"),room("f3",200,"F"),room("f4",177,"F"),
    room("closed",10,"M",false)];
  const r=calc(rooms,estimate.groups,{교육관:80});
  assert.equal(r.eligiblePhysicalCapacity,1157);assert.equal(r.overTargetPeople,67);
  assert.deepEqual(r.assigned,{M:371,F:362});assert.deepEqual(r.unassigned,{M:0,F:0,unknown:0});
  assert.equal(380-r.assigned.M,9);assert.equal(777-r.assigned.F,415);
  const m=r.rooms.filter(x=>x.gender==="M"&&x.physicalCapacity>0);
  assert.equal(m.reduce((n,x)=>n+x.targetBeds,0),304);
  assert.equal(m.reduce((n,x)=>n+x.overTarget,0),67);
  assert.ok(Math.max(...m.map(x=>x.occupied/x.physicalCapacity))-Math.min(...m.map(x=>x.occupied/x.physicalCapacity))<=1/80);
  assert.equal(r.rooms.find(x=>x.roomId==="closed")?.occupied,0);
});
