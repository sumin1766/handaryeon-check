import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TOILOR_REFERENCE, summarizeToilorRooms, toilorTotals } from "@/lib/lodging-toilor-reference";

type Props = {
  seasonName: string;
  summary?: ReturnType<typeof summarizeToilorRooms>;
  fetching?: boolean;
};

export function LodgingToilorReference({ seasonName, summary, fetching }: Props) {
  const all = toilorTotals(TOILOR_REFERENCE);
  const openUnknown = summary ? summary.openRoomCount - summary.openKnownCount : 0;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">토이론 기준표 (50m·60m)</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[92vw] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>숙소별 토이론 기준표</DialogTitle>
          <DialogDescription>지난 캠프 셋팅표에 기재된 롤 수입니다. 50m와 60m의 값은 각각 별도 구매 기준이며, 실제 배정이나 구매 기록을 변경하지 않습니다.</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">지난 기준표 전체 · {TOILOR_REFERENCE.length}곳</p>
          <p className="mt-1 font-semibold tabular-nums">50m {all.rolls50}개 · 60m {all.rolls60}개</p>
        </div>
        <div className="rounded-lg border p-3 space-y-1">
          <p className="font-semibold text-sm">{seasonName} · 현재 개방 숙소 기준</p>
          {summary ? (
            <>
              <p className="text-sm tabular-nums">전체 개방 {summary.openRoomCount}곳 중 기준 확인 {summary.openKnownCount}곳</p>
              <p className="font-semibold tabular-nums">확인된 합계: 50m {summary.openTotals.rolls50}개 · 60m {summary.openTotals.rolls60}개</p>
              {openUnknown > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">수량 미확인 개방 숙소 {openUnknown}곳 제외 · 실제 필요한 총량은 더 많을 수 있습니다.</p>}
              {fetching && <p className="text-xs text-muted-foreground">숙소 현황 갱신 중…</p>}
            </>
          ) : <p className="text-sm text-muted-foreground">현재 숙소 현황을 {fetching ? "불러오는 중입니다." : "확인할 수 없습니다."} 아래는 원본 참고 자료입니다.</p>}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {(["본당", "교육관"] as const).map(building => {
            const rows = TOILOR_REFERENCE.filter(row => row.building === building);
            const total = toilorTotals(rows);
            return (
              <div key={building} className="min-w-0 rounded-lg border p-2">
                <h3 className="mb-2 px-1 text-sm font-semibold">{building}</h3>
                <table className="w-full text-xs tabular-nums">
                  <caption className="sr-only">{building} 토이론 50m·60m 기준 롤 수</caption>
                  <thead className="bg-muted/50">
                    <tr><th scope="col" className="p-1 text-left">원본 숙소명</th><th scope="col" className="p-1 text-right">50m</th><th scope="col" className="p-1 text-right">60m</th><th scope="col" className="p-1 text-right">현황</th></tr>
                  </thead>
                  <tbody>
                    {rows.map(row => {
                      const matches = summary?.matches.get(row) ?? [];
                      const status = !summary ? "—" : matches.length > 1 ? "중복 확인" : matches.length === 0 ? "미등록" : !summary.knownById.has(matches[0].id) ? "미확인" : matches[0].active ? "개방" : "닫힘";
                      return (
                        <tr key={row.sourceName} className="border-b">
                          <th scope="row" className="p-1.5 text-left font-normal break-keep">{row.sourceName}{matches.length === 1 && matches[0].name !== row.sourceName && <span className="block text-[10px] text-muted-foreground">{matches[0].name}</span>}</th>
                          <td className="p-1 text-right whitespace-nowrap">{row.rolls50}개</td>
                          <td className="p-1 text-right whitespace-nowrap">{row.rolls60}개</td>
                          <td className="p-1 text-right text-muted-foreground whitespace-nowrap">{status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot><tr className="font-semibold"><th scope="row" className="p-1.5 text-left">합계</th><td className="p-1 text-right">{total.rolls50}개</td><td className="p-1 text-right">{total.rolls60}개</td><td /></tr></tfoot>
                </table>
              </div>
            );
          })}
        </div>
        {!!summary?.missing.length && (
          <div className="rounded-lg border border-amber-400/40 p-3 space-y-1">
            <h3 className="text-sm font-semibold">기준 미확인 숙소 (합계 제외)</h3>
            <p className="text-xs text-muted-foreground">원본 표에 없거나 이름·상태가 확실하지 않은 숙소입니다. 수량을 임의로 정하지 않았습니다.</p>
            <ul className="space-y-1 text-xs">
              {summary.missing.map(room => <li key={room.id}>{room.building ?? "건물 미확인"} · {room.name ?? "숙소명 미확인"} ({room.active === true ? "개방" : room.active === false ? "닫힘" : "상태 미확인"})</li>)}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">개방 숙소별 기준 롤 수의 합계이며, 실제 구매량·재고·방의 가구나 면적 변경 여부는 별도 확인이 필요합니다.</p>
      </DialogContent>
    </Dialog>
  );
}
