// "명단 제출 시 담당자" + 메모 표시·수정 (admin/staff). 인쇄 시 숨김.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getSessionPassword } from "@/lib/session-password";
import { listHandoverNotes, saveHandoverNote } from "@/lib/pre-registration-handover.functions";
import { formatHandoverPhone, HANDOVER_MEMO_MAX, type HandoverNote } from "@/lib/pre-registration-handover";

export function useHandoverNotes(seasonId: string | undefined) {
  const list = useServerFn(listHandoverNotes);
  const q = useQuery({
    queryKey: ["handover-notes", seasonId],
    enabled: !!seasonId,
    queryFn: async () => {
      const password = getSessionPassword();
      if (!password) return [] as HandoverNote[];
      return list({ data: { password, seasonId: seasonId! } });
    },
  });
  const map = new Map<string, HandoverNote>();
  for (const n of q.data ?? []) map.set(n.preRegistrationId, n);
  return { map, isError: q.isError };
}

function Row({ id, currentManager, note }: { id: string; currentManager?: string; note?: HandoverNote }) {
  const qc = useQueryClient();
  const save = useServerFn(saveHandoverNote);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(note?.name ?? "");
  const [phone, setPhone] = useState(formatHandoverPhone(note?.phone ?? null));
  const [memo, setMemo] = useState(note?.memo ?? "");
  const m = useMutation({
    mutationFn: async () => {
      const password = getSessionPassword();
      if (!password) throw new Error("다시 로그인해 주세요.");
      return save({ data: { password, preRegistrationId: id, name, phone, memo } });
    },
    onSuccess: () => { toast.success("저장했습니다."); setEditing(false); qc.invalidateQueries({ queryKey: ["handover-notes"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "저장에 실패했습니다."),
  });
  const hasOrig = !!(note?.name || note?.phone);
  const start = () => { setName(note?.name ?? ""); setPhone(formatHandoverPhone(note?.phone ?? null)); setMemo(note?.memo ?? ""); setEditing(true); };
  return (
    <div className="rounded border bg-background p-2 text-sm">
      {currentManager !== undefined && <div className="mb-1 text-xs text-muted-foreground">현재 담당자: {currentManager || "-"}</div>}
      {!editing ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <div className="min-w-0 space-y-1">
            <div>명단 제출 시 담당자: {hasOrig ? `${note?.name || "-"} · ${formatHandoverPhone(note?.phone ?? null) || "-"}` : <span className="text-muted-foreground">담당자 변경 없음</span>}</div>
            <div className="whitespace-pre-wrap break-words">메모: {note?.memo || <span className="text-muted-foreground">-</span>}</div>
          </div>
          <Button size="sm" variant="outline" onClick={start}>메모 수정</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input aria-label="명단 제출 시 담당자 이름" placeholder="이름" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} />
            <Input aria-label="명단 제출 시 담당자 연락처" placeholder="010-0000-0000" inputMode="numeric" value={phone}
              onChange={(e) => setPhone(formatHandoverPhone(e.target.value.replace(/\D/g, "").slice(0, 11)))} />
          </div>
          <Textarea aria-label="메모" placeholder="메모" value={memo} maxLength={HANDOVER_MEMO_MAX} onChange={(e) => setMemo(e.target.value)} rows={2} />
          <div className="flex justify-end gap-2">
            <span className="mr-auto text-xs text-muted-foreground">{memo.length}/{HANDOVER_MEMO_MAX}</span>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={m.isPending}>취소</Button>
            <Button size="sm" onClick={() => m.mutate()} disabled={m.isPending}>저장</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function HandoverNotePanel({ seasonId, regs, showCurrent }: { seasonId: string | undefined; regs: { id: string; managerName: string }[]; showCurrent?: boolean }) {
  const { map, isError } = useHandoverNotes(seasonId);
  if (!regs.length) return null;
  return (
    <div className="mt-3 space-y-2 rounded border bg-muted/30 p-2 print:hidden">
      <div className="text-sm font-medium">담당자 기록 · 메모</div>
      {isError && <div className="text-xs text-destructive">기록을 불러오지 못했습니다.</div>}
      {regs.map((r) => (
        <Row key={`${r.id}-${map.get(r.id)?.updatedAt ?? ""}`} id={r.id} note={map.get(r.id)} currentManager={showCurrent ? r.managerName : undefined} />
      ))}
    </div>
  );
}
