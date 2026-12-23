// 사전접수 관리: 접수 기본 정보(교회명·교단·담당자명·연락처) 수정 창.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DenominationSelect } from "@/components/denomination-select";
import { Phone010Input } from "@/components/phone-010-input";
import { formatPhone } from "@/lib/phone-format";
import { updatePreRegistrationBasicInfo } from "@/lib/pre-registration-basic-info.functions";
import { basicInfoDiff, normalizeBasicInfo, type BasicInfoValues } from "@/lib/pre-registration-basic-info";

type Reg = {
  id: string; church_name: string; denomination: string | null; manager_name: string; manager_phone: string;
  members: { id: string; name: string; phone: string | null }[];
};

const SEGERO_DEPARTMENTS: readonly string[] = [
  "중등부", "고등부", "3청년회", "2청년회", "1청년회", "바른청년", "성도",
];
const isSegeroChurch = (name: string) => name.trim().replace(/\s+/g, "") === "세계로교회";

export function BasicInfoEditButton({ password, reg, disabled, label = "기본 정보 수정", enableSegeroDepartments = false }: {
  password: string; reg: Reg; disabled?: boolean; label?: string; enableSegeroDepartments?: boolean;
}) {
  const qc = useQueryClient();
  const save = useServerFn(updatePreRegistrationBasicInfo);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ churchName: "", denomination: "", managerName: "", managerPhone: "" });
  const [review, setReview] = useState<{ next: BasicInfoValues; lines: string[]; phoneChanged: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const before: BasicInfoValues = { church_name: reg.church_name, denomination: reg.denomination, manager_name: reg.manager_name, manager_phone: reg.manager_phone };
  const start = () => {
    setF({ churchName: reg.church_name, denomination: reg.denomination ?? "", managerName: reg.manager_name, managerPhone: reg.manager_phone.replace(/\D/g, "") });
    setReview(null); setError(null); setOpen(true);
  };
  const toReview = () => {
    try {
      const next = normalizeBasicInfo(f);
      const lines = basicInfoDiff(before, next).map((line) =>
        showDepartments && line.startsWith("교단:") ? line.replace(/^교단:/, "교육부서 · 성도:") : line,
      );
      if (!lines.length) { setError("변경된 내용이 없습니다."); return; }
      setError(null);
      setReview({ next, lines, phoneChanged: before.manager_phone.replace(/\D/g, "") !== next.manager_phone });
    } catch (e) { setError(e instanceof Error ? e.message : "입력값을 확인해 주세요."); }
  };
  const submit = async () => {
    setSaving(true); setError(null);
    try {
      const res = await save({ data: { password, id: reg.id, ...f } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["pre-reg-admin"] }),
        qc.invalidateQueries({ queryKey: ["pre-reg-admin-changes", reg.id] }),
        qc.invalidateQueries({ queryKey: ["handover-notes"] }),
        qc.invalidateQueries({ queryKey: ["registry"] }),
        qc.invalidateQueries({ queryKey: ["church-managers"] }),
      ]);
      toast.success(res.churchNote ? `기본 정보를 수정했습니다. (${res.churchNote})` : "기본 정보를 수정했습니다.");
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장에 실패했습니다.");
    } finally { setSaving(false); }
  };
  const pickable = reg.members.filter((m) => m.name.trim());
  const showDepartments = enableSegeroDepartments && isSegeroChurch(reg.church_name) && isSegeroChurch(f.churchName);
  const legacyDepartment = f.denomination && !SEGERO_DEPARTMENTS.includes(f.denomination) ? f.denomination : null;

  return (
    <>
      <Button size="sm" variant="outline" onClick={start} disabled={disabled}>{label}</Button>
      <Dialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{review ? "변경 내용 확인" : "기본 정보 수정"}</DialogTitle></DialogHeader>
          {!review ? (
            <div className="space-y-3">
              <div className="space-y-1"><Label htmlFor="bi-church">교회명</Label>
                <Input id="bi-church" value={f.churchName} onChange={(e) => setF({ ...f, churchName: e.target.value })} /></div>
              <div className="space-y-1">
                {showDepartments ? (
                  <>
                    <Label htmlFor="bi-department">교육부서 · 성도</Label>
                    <Select value={`value:${f.denomination}`} onValueChange={(v) => setF({ ...f, denomination: v.slice(6) })}>
                      <SelectTrigger id="bi-department"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="value:">미지정</SelectItem>
                        {legacyDepartment && <SelectItem value={`value:${legacyDepartment}`} disabled>{legacyDepartment} (기존 값)</SelectItem>}
                        {SEGERO_DEPARTMENTS.map((department) => (
                          <SelectItem key={department} value={`value:${department}`}>{department}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </>
                ) : (
                  <>
                    <Label>교단명</Label>
                    <DenominationSelect value={f.denomination} onChange={(v) => setF({ ...f, denomination: v })} />
                  </>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="bi-manager">담당자명</Label>
                  {pickable.length > 0 && (
                    <Select value="" onValueChange={(id) => {
                      const m = pickable.find((x) => x.id === id);
                      if (m) setF({ ...f, managerName: m.name, managerPhone: m.phone ? m.phone.replace(/\D/g, "") : f.managerPhone });
                    }}>
                      <SelectTrigger aria-label="참석자에서 선택" className="h-8 w-auto text-xs"><SelectValue placeholder="참석자에서 선택" /></SelectTrigger>
                      <SelectContent>
                        {pickable.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.name}{m.phone ? ` (${formatPhone(m.phone)})` : ""}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <Input id="bi-manager" value={f.managerName} onChange={(e) => setF({ ...f, managerName: e.target.value })} />
              </div>
              <div className="space-y-1"><Label>담당자 연락처</Label>
                <Phone010Input value={f.managerPhone} onChange={(v) => setF({ ...f, managerPhone: v })} /></div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setOpen(false)}>취소</Button>
                <Button onClick={toReview}>다음</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <ul className="space-y-1">{review.lines.map((l) => <li key={l} className="break-words">{l}</li>)}</ul>
              {review.phoneChanged && <p className="rounded-md bg-muted p-2">이후 알림톡 재발송은 새 번호로 갑니다.</p>}
              {error && <p className="text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setReview(null)} disabled={saving}>뒤로</Button>
                <Button onClick={submit} disabled={saving}>{saving ? "저장 중…" : "저장"}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
