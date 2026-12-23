import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { useActiveSeason } from "@/lib/use-active-season";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sdb } from "@/lib/secure-db";
import { fetchAll } from "@/lib/fetch-all";
import { resilientQueryCache, writeCachedData } from "@/lib/query-session-cache";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { notifyDataChanged, useRealtimeInvalidate } from "@/lib/use-realtime";
import { useAuthRole } from "@/lib/use-auth-role";
import { useChurchManagers, type ChurchManagerInfo } from "@/lib/use-church-managers";
import { ChurchManagersCell } from "@/components/church-managers-cell";
import { HandoverNotePanel } from "@/components/handover-note-panel";
import { num, formatKst } from "@/lib/format";
import { Plus, Trash2, Pencil, X, Save, Search, Merge, RefreshCw } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { findDuplicateGroups, type DuplicateGroup } from "@/lib/duplicate-check";
import { DuplicateBanner } from "@/components/duplicate-banner";
import { DuplicateCompareDialog } from "@/components/duplicate-compare-dialog";
import { DismissedPairsPanel } from "@/components/dismissed-pairs-panel";
import { useDuplicateDismissals } from "@/lib/use-duplicate-dismissals";
import { useServerFn } from "@tanstack/react-start";
import { getSessionPassword } from "@/lib/session-password";
import { recordRegistryEdit } from "@/lib/registry-change-log.functions";
import { listPreRegistrations } from "@/lib/pre-registration-admin.functions";
import { updatePreRegistrationBasicInfo } from "@/lib/pre-registration-basic-info.functions";
import { BasicInfoEditButton } from "@/components/pre-registration-basic-info-dialog";
import { DenominationSelect } from "@/components/denomination-select";
import { batchColorIndex } from "@/lib/change-diff";
import {
  findLinkedPreRegistrations,
  deleteChurchWithPreRegistrations,
} from "@/lib/pre-registration-delete.functions";

/** 교회 삭제 — 연결된 활성 시즌 사전접수 건이 있으면 확인 후 함께 삭제(양방향 동기화). */
function useSyncedChurchDelete() {
  const findLinked = useServerFn(findLinkedPreRegistrations);
  const deleteSynced = useServerFn(deleteChurchWithPreRegistrations);
  return async (churchId: string) => {
    const password = getSessionPassword();
    if (password) {
      let linked: { id: string; church_name: string; head_count: number }[] = [];
      try {
        linked = await findLinked({ data: { password, churchId } });
      } catch {
        linked = [];
      }
      if (linked.length) {
        const ok = window.confirm(
          `이 교회는 사전접수 건(${linked.map((l) => l.church_name).join(", ")})과 연결되어 있습니다.\n삭제하면 연결된 사전접수 건도 함께 삭제됩니다.\n\n계속할까요?`,
        );
        if (!ok) return false;
      }
      try {
        await deleteSynced({ data: { password, churchId, alsoDeletePreReg: linked.length > 0 } });
        return true;
      } catch (e: any) {
        if (linked.length) throw e; // 사전접수 연결 건은 반드시 동기화 삭제되어야 한다
      }
    }
    const { error } = await sdb.from("churches").delete().eq("id", churchId);
    if (error) throw error;
    return true;
  };
}

