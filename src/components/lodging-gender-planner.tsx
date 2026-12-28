import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getSessionPassword } from "@/lib/session-password";
import { useAuthRole } from "@/lib/use-auth-role";
import { getLodgingGenderPlan, saveLodgingGenderPlan } from "@/lib/lodging-gender-plan.functions";
import { normalizeGenderPlanFloor, recommendLodgingGenders, type GenderPlanRoom } from "@/lib/lodging-gender-plan";
import { toast } from "sonner";
import { ArrowRightLeft } from "lucide-react";

const sex=(g:string|null)=>g==="M"?"남":g==="F"?"여":"미지정";
const roomClass=(g:string|null,active:boolean)=>!active?"bg-muted text-muted-foreground":g==="M"?"lodging-male":g==="F"?"lodging-female":"lodging-none";
const count=(rooms:{active:boolean;gender:string|null;capacity:number}[],g:string)=>rooms.filter(r=>r.active&&r.gender===g).reduce((sum,r)=>({count:sum.count+1,capacity:sum.capacity+r.capacity}),{count:0,capacity:0});
function Totals({rooms}:{rooms:{active:boolean;gender:string|null;capacity:number}[]}){
  const m=count(rooms,"M"),f=count(rooms,"F");
  const u=rooms.filter(r=>r.active&&r.gender!=="M"&&r.gender!=="F"),closed=rooms.filter(r=>!r.active);
  return <div className="flex flex-wrap gap-2 text-sm font-medium"><span className="rounded-md px-2 py-1 lodging-male">남 {m.count}개 · {m.capacity.toLocaleString()}명</span><span className="rounded-md px-2 py-1 lodging-female">여 {f.count}개 · {f.capacity.toLocaleString()}명</span>{u.length>0&&<span className="rounded-md px-2 py-1 lodging-none">미지정 {u.length}개 · {u.reduce((n,r)=>n+r.capacity,0).toLocaleString()}명</span>}{closed.length>0&&<span className="rounded-md px-2 py-1 bg-muted text-muted-foreground">닫힘 {closed.length}개</span>}</div>;
}
export function LodgingGenderPlanner({seasonId,disabled,onApplied}:{seasonId:string;disabled?:boolean;onApplied:()=>void}){
  const role=useAuthRole(), [open,setOpen]=useState(false),[confirm,setConfirm]=useState(false),[target,setTarget]=useState(80);
  const load=useServerFn(getLodgingGenderPlan),save=useServerFn(saveLodgingGenderPlan);
  const query=useQuery({queryKey:["lodging-gender-recommendation",seasonId],enabled:open&&(role==="admin"||role==="staff"),retry:false,staleTime:0,
    queryFn:()=>load({data:{password:getSessionPassword()??"",seasonId}})});
  const snapshot=query.data;
  const result=useMemo(()=>snapshot?recommendLodgingGenders(snapshot.rooms,snapshot.demand,target):null,[snapshot,target]);
  const mutation=useMutation({mutationFn:async()=>{
    if(!snapshot||!result?.valid||!snapshot.applyAvailable||role!=="admin"||!confirm||query.isFetching||query.isError)throw new Error("다시 조회 후 적용해 주세요.");
    return save({data:{password:getSessionPassword()??"",plan:{seasonId,rooms:snapshot.rooms,changes:result.changes,demand:snapshot.demand,targetPct:target}}});
  },onSuccess:data=>{toast.success(data.changed+"개 숙소 성별 설정을 변경했습니다.");setConfirm(false);setOpen(false);onApplied();},
    onError:e=>{toast.error(e instanceof Error?e.message:"안전하게 적용할 수 없습니다.");setConfirm(false);void query.refetch();}});
  const grouped=useMemo(()=>{
    const groups=new Map<string,Map<string,GenderPlanRoom[]>>();
    for(const r of snapshot?.rooms??[]){
      const building=r.building?.trim()||"건물 미확인", floor=normalizeGenderPlanFloor(r.floor)?.label??"층 미확인";
      const floors=groups.get(building)??new Map<string,GenderPlanRoom[]>(); const list=floors.get(floor)??[]; list.push(r);floors.set(floor,list);groups.set(building,floors);
    }
    return [...groups].map(([building,floors])=>[building,[...floors].sort(([a],[b])=>(normalizeGenderPlanFloor(a)?.number??999)-(normalizeGenderPlanFloor(b)?.number??999)||a.localeCompare(b,"ko"))] as const);
  },[snapshot]);
  if(role!=="admin"&&role!=="staff")return null;
  const proposed=new Map(result?.rooms.map(r=>[r.roomId,r]));
  const remaining=result?result.unassigned.M+result.unassigned.F+result.unassigned.unknown:0;
  const canApply=role==="admin"&&!!snapshot?.applyAvailable&&!!result?.valid&&result.changes.length>0&&!query.isFetching&&!query.isError&&!mutation.isPending;
  return <>
    <Button size="sm" variant="outline" disabled={disabled} onClick={()=>{mutation.reset();setConfirm(false);setTarget(80);setOpen(true);}}><ArrowRightLeft className="h-4 w-4 mr-1"/>숙소 성별 배치 추천</Button>
    <Dialog open={open} onOpenChange={v=>{if(!mutation.isPending){setOpen(v);setConfirm(false);}}}>
      <DialogContent className="max-w-5xl max-h-[94dvh] overflow-y-auto gap-3 p-4 sm:p-6">
        <DialogHeader><DialogTitle>숙소 성별 배치 추천</DialogTitle><DialogDescription>아임웹 전체 숙박 신청 및 확정 사전접수 남녀 비율 기준. 층별 동일 성별, 교육관은 같은 성별끼리 연속 층 사용. 실제 설정은 적용 확인 전까지 변경하지 않습니다.</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" disabled={query.isFetching||mutation.isPending} onClick={()=>{mutation.reset();setConfirm(false);void query.refetch();}}>최신 집계 조회</Button>
          <label className="flex items-center gap-2 text-sm">목표 충원율 <input type="range" min="0" max="100" step="1" value={target} disabled={mutation.isPending} onChange={e=>{setConfirm(false);setTarget(+e.target.value);}} aria-label="추천 목표 충원율"/><b>{target}%</b></label>
          <span className="text-xs text-muted-foreground">실제 최대 정원은 별도이며 목표를 넘어도 추천합니다.</span>
        </div>
        {query.isFetching&&<p role="status" className="p-2 text-sm text-muted-foreground">최신 숙소와 인원을 확인하는 중…</p>}
        {mutation.isError&&<p role="alert" className="rounded border border-destructive p-3 text-sm">{mutation.error instanceof Error?mutation.error.message:"안전하게 적용할 수 없습니다."}</p>}
        {query.isError&&<p role="alert" className="rounded border border-destructive p-3 text-sm">{query.error instanceof Error?query.error.message:"최신 데이터를 가져올 수 없습니다."}</p>}
        {snapshot&&result&&!query.isError&&<>
          <Card className="p-3 space-y-2"><div className="font-bold">예상 숙박 {snapshot.homepage.lodging.toLocaleString()}명</div>
            <p className="text-sm tabular-nums">남 {snapshot.demand.M}명 · 여 {snapshot.demand.F}명 | 확정 명단: 남 {snapshot.homepage.confirmedMale} · 여 {snapshot.homepage.confirmedFemale}{snapshot.homepage.confirmedUnknown>0?" · 성별 미확인 "+snapshot.homepage.confirmedUnknown:""}</p>
            <div className="grid sm:grid-cols-2 gap-2"><div className="space-y-1"><b className="text-sm">현재 성별 설정</b><Totals rooms={snapshot.rooms}/></div><div className="space-y-1"><b className="text-sm">추천 성별 설정</b>{result.valid?<Totals rooms={result.rooms}/>:<p>추천 불가</p>}</div></div>
            {result.valid&&<div className="text-sm tabular-nums">예상 충원율 남 {result.capacity.M?Math.round(result.demand.M/result.capacity.M*100):0}% · 여 {result.capacity.F?Math.round(result.demand.F/result.capacity.F*100):0}% · 변경 {result.changes.length}개 숙소</div>}
            {result.valid&&remaining>0&&<p role="alert" className="font-semibold text-amber-700 dark:text-amber-300">층별 성별 규칙 및 정원에 따라 수용 부족 {remaining}명 (남 {result.unassigned.M} · 여 {result.unassigned.F})</p>}
            {!result.valid&&<p role="alert" className="text-destructive font-semibold">{result.reason}</p>}
            {result.warnings.map((w,i)=><p key={i} className="text-sm text-amber-700 dark:text-amber-300">{w}</p>)}
          </Card>
          {grouped.map(([building,floors])=>{
            const list=floors.flatMap(([,rooms])=>rooms);return <Card key={building} className="p-3 space-y-3">
              <div className="flex flex-wrap justify-between gap-1"><h3 className="font-bold text-lg">{building}</h3><div className="space-y-1"><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">현재</span><Totals rooms={list}/></div><div className="flex items-center gap-2"><span className="text-xs font-semibold">추천</span><Totals rooms={list.map(r=>({...r,gender:result.valid?proposed.get(r.id)?.gender??r.gender:r.gender}))}/></div></div></div>
              {floors.map(([floor,rooms])=><section key={floor} className="border-t pt-2 space-y-2"><div className="flex flex-wrap justify-between items-center gap-1"><b>{floor}</b><div className="space-y-1"><div className="flex items-center gap-2"><span className="text-xs text-muted-foreground">현재</span><Totals rooms={rooms}/></div><div className="flex items-center gap-2"><span className="text-xs font-semibold">추천</span><Totals rooms={rooms.map(r=>({...r,gender:result.valid?proposed.get(r.id)?.gender??r.gender:r.gender}))}/></div></div></div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">{rooms.map(r=>{
                  const p=proposed.get(r.id),g=result.valid?p?.gender??r.gender:r.gender, occ=r.occupiedMale+r.occupiedFemale+r.occupiedUnknown;
                  return <div key={r.id} className={"rounded-lg p-3 border text-sm space-y-1 "+roomClass(g,r.active)}>
                    <div className="font-semibold">{r.name}</div><div>{!r.active?"닫힘":sex(g)+" · "+r.capacity+"명"}</div>
                    <div className="text-xs">{!r.active?"계산 제외":p?.changed?sex(r.gender)+" → "+sex(g)+" · 변경":sex(r.gender)+" · 유지"}{occ>0?" · 실제 "+occ+"명":""}</div>
                  </div>;
                })}</div></section>)}
            </Card>;
          })}
          {role==="admin"&&!snapshot.applyAvailable&&<p role="status" className="text-sm bg-muted rounded p-3">안전한 일괄 적용 기능이 서버에서 준비되지 않았습니다. 추천은 가능하며 실제 변경은 비활성화됩니다.</p>}
          {role==="staff"&&<p className="text-sm text-muted-foreground">실제 성별 설정 변경은 전체관리자만 가능합니다.</p>}
          {confirm&&canApply?<Card className="p-3 border-amber-500 space-y-2">
            <p className="font-semibold">다음 {result.changes.length}개 숙소의 성별 설정만 변경합니다. 기존 참가자 배정에는 손대지 않습니다.</p>
            {remaining>0&&<p className="text-amber-700 text-sm">수용 부족 {remaining}명이 남습니다. 부족 인원을 확인해 주세요.</p>}
            <ul className="text-sm grid sm:grid-cols-2 gap-1">{result.rooms.filter(r=>r.changed).map(r=><li key={r.roomId}>{r.building} {r.floor} {r.name}: {sex(r.currentGender)} → {sex(r.gender)}</li>)}</ul>
            <div className="flex gap-2"><Button variant="outline" onClick={()=>setConfirm(false)}>취소</Button><Button onClick={()=>mutation.mutate()} disabled={!canApply}>실제 숙소 성별 적용 확인</Button></div>
          </Card>:<Button disabled={!canApply} onClick={()=>setConfirm(true)}>{mutation.isPending?"안전하게 적용 중…":"실제 배치에 적용"}</Button>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