export const Route = createFileRoute("/registry")({
  head: () => ({ meta: [
    { title: "접수 명단 — 한다련 캠프" },
    { name: "description", content: "접수된 교회와 참석자 명단을 조회합니다." },
    { property: "og:title", content: "접수 명단 — 한다련 캠프" },
    { property: "og:description", content: "접수된 교회와 참석자 명단을 조회합니다." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>) => ({
    openChurch: typeof s.openChurch === "string" ? s.openChurch : undefined,
    from: s.from === "onsite" || s.from === "intake-sheet" ? s.from : undefined,
    row: typeof s.row === "string" ? s.row : undefined,
  }),
  component: RegistryPage,
});

type CatKey = "ms_l" | "fs_l" | "ma_l" | "fa_l" | "ms_n" | "fs_n" | "ma_n" | "fa_n";
const CATS: { key: CatKey; label: string; short: string; gender: "M" | "F"; age: "student" | "adult"; lodging: boolean }[] = [
  { key: "ms_l", label: "남학생 (숙박)", short: "남학(숙)", gender: "M", age: "student", lodging: true },
  { key: "ms_n", label: "남학생 (비숙박)", short: "남학(비)", gender: "M", age: "student", lodging: false },
  { key: "fs_l", label: "여학생 (숙박)", short: "여학(숙)", gender: "F", age: "student", lodging: true },
  { key: "fs_n", label: "여학생 (비숙박)", short: "여학(비)", gender: "F", age: "student", lodging: false },
  { key: "ma_l", label: "남자어른 (숙박)", short: "남어(숙)", gender: "M", age: "adult", lodging: true },
  { key: "ma_n", label: "남자어른 (비숙박)", short: "남어(비)", gender: "M", age: "adult", lodging: false },
  { key: "fa_l", label: "여자어른 (숙박)", short: "여어(숙)", gender: "F", age: "adult", lodging: true },
  { key: "fa_n", label: "여자어른 (비숙박)", short: "여어(비)", gender: "F", age: "adult", lodging: false },
];

function catKeyOf(p: { gender: string; age_group: string; lodging: boolean }): CatKey | null {
  const found = CATS.find((c) => c.gender === p.gender && c.age === p.age_group && c.lodging === p.lodging);
  return found?.key ?? null;
}

/** 참석자 인라인 편집 비활성화 — 모든 명단 수정은 /rosters(명단 수정)에서. */
const ROSTER_INLINE_EDIT = false;

type Person = { id?: string; name: string; note: string; created_at?: string | null; pre_registration_id?: string | null };

function RegistryPage() {
  const { season } = useActiveSeason();
  const role = useAuthRole();
  const canEdit = role === "admin" || role === "staff";
  const { openChurch, from, row } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [search, setSearch] = useState("");
  const [segueOnly, setSegueOnly] = useState(false);
  const [sortByName, setSortByName] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [compareGroup, setCompareGroup] = useState<DuplicateGroup | null>(null);
  const qc = useQueryClient();
  const registryKey = ["registry", season?.id] as const;


  const syncedDelete = useSyncedChurchDelete();
  const deleteChurch = useMutation({
    mutationFn: async (id: string) => syncedDelete(id),
    onSuccess: (done) => {
      if (!done) return;
      toast.success("삭제 완료");
      qc.invalidateQueries({ queryKey: ["registry"] });
      qc.invalidateQueries({ queryKey: ["pre-list"] });
      qc.invalidateQueries({ queryKey: ["intake"] });
      qc.invalidateQueries({ queryKey: ["pre-reg-admin"] });
      notifyDataChanged();
    },
    onError: (e: any) => toast.error(e.message ?? "삭제 실패"),
  });

  useRealtimeInvalidate(["churches", "people"], [["registry", season?.id]]);
  const managers = useChurchManagers(season?.id);

  const { data, refetch, isFetching } = useQuery({
    queryKey: registryKey,
    enabled: !!season?.id,
    queryFn: async () => {
      const { data: churches } = await sdb
        .from("churches").select("*").eq("season_id", season!.id).order("created_at");
      const ids = (churches ?? []).map((c: any) => c.id);
      const people = ids.length
        ? await fetchAll<any>("people", (q) => q.select("*").in("church_id", ids))
        : [];
      const result = { churches: churches ?? [], people };
      writeCachedData(registryKey, result);
      return result;
    },
    ...resilientQueryCache<any>(registryKey),
  });

  const churches = data?.churches ?? [];
  const people = data?.people ?? [];

  const peopleByChurch = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const p of people) {
      const arr = m.get(p.church_id) ?? [];
      arr.push(p);
      m.set(p.church_id, arr);
    }
    return m;
  }, [people]);

  const churchById = useMemo(() => new Map(churches.map((c: any) => [c.id, c])), [churches]);

  useEffect(() => {
    if (openChurch && churchById.has(openChurch)) setOpenId(openChurch);
  }, [openChurch, churchById]);

  const dismissals = useDuplicateDismissals(season?.id);

  const duplicateGroups = useMemo(
    () => findDuplicateGroups(churches as any, people as any, dismissals.set),
    [churches, people, dismissals.set],
  );

  // Extended search: name / affiliation (church name + denomination) / phone (digits only)
  const trimmed = search.trim();
  const digitsOnly = (s: string) => (s ?? "").replace(/\D+/g, "");
  const searchDigits = digitsOnly(trimmed);
  const isDigitQuery = trimmed.length > 0 && searchDigits.length > 0 && /^[\d\s-]+$/.test(trimmed);

  const personMatches = (p: any, c: any) => {
    if (!trimmed) return false;
    if (p.name && p.name.includes(trimmed)) return true;
    if (c?.name && c.name.includes(trimmed)) return true;
    if (c?.denomination && c.denomination.includes(trimmed)) return true;
    if (c?.contact_name && c.contact_name.includes(trimmed)) return true;
    if (isDigitQuery && c?.phone && digitsOnly(c.phone).includes(searchDigits)) return true;
    return false;
  };

  const churchMatches = (c: any) => {
    if (!trimmed) return true;
    if (c.name && c.name.includes(trimmed)) return true;
    if (c.denomination && c.denomination.includes(trimmed)) return true;
    if (c.contact_name && c.contact_name.includes(trimmed)) return true;
    if (isDigitQuery && c.phone && digitsOnly(c.phone).includes(searchDigits)) return true;
    const ps = peopleByChurch.get(c.id) ?? [];
    if (ps.some((p: any) => p.name?.includes(trimmed))) return true;
    return false;
  };

  const nameMatches = trimmed
    ? people.filter((p: any) => personMatches(p, churchById.get(p.church_id)))
    : [];


  return (
    <AppShell>
      <div className="space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">접수 명단</h1>
            <p className="text-sm text-muted-foreground">
              사전접수 · 현장접수 통합 명단 · 이름 검색으로 소속 교회/담당자 확인
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              refetch();
              qc.invalidateQueries({ queryKey: ["pre-reg-admin"] });
            }}
            disabled={isFetching}
          >
            <RefreshCw className={`h-4 w-4 mr-1 ${isFetching ? "animate-spin" : ""}`} />
            새로고침
          </Button>
        </header>

        <DuplicateBanner
          groups={duplicateGroups}
          onCompareGroup={(g) => setCompareGroup(g)}
          onDelete={canEdit ? (id) => deleteChurch.mutate(id) : undefined}
        />
        <DismissedPairsPanel
          rows={dismissals.rows}
          churchById={churchById as any}
          onRestore={(id) => dismissals.restore.mutate(id)}
        />

        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="이름 / 교회 / 교단 / 담당자 / 전화번호"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <Button
              type="button"
              variant={sortByName ? "default" : "outline"}
              size="sm"
              onClick={() => setSortByName((v) => !v)}
              className="whitespace-nowrap"
              title="교회명 가나다순 정렬 (렌더 순서만 변경)"
            >
              {sortByName ? "원래 순서" : "가나다순"}
            </Button>
            <Button
              type="button"
              variant={segueOnly ? "default" : "outline"}
              size="sm"
              onClick={() => setSegueOnly((v) => !v)}
              className="whitespace-nowrap"
            >
              {segueOnly ? (
                <>
                  <span className="hidden sm:inline">전체 교회 보기</span>
                  <span className="sm:hidden">전체 보기</span>
                </>
              ) : (
                <>
                  <span className="hidden sm:inline">세계로교회만 보기</span>
                  <span className="sm:hidden">세계로만</span>
                </>
              )}
            </Button>
            <Link
              to="/segue-merge"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-3 text-xs font-semibold text-primary hover:bg-primary/10 whitespace-nowrap"
              title="세계로 관련 교회들에 흩어진 인원을 통합 세계로교회 레코드로 취합"
            >
              <Merge className="h-3.5 w-3.5" />세계로교회 취합
            </Link>
            {trimmed && (
              <button onClick={() => setSearch("")} className="text-xs text-muted-foreground hover:text-foreground">초기화</button>
            )}
          </div>
          {trimmed && (
            <div className="text-xs text-muted-foreground px-1">
              검색어 <b className="text-foreground">"{search}"</b> · 인원 매칭 {nameMatches.length}명
              {isDigitQuery && <span className="ml-1">· 전화번호는 숫자만 비교</span>}
            </div>
          )}
          {trimmed && nameMatches.length > 0 && (
            <div className="rounded border bg-muted/30 p-2 space-y-1">
              <div className="text-[11px] text-muted-foreground px-1">이름 검색 결과 ({nameMatches.length}명)</div>
              {nameMatches.slice(0, 30).map((p: any) => {
                const c = churchById.get(p.church_id) as any;
                if (!c) return null;
                return (
                  <button
                    key={p.id}
                    onClick={() => setOpenId(c.id)}
                    className="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-sm hover:bg-background"
                  >
                    <span className="font-medium">
                      {p.name}
                      {p.note && <span className="ml-1 text-xs text-muted-foreground">({p.note})</span>}
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      {c.name}
                      {c.contact_name && ` · ${c.contact_name}`}
                      {c.phone && ` · ${c.phone}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs">
              <tr>
                <th className="text-left px-3 py-2">교회</th>
                <th className="text-left px-3 py-2">담당자 / 연락처</th>
                <th className="text-center px-2 py-2">출처</th>
                {CATS.map((c) => (
                  <th key={c.key} className="text-right px-1.5 py-2">{c.short}</th>
                ))}
                <th className="text-right px-2 py-2 bg-primary/5">총인원</th>
                {canEdit && <th className="px-2 py-2 w-28"></th>}
              </tr>
            </thead>
            <tbody>
              {(() => {
                const filtered = churches.filter((c: any) => {
                  const matchesSegue = !segueOnly || (c.name && c.name.includes("세계로"));
                  return churchMatches(c) && matchesSegue;
                });
                const ordered = sortByName
                  ? [...filtered].sort((a: any, b: any) => (a.name ?? "").localeCompare(b.name ?? "", "ko"))
                  : filtered;
                return ordered;
              })()
                .map((c: any) => {

                  const ps = peopleByChurch.get(c.id) ?? [];
                  const counts: Record<CatKey, number> = {
                    ms_l: 0, ms_n: 0, fs_l: 0, fs_n: 0, ma_l: 0, ma_n: 0, fa_l: 0, fa_n: 0,
                  };
                  for (const p of ps) {
                    const k = catKeyOf(p);
                    if (k) counts[k]++;
                  }
                  const matchedNames = trimmed
                    ? ps.filter((p: any) => p.name?.includes(trimmed)).map((p: any) => p.name)
                    : [];
                  return (
                    <tr
                      key={c.id}
                      className="border-t hover:bg-muted/30 transition-colors cursor-pointer"
                      onClick={() => setOpenId(c.id)}
                    >
                      <td className="px-3 py-2 font-medium">
                        {c.name}
                        {c.denomination && <span className="ml-1 text-[11px] text-muted-foreground">({c.denomination})</span>}
                        {matchedNames.length > 0 && (
                          <div className="text-[11px] text-emerald-600 mt-0.5">
                            매칭: {matchedNames.slice(0, 4).join(", ")}{matchedNames.length > 4 ? "…" : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <ChurchManagersCell
                          churchId={c.id}
                          info={managers.map.get(c.id)}
                          fallbackName={c.contact_name}
                          fallbackPhone={c.phone}
                          isAdmin={role === "admin"}
                          onChanged={() => managers.refetch()}
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${c.source === "onsite" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
                          {c.source === "onsite" ? "현장" : "사전"}
                        </span>
                      </td>
                      {CATS.map((cc) => (
                        <td key={cc.key} className="text-right px-1.5 py-2 tabular-nums">{counts[cc.key] || ""}</td>
                      ))}
                      <td className="text-right px-2 py-2 font-semibold tabular-nums bg-primary/5">{ps.length}</td>
                      {canEdit && (
                        <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                          <div className="flex gap-1 justify-end">
                            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setOpenId(c.id)}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              {churches.length === 0 && (
                <tr><td colSpan={canEdit ? 13 : 12} className="text-center py-10 text-sm text-muted-foreground">등록된 교회가 없습니다.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>

      {openId && churchById.has(openId) && (
        <ChurchDialog
          church={churchById.get(openId) as any}
          people={peopleByChurch.get(openId) ?? []}
          canEdit={canEdit}
          managerInfo={managers.map.get(openId)}
          onClose={() => {
            setOpenId(null);
            if (from === "onsite") {
              navigate({ to: "/onsite", search: {} as any, replace: true });
            } else if (from === "intake-sheet") {
              navigate({ to: "/intake-sheet", search: {} as any, hash: row ? `church-row-${row}` : undefined, replace: true });
            } else if (openChurch) {
              navigate({ search: {} as any, replace: true });
            }
          }}
        />
      )}

      <DuplicateCompareDialog
        group={compareGroup}
        people={people as any}
        onClose={() => setCompareGroup(null)}
        onEdit={(id) => { setCompareGroup(null); setOpenId(id); }}
        onDelete={canEdit ? (id) => deleteChurch.mutate(id) : undefined}
        onDismissPair={(a, b) => dismissals.dismiss.mutate({ a, b })}
        editLabel="상세"
      />
    </AppShell>
  );
}

function ChurchDialog({
  church, people, canEdit, onClose, managerInfo,
}: { church: any; people: any[]; canEdit: boolean; onClose: () => void; managerInfo?: ChurchManagerInfo }) {
  // 대표 담당자가 지정돼 있으면 "표시만" 대표 기준으로 통일한다(원본 저장값은 그대로).
  const primaryManager =
    managerInfo?.primaryPreRegistrationId ? managerInfo.primary ?? null : null;
  const qc = useQueryClient();
  const [name, setName] = useState(church.name ?? "");
  const [denom, setDenom] = useState(church.denomination ?? "");
  // For this church only, preserve the legacy field used by the dashboard for departments.
  const isSegero = (value: string) => value.trim().replace(/\s+/g, "") === "세계로교회";
  const departmentField = isSegero(name);
  const [contact, setContact] = useState(church.contact_name ?? "");
  const [phone, setPhone] = useState(church.phone ?? "");
  const [memo, setMemo] = useState(church.memo ?? "");
  const [editing, setEditing] = useState(false);
  const cancelEdit = () => {
    setName(church.name ?? ""); setDenom(church.denomination ?? ""); setContact(church.contact_name ?? "");
    setPhone(church.phone ?? ""); setMemo(church.memo ?? ""); setEditing(false);
  };

  const initial: Record<CatKey, Person[]> = {
    ms_l: [], ms_n: [], fs_l: [], fs_n: [], ma_l: [], ma_n: [], fa_l: [], fa_n: [],
  };
  for (const p of people) {
    const k = catKeyOf(p);
    if (k) initial[k].push({ id: p.id, name: p.name ?? "", note: p.note ?? "", created_at: p.created_at ?? null, pre_registration_id: p.pre_registration_id ?? null });
  }
  const [cats, setCats] = useState<Record<CatKey, Person[]>>(initial);

  // 병합 교회의 신청 건 — 신청 시각 순으로 고정 정렬해 색·필터가 새로고침에도 같게 유지된다.
  const batches = useMemo(
    () =>
      [...(managerInfo?.managers ?? [])]
        .filter((m) => m.status === "applied" || m.status === "needs_review")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.preRegistrationId.localeCompare(b.preRegistrationId)),
    [managerInfo],
  );
  const batchIds = useMemo(() => batches.map((b) => b.preRegistrationId), [batches]);
  const merged = batchIds.length >= 2;
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const colorOf = (id: string | null | undefined) => (merged ? batchColorIndex(batchIds, id) : null);
  const matchesFilter = (p: Person) => batchFilter === "all" || (p.pre_registration_id ?? "none") === batchFilter;
  const newPersonBatch = batchFilter !== "all" && batchFilter !== "none" ? batchFilter : batchIds.length === 1 ? batchIds[0]! : null;
  const logEdit = useServerFn(recordRegistryEdit);

  const total = (Object.values(cats) as Person[][]).reduce((s, arr) => s + arr.filter((p) => p.name.trim()).length, 0);
  const hasUnassigned = merged && people.some((p: any) => !p.pre_registration_id);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("교회명 필수");
      const { error: eU } = await sdb.from("churches").update({
        name: name.trim(),
        denomination: (departmentField ? denom.trim() : denom) || null,
        contact_name: contact || null,
        phone: phone || null,
        memo: memo || null,
      }).eq("id", church.id);
      if (eU) throw eU;

      // 참석자 편집은 "명단 수정" 페이지로 일원화 — 여기서는 교회 정보만 저장한다.
      if (!ROSTER_INLINE_EDIT) return;
      // Diff-save people so existing rows keep their created_at.
      const keptIds = new Set<string>();
      const toInsert: any[] = [];
      const toUpdate: { id: string; fields: any }[] = [];
      const afterLog: any[] = [];
      for (const c of CATS) {
        for (const p of cats[c.key]) {
          if (!p.name.trim()) continue;
          const fields = {
            church_id: church.id,
            name: p.name.trim(),
            note: p.note || null,
            gender: c.gender,
            age_group: c.age,
            lodging: c.lodging,
          };
          const pre = p.id ? p.pre_registration_id ?? null : p.pre_registration_id ?? newPersonBatch;
          afterLog.push({ id: p.id ?? null, ...fields, pre_registration_id: pre });
          if (p.id) {
            keptIds.add(p.id);
            toUpdate.push({ id: p.id, fields });
          } else {
            toInsert.push(pre ? { ...fields, pre_registration_id: pre } : fields);
          }
        }
      }
      // Delete people that were removed from the editor.
      const existingIds: string[] = people.map((p: any) => p.id).filter(Boolean);
      const removedIds = existingIds.filter((id) => !keptIds.has(id));
      if (removedIds.length) {
        const { error: eD } = await sdb.from("people").delete().in("id", removedIds);
        if (eD) throw eD;
      }
      for (const u of toUpdate) {
        const { error: eU2 } = await sdb.from("people").update(u.fields).eq("id", u.id);
        if (eU2) throw eU2;
      }
      if (toInsert.length) {
        const { error: eI } = await sdb.from("people").insert(toInsert);
        if (eI) throw eI;
      }
      // 확정 건 변경 이력 — 저장은 이미 끝났으므로 기록 실패는 경고만 한다.
      const password = getSessionPassword();
      if (password) {
        try {
          await logEdit({
            data: {
              password,
              churchId: church.id,
              before: people.map((p: any) => ({
                id: p.id, name: p.name ?? "", note: p.note ?? null, gender: p.gender, age_group: p.age_group,
                lodging: !!p.lodging, pre_registration_id: p.pre_registration_id ?? null,
              })),
              after: afterLog.map((p) => ({ ...p, note: p.note ?? null })),
            },
          });
        } catch {
          toast.warning("명단은 저장됐지만 변경 이력 기록에 실패했습니다.");
        }
      }
    },
    onSuccess: () => {
      toast.success("저장 완료");
      qc.invalidateQueries({ queryKey: ["registry"] });
      qc.invalidateQueries({ queryKey: ["pre-list"] });
      qc.invalidateQueries({ queryKey: ["intake"] });
      qc.invalidateQueries({ queryKey: ["pre-reg-admin"] });
      qc.invalidateQueries({ queryKey: ["pre-reg-admin-changes"], refetchType: "all" });
      notifyDataChanged();
      onClose();
    },
    onError: (e: any) => toast.error(e.message ?? "저장 실패"),
  });

  const syncedDelete = useSyncedChurchDelete();
  const remove = useMutation({
    mutationFn: async () => syncedDelete(church.id),
    onSuccess: (done) => {
      if (!done) return;
      toast.success("삭제 완료");
      qc.invalidateQueries({ queryKey: ["registry"] });
      qc.invalidateQueries({ queryKey: ["pre-list"] });
      qc.invalidateQueries({ queryKey: ["intake"] });
      qc.invalidateQueries({ queryKey: ["pre-reg-admin"] });
      notifyDataChanged();
      onClose();
    },
    onError: (e: any) => toast.error(e.message ?? "삭제 실패"),
  });

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {church.name}
            <span className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${church.source === "onsite" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
              {church.source === "onsite" ? "현장" : "사전"}
            </span>
            <span className="ml-auto text-sm font-normal text-muted-foreground tabular-nums">총 {num(total)}명</span>
          </DialogTitle>
        </DialogHeader>

        {!editing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            <div><div className="text-xs text-muted-foreground">교회명</div><div className="break-words">{church.name || "-"}</div></div>
            <div><div className="text-xs text-muted-foreground">{isSegero(church.name ?? "") ? "교육부서" : "교단"}</div><div className="break-words">{church.denomination || "-"}</div></div>
            <div>
              <div className="text-xs text-muted-foreground">담당자{primaryManager ? " (대표)" : ""}</div>
              <div className="break-words">{(primaryManager ? primaryManager.name : church.contact_name) || "-"}</div>
              {primaryManager && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  대표 담당자로 통일 표시 중입니다. 원본 담당자 정보는 그대로 보존됩니다.
                </p>
              )}
            </div>
            <div><div className="text-xs text-muted-foreground">전화번호{primaryManager ? " (대표)" : ""}</div><div className="tabular-nums">{(primaryManager ? primaryManager.phone : church.phone) || "-"}</div></div>
            <div className="md:col-span-2">
              <div className="text-xs text-muted-foreground">비고</div>
              {canEdit && batchIds.length > 0 ? (
                <div className="space-y-1">
                  <Textarea value={memo} onChange={(e) => setMemo(e.target.value)} className="min-h-[60px]" />
                  {memo !== (church.memo ?? "") && (
                    <Button size="sm" variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>비고 저장</Button>
                  )}
                </div>
              ) : <div className="whitespace-pre-wrap break-words">{church.memo || "-"}</div>}
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">교회명</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
          </div>
          <div>
            {departmentField ? (
              <>
                <Label className="text-xs" htmlFor="registry-education-department">교육부서</Label>
                <Input
                  id="registry-education-department"
                  value={denom}
                  onChange={(event) => setDenom(event.target.value)}
                  placeholder="예: 중등부, 고등부, 1청년회"
                  disabled={!canEdit}
                />
                <p className="mt-1 text-xs text-muted-foreground">부서가 없으면 비워 두세요.</p>
              </>
            ) : (
              <>
                <Label className="text-xs">교단</Label>
                <DenominationSelect value={denom} onChange={setDenom} />
              </>
            )}
          </div>
          <div>
            <Label className="text-xs">담당자{primaryManager ? " (대표)" : ""}</Label>
            <Input
              value={primaryManager ? primaryManager.name : contact}
              onChange={(e) => setContact(e.target.value)}
              disabled={!canEdit || !!primaryManager}
              readOnly={!!primaryManager}
            />
            {primaryManager && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                대표 담당자로 통일 표시 중입니다. 원본 담당자 정보는 그대로 보존됩니다.
              </p>
            )}
          </div>
          <div>
            <Label className="text-xs">전화번호{primaryManager ? " (대표)" : ""}</Label>
            <Input
              value={primaryManager ? primaryManager.phone ?? "" : phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!canEdit || !!primaryManager}
              readOnly={!!primaryManager}
            />
          </div>
          <div className="md:col-span-2">
            <Label className="text-xs">비고</Label>
            <Textarea value={memo} onChange={(e) => setMemo(e.target.value)} disabled={!canEdit} className="min-h-[60px]" />
          </div>
        </div>
        )}
        {canEdit && !editing && batchIds.length > 0 && <ManagerChangeSection churchId={church.id} />}

        {merged && (
          <div className="mt-3 rounded border p-2">
            <div className="text-xs font-semibold mb-1.5">신청 건별 보기 <span className="font-normal text-muted-foreground">(같은 색 = 같은 사전접수 건)</span></div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setBatchFilter("all")}
                className={`rounded-full border px-2.5 py-1 text-xs ${batchFilter === "all" ? "border-foreground font-semibold" : "text-muted-foreground"}`}>
                전체 {num(total)}명
              </button>
              {batches.map((b, i) => {
                const n = (Object.values(cats) as Person[][]).flat().filter((p) => p.name.trim() && p.pre_registration_id === b.preRegistrationId).length;
                return (
                  <button key={b.preRegistrationId} type="button" onClick={() => setBatchFilter(b.preRegistrationId)}
                    className={`batch-tint-${i % 8} inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${batchFilter === b.preRegistrationId ? "ring-2 ring-foreground/60 font-semibold" : ""}`}>
                    #{i + 1} {b.name} · {formatKst(b.createdAt)} · {n}명
                  </button>
                );
              })}
              {hasUnassigned && (
                <button type="button" onClick={() => setBatchFilter("none")}
                  className={`rounded-full border border-dashed px-2.5 py-1 text-xs ${batchFilter === "none" ? "border-foreground font-semibold" : "text-muted-foreground"}`}>
                  건 미지정(수기 추가)
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border bg-muted/30 p-2 text-xs">
          <span className="text-muted-foreground">참석자 명단은 여기서 조회만 됩니다. 이름·분류·숙박 수정과 추가는 "명단 수정"에서 해 주세요.</span>
          <Link to="/rosters" search={{ church: church.id }} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 font-semibold text-primary hover:bg-muted">
            <Pencil className="h-3 w-3" />명단 수정으로 이동
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          {CATS.map((c) => {
            const oppositeKey = CATS.find((x) => x.gender === c.gender && x.age === c.age && x.lodging !== c.lodging)!.key;
            const count = cats[c.key].filter((p) => p.name.trim() && matchesFilter(p)).length;
            const canMove = canEdit && count > 0;
            const moveLabel = c.lodging ? "→ 비숙박" : "→ 숙박";
            return (
              <div key={c.key} className="rounded border p-2">
                <div className="flex items-center justify-between mb-2 gap-2">
                  <div className="font-semibold text-sm">{c.label}</div>
                  <div className="flex items-center gap-2">
                    {ROSTER_INLINE_EDIT && (
                      <button
                        type="button"
                        disabled={!canMove}
                        onClick={() => {
                          const moving = cats[c.key].filter((p) => p.name.trim() && matchesFilter(p));
                          if (moving.length === 0) return;
                          setCats({
                            ...cats,
                            [c.key]: cats[c.key].filter((p) => !moving.includes(p)),
                            [oppositeKey]: [...cats[oppositeKey], ...moving],
                          });
                        }}
                        className="rounded border px-2 py-0.5 text-[11px] font-medium hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                        title={`${c.label} 전체를 ${moveLabel.replace("→ ", "")}으로 이동`}
                      >
                        {moveLabel}
                      </button>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums">{count}명</span>
                  </div>
                </div>
                <NameEditor
                  names={cats[c.key]}
                  canEdit={ROSTER_INLINE_EDIT && canEdit}
                  visible={matchesFilter}
                  colorOf={colorOf}
                  newBatch={newPersonBatch}
                  onChange={(ns) => setCats({ ...cats, [c.key]: ns })}
                />
              </div>
            );
          })}
        </div>

        <HandoverNotePanel seasonId={church.season_id} showCurrent
          regs={(managerInfo?.managers ?? []).map((m) => ({ id: m.preRegistrationId, managerName: m.name }))} />

        <DialogFooter className="gap-2 mt-3">
          {canEdit && (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive mr-auto"
              onClick={() => {
                if (confirm(`'${church.name}' 교회와 연결된 명단을 모두 삭제할까요?`)) remove.mutate();
              }}
              disabled={remove.isPending}
            >
              <Trash2 className="h-4 w-4 mr-1" /> 교회 삭제
            </Button>
          )}
          {!editing && <Button variant="outline" onClick={onClose}><X className="h-4 w-4 mr-1" />닫기</Button>}
          {canEdit && !editing && batchIds.length === 0 && (
            <Button onClick={() => setEditing(true)}><Pencil className="h-4 w-4 mr-1" />수정</Button>
          )}
          {canEdit && editing && (
            <>
              <Button variant="outline" onClick={cancelEdit} disabled={save.isPending}>취소</Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                <Save className="h-4 w-4 mr-1" />저장
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type AdminReg = Awaited<ReturnType<typeof listPreRegistrations>>["rows"][number];
const maskPhone = (p: string | null) => {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 8 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : d || "-";
};

/** 참석자 중 담당자 변경 — 사전접수 관리와 같은 저장 경로(updatePreRegistrationBasicInfo)만 사용. */
function ManagerChangeSection({ churchId }: { churchId: string }) {
  const password = getSessionPassword() ?? "";
  const list = useServerFn(listPreRegistrations);
  const saveFn = useServerFn(updatePreRegistrationBasicInfo);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pre-reg-admin"], queryFn: () => list({ data: { password } }), enabled: !!password, retry: false });
  const regs = useMemo(
    () => (q.data?.rows ?? [])
      .filter((r: AdminReg) => r.church_id === churchId && (r.status === "applied" || r.status === "needs_review"))
      .sort((a: AdminReg, b: AdminReg) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)),
    [q.data, churchId],
  );
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"one" | "all">("one");
  const [pick, setPick] = useState<{ name: string; phone: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!password || q.isError) return null;
  if (q.isLoading) return <div className="mt-2 text-xs text-muted-foreground">담당자 정보를 불러오는 중…</div>;
  if (regs.length === 0) return null;
  if (regs.length === 1) {
    return <div className="mt-2"><BasicInfoEditButton password={password} reg={regs[0]!} label="수정" /></div>;
  }

  const toInput = (r: AdminReg, managerName: string, managerPhone: string) => ({
    password, id: r.id, churchName: r.church_name, denomination: r.denomination ?? "", managerName, managerPhone,
  });
  const unify = async () => {
    if (!pick) return;
    setSaving(true); setError(null);
    const done: AdminReg[] = [];
    try {
      for (const r of regs) {
        if (r.manager_name.trim() === pick.name.trim() && r.manager_phone.replace(/\D/g, "") === pick.phone) continue;
        await saveFn({ data: toInput(r, pick.name, pick.phone) });
        done.push(r);
      }
      toast.success(`접수 ${regs.length}건의 담당자를 통일했습니다.`);
      setOpen(false); setConfirming(false); setPick(null);
    } catch (e) {
      const failed: string[] = [];
      for (const r of done.reverse()) {
        try { await saveFn({ data: toInput(r, r.manager_name, r.manager_phone) }); }
        catch { failed.push(r.church_name); }
      }
      const msg = e instanceof Error ? e.message : "저장에 실패했습니다.";
      setError(failed.length
        ? `${msg} 되돌리기에 실패한 접수가 ${failed.length}건 있습니다. 사전접수 관리에서 확인해 주세요.`
        : `${msg} 이미 바꾼 접수는 원래대로 되돌렸습니다.`);
      setConfirming(false);
    } finally {
      setSaving(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["pre-reg-admin"] }),
        qc.invalidateQueries({ queryKey: ["handover-notes"] }),
        qc.invalidateQueries({ queryKey: ["registry"] }),
        qc.invalidateQueries({ queryKey: ["church-managers"] }),
      ]);
    }
  };

  return (
    <div className="mt-2">
      <Button size="sm" variant="outline" onClick={() => { setMode("one"); setPick(null); setConfirming(false); setError(null); setOpen(true); }}>수정</Button>
      <Dialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>담당자 변경</DialogTitle></DialogHeader>
          {!confirming ? (
            <div className="space-y-3 text-sm">
              <div className="space-y-1">
                <label className="flex items-start gap-2"><input type="radio" checked={mode === "one"} onChange={() => setMode("one")} className="mt-1" />(가) 이 접수만 변경</label>
                <label className="flex items-start gap-2"><input type="radio" checked={mode === "all"} onChange={() => setMode("all")} className="mt-1" />(나) 교회 전체를 한 명으로 통일</label>
              </div>
              {mode === "one" ? (
                <ul className="space-y-2">
                  {regs.map((r: AdminReg, i: number) => (
                    <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded border p-2">
                      <div className="min-w-0 break-words">#{i + 1} {r.manager_name} · {maskPhone(r.manager_phone)} · {r.members.length}명</div>
                      <BasicInfoEditButton password={password} reg={r} label="이 접수 변경" />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="space-y-1">
                  {regs.flatMap((r: AdminReg, i: number) => r.members.filter((m) => m.name.trim()).map((m) => {
                    const ph = (m.phone ?? "").replace(/\D/g, "");
                    const ok = /^010\d{8}$/.test(ph);
                    const selected = pick?.name === m.name && pick?.phone === ph;
                    return (
                      <li key={`${r.id}-${m.id}`}>
                        <label className={`flex items-center gap-2 rounded border p-2 ${ok ? "" : "opacity-50"}`}>
                          <input type="radio" disabled={!ok} checked={selected} onChange={() => setPick({ name: m.name, phone: ph })} />
                          <span className="min-w-0 break-words">{m.name} · {ok ? maskPhone(ph) : "연락처 없음 (선택 불가)"}</span>
                          <span className="ml-auto shrink-0 text-xs text-muted-foreground">#{i + 1} 접수</span>
                        </label>
                      </li>
                    );
                  }))}
                </ul>
              )}
              {error && <p className="text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setOpen(false)}>닫기</Button>
                {mode === "all" && <Button disabled={!pick} onClick={() => { setError(null); setConfirming(true); }}>다음</Button>}
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p className="break-words">접수 {regs.length}건의 담당자가 모두 {pick?.name}({maskPhone(pick?.phone ?? "")})로 바뀝니다. 이후 알림톡은 이 번호로 1건만 발송됩니다. 기존 담당자 정보는 보관됩니다.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setConfirming(false)} disabled={saving}>뒤로</Button>
                <Button onClick={unify} disabled={saving}>{saving ? "저장 중…" : "저장"}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NameEditor({ names, onChange, canEdit, visible, colorOf, newBatch }: {
  names: Person[]; onChange: (ns: Person[]) => void; canEdit: boolean;
  visible: (p: Person) => boolean; colorOf: (id: string | null | undefined) => number | null; newBatch: string | null;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {names.map((p, i) => {
        if (!visible(p) && p.name.trim()) return null;
        const ci = colorOf(p.pre_registration_id);
        return (
        <div key={i} className={`flex flex-col gap-0.5 rounded px-1.5 py-1 text-xs ${ci == null ? "bg-muted" : `batch-tint-${ci} batch-stripe`}`}>
          <div className="flex items-center gap-1">
            <Input
              value={p.name}
              onChange={(e) => {
                const copy = [...names];
                copy[i] = { ...p, name: e.target.value };
                onChange(copy);
              }}
              disabled={!canEdit}
              className="h-7 w-24 px-1.5 text-xs"
              placeholder="이름"
            />
            <Input
              value={p.note ?? ""}
              onChange={(e) => {
                const copy = [...names];
                copy[i] = { ...p, note: e.target.value };
                onChange(copy);
              }}
              disabled={!canEdit}
              className="h-7 w-20 px-1.5 text-xs"
              placeholder="학년/비고"
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => onChange(names.filter((_, j) => j !== i))}
                className="text-muted-foreground hover:text-destructive"
                title="삭제"
              >
                ×
              </button>
            )}
          </div>
          <div className="text-[10px] text-muted-foreground tabular-nums pl-0.5" title="등록 시각 (KST)">
            {formatKst(p.created_at)}
          </div>
        </div>
        );
      })}
      {canEdit && (
        <button
          type="button"
          onClick={() => onChange([...names, { name: "", note: "", pre_registration_id: newBatch }])}
          className="inline-flex items-center gap-1 rounded border border-dashed px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <Plus className="h-3 w-3" /> 추가
        </button>
      )}
    </div>
  );
}
