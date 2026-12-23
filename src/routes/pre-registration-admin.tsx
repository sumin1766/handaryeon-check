// 사전접수 관리 — 조회 전용 (3단계).
// 교회가 /apply 로 직접 제출한 활성 시즌 사전접수 건을 목록/상세로 확인한다.
// 상태 변경·확정·이관·삭제 기능은 이 화면에 없다(4단계).
import {
  CATEGORY_LABELS,
  MEMBER_CATEGORIES,
  LEGACY_MEMBER_CATEGORIES,
} from "@/lib/member-categories";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Copy, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { krw, formatKst } from "@/lib/format";
import { feeBreakdown, type CategoryFeeMap } from "@/lib/member-categories";
import { FeeBreakdown } from "@/components/fee-breakdown";
import { BasicInfoEditButton } from "@/components/pre-registration-basic-info-dialog";
import { HandoverNotePanel, useHandoverNotes } from "@/components/handover-note-panel";
import { useAuthRole } from "@/lib/use-auth-role";
import { getSessionPassword, setSessionPassword } from "@/lib/session-password";
import { verifyPassword } from "@/lib/auth-config";
import {
  listPreRegistrations,
  getPreRegistrationChanges,
  restoreHomepageCancelledRegistration,
  type AdminPreRegistration,
} from "@/lib/pre-registration-admin.functions";
import {
  previewReconfirmation,
  findChurchCandidates,
  confirmPreRegistration,
  setPreRegistrationPaid,
  listStaleOperationLocks,
  forceReleaseOperationLock,
  type ChurchCandidate,
} from "@/lib/pre-registration-confirm.functions";
import { previewPreRegistrationDelete, trashPreRegistration } from "@/lib/registration-trash.functions";
import { notifyDataChanged, useRealtimeInvalidate } from "@/lib/use-realtime";
import { actorLabel } from "@/lib/change-diff";

const CHANGE_TYPE_LABEL: Record<string, string> = { increase: "인원 증가", decrease: "인원 감소", edit: "내용 변경" };
import { useRegionStats } from "@/lib/use-region-stats";
import { DuplicateChurchStat } from "@/components/duplicate-church-stat";
import { resendPreRegistrationAlimtalk } from "@/lib/solapi-notification.functions";
import { notificationLabel, resendWithConfirmation, type NotificationResult } from "@/lib/solapi-notification";
import { useImwebOrders } from "@/lib/use-imweb-orders";
import { ImwebPaymentDisplay } from "@/components/imweb-payment-display";

export const Route = createFileRoute("/pre-registration-admin")({
  head: () => ({
    meta: [
      { title: "사전접수 관리 — 한다련 캠프" },
      { name: "description", content: "교회가 직접 제출한 사전접수 건을 목록과 상세로 검토합니다." },
      { property: "og:title", content: "사전접수 관리 — 한다련 캠프" },
      { property: "og:description", content: "활성 시즌 사전접수 목록·명단·회비·변경 이력 조회." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PreRegAdminPage,
});

const CATEGORY_LABEL = CATEGORY_LABELS as Record<string, string>;
const CATEGORY_ORDER: string[] = [...MEMBER_CATEGORIES, ...LEGACY_MEMBER_CATEGORIES];

const LODGING_LABEL: Record<string, string> = {
  church: "교회 숙박",
  external: "외부 숙박",
  none: "비숙박",
};

const STATUS_META: Record<string, { label: string; className: string }> = {
  submitted: { label: "검토대기", className: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200" },
  applied: { label: "확정완료", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200" },
  needs_review: { label: "수정됨·재검토필요", className: "bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200" },
  homepage_cancelled: { label: "취소 보관", className: "bg-muted text-muted-foreground" },
};

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, className: "" };
  return <Badge variant="secondary" className={`h-8 shrink-0 whitespace-nowrap text-xs ${meta.className}`}>{meta.label}</Badge>;
}

function NotificationDisplay({ notification, sending = false, onFailure, expanded = false, represented = false }: {
  notification: NotificationResult | null | undefined;
  represented?: boolean;
  sending?: boolean;
  onFailure: () => void;
  expanded?: boolean;
}) {
  const status = sending ? "sending" : notification?.status ?? "unsent";
  const meta = {
    sent: { label: "발송됨", className: STATUS_META["applied"]?.className ?? "" },
    unsent: { label: "미발송", className: "bg-muted text-muted-foreground" },
    sending: { label: "발송 중", className: "bg-chart-1/15 text-chart-1" },
    failed: { label: "발송 실패", className: "bg-destructive/10 text-destructive" },
  }[status];
  const className = `h-8 shrink-0 whitespace-nowrap text-xs ${meta.className}`;
  const sentTime = notification?.sent_at ? formatKst(notification.sent_at) : "-";
  if (represented && !sending) {
    return <Badge variant="secondary" className={`h-8 shrink-0 whitespace-nowrap text-xs ${STATUS_META["applied"]?.className ?? ""}`}>대표 접수로 발송됨</Badge>;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {status === "failed" ? (
        <Button variant="secondary" size="sm"
          className={`${badgeVariants({ variant: "secondary" })} ${className} hover:bg-destructive/20`}
          aria-expanded={expanded}
          onClick={(event) => { event.stopPropagation(); onFailure(); }}>
          {meta.label}
        </Button>
      ) : <Badge variant="secondary" className={className}>{meta.label}</Badge>}
      {sentTime !== "-" && <div className="whitespace-nowrap text-xs text-muted-foreground">{sentTime.slice(5, 16)}</div>}
    </div>
  );
}

function lodgingCounts(r: AdminPreRegistration) {
  let church = 0, external = 0, none = 0;
  for (const m of r.members) {
    if (m.lodging_type === "church") church++;
    else if (m.lodging_type === "external") external++;
    else none++;
  }
  return { church, external, none };
}

function lodgingCellText({ church, external, none }: { church: number; external: number; none: number }) {
  const parts: string[] = [];
  if (church > 0) parts.push(`교회 ${church}`);
  if (external > 0) parts.push(`외부 ${external}`);
  if (none > 0) parts.push(`비숙박 ${none}`);
  return parts.length ? parts.join(" · ") : "-";
}

function PreRegAdminPage() {
  const role = useAuthRole();
  const [pw, setPw] = useState<string | null>(null);
  useEffect(() => setPw(getSessionPassword()), []);

  if (role !== "admin" && role !== "staff") {
    return (
      <AppShell>
        <div className="text-sm text-muted-foreground">접근 권한이 없습니다.</div>
      </AppShell>
    );
  }
  if (!pw) return <AppShell><ReAuth onDone={setPw} /></AppShell>;
  return <AppShell><PreRegAdminContent password={pw} onAuthLost={() => setPw(null)} /></AppShell>;
}

function ReAuth({ onDone }: { onDone: (pw: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  return (
    <Card className="max-w-md p-6 space-y-4">
      <div>
        <h1 className="text-lg font-semibold">비밀번호 확인</h1>
        <p className="text-sm text-muted-foreground mt-1">
          사전접수 데이터는 보호되어 있습니다. 비밀번호를 한 번만 다시 입력해 주세요.
        </p>
      </div>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setLoading(true);
          setError(null);
          try {
            const r = await verifyPassword(value);
            if (r !== "admin" && r !== "staff") {
              setError("권한이 없거나 비밀번호가 올바르지 않습니다.");
              return;
            }
            setSessionPassword(value);
            onDone(value);
          } catch {
            setError("확인 중 오류가 발생했습니다.");
          } finally {
            setLoading(false);
          }
        }}
      >
        <Label htmlFor="pw2">비밀번호</Label>
        <Input id="pw2" type="password" value={value} onChange={(e) => setValue(e.target.value)} />
        {error && <div className="text-sm text-destructive">{error}</div>}
        <Button type="submit" disabled={loading || !value.trim()}>확인</Button>
      </form>
    </Card>
  );
}

function PreRegAdminContent({ password, onAuthLost }: { password: string; onAuthLost: () => void }) {
  const role = useAuthRole();
  const imweb = useImwebOrders(password);
  const regionStats = useRegionStats();
  const list = useServerFn(listPreRegistrations);
  const setPaid = useServerFn(setPreRegistrationPaid);
  const delReg = useServerFn(trashPreRegistration);
  const previewDel = useServerFn(previewPreRegistrationDelete);
  const restoreCancellation = useServerFn(restoreHomepageCancelledRegistration);
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [cancelOnly, setCancelOnly] = useState(false);
  const [hideCancelled, setHideCancelled] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "status" | "name">("recent");
  const [openId, setOpenId] = useState<string | null>(null);
  const [failureId, setFailureId] = useState<string | null>(null);


  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["pre-reg-admin"],
    queryFn: () => list({ data: { password } }),
    refetchInterval: 15_000,
    retry: false,
  });

  // 다른 탭/다른 화면의 변경(확정·삭제·인원 수정)을 이 화면에도 즉시 반영한다.
  useRealtimeInvalidate(["churches", "people", "pre_registrations", "pre_registration_members"], [["pre-reg-admin"]]);
  useRealtimeInvalidate(["pre_registration_changes", "people", "pre_registrations"], [["pre-reg-admin-changes"]]);

  useEffect(() => {
    if (isError && String((error as any)?.message ?? "").includes("권한")) onAuthLost();
  }, [isError, error, onAuthLost]);

  const rows = data?.rows ?? [];

  const togglePaid = async (id: string, paid: boolean) => {
    setPaying(true);
    try {
      await setPaid({ data: { password, id, paid } });
      await refetch();
      notifyDataChanged();
      toast.success(paid ? "납부 완료로 표시했습니다" : "미납으로 되돌렸습니다");
    } catch (e: any) {
      toast.error(e?.message ?? "저장 실패");
    } finally {
      setPaying(false);
    }
  };

  const removeReg = async (r: AdminPreRegistration) => {
    let preview = { single: false, people: 0 };
    if (r.church_id) {
      try { preview = await previewDel({ data: { password, id: r.id } }); }
      catch (e: any) { toast.error(e?.message ?? "삭제 정보를 확인하지 못했습니다."); return; }
    }
    const warn = preview.single
      ? `'${r.church_name}' 접수를 삭제할까요?\n이 접수의 ${preview.people}명만 명단에서 제외됩니다.\n교회·다른 접수·직접 추가 인원·납부·체크인은 그대로 남고 회비는 다시 합산됩니다.\n설정 → 삭제 명단 복구에서 같은 교회로 되돌릴 수 있습니다.`
      : r.church_id
        ? `'${r.church_name}' 사전접수 건은 확정되어 운영 명단(접수 명단)과 연결되어 있습니다.\n삭제하면 연결된 교회의 접수 명단(참석자·체크인 포함)이 함께 휴지통으로 이동합니다.\n설정 → 삭제 명단 복구에서 되살릴 수 있습니다.\n\n삭제할까요?`
        : `'${r.church_name}' 사전접수 건과 참석자 명단을 삭제할까요?\n(휴지통으로 이동하며, 설정 → 삭제 명단 복구에서 되살릴 수 있습니다)`;
    if (!window.confirm(warn)) return;
    setDeleting(true);
    try {
      const res = await delReg({ data: { password, id: r.id } });
      setOpenId(null);
      await refetch();
      notifyDataChanged();
      toast.success(res.single ? `이 접수의 ${res.people ?? 0}명만 휴지통으로 이동했습니다` : res.kind === "confirmed" ? "휴지통으로 이동 — 연결된 접수 명단 포함" : "휴지통으로 이동했습니다");
    } catch (e: any) {
      toast.error(e?.message ?? "삭제 실패");
    } finally {
      setDeleting(false);
    }
  };

  const restoreReg = async (r: AdminPreRegistration) => {
    if (!window.confirm(`'${r.church_name}' 취소 보관을 복원할까요?\n운영 명단·교회·납부 정보를 보관 시점 그대로 되돌리고 회비를 다시 합산합니다.\n알림톡은 다시 보내지 않습니다.`)) return;
    setRestoring(true);
    try {
      const result = await restoreCancellation({ data: { password, id: r.id } });
      await refetch();
      notifyDataChanged();
      toast.success(`취소 보관 복원 완료 · ${result.people}명`);
    } catch (e: any) {
      toast.error(e?.message ?? "취소 보관 복원 실패");
    } finally {
      setRestoring(false);
    }
  };

  const handover = useHandoverNotes(data?.seasonId ?? undefined);
  const cancelledCount = rows.filter((r) => !!r.cancelled_at).length;
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter(
      (r) =>
        (!needle || r.church_name.toLowerCase().includes(needle) || r.manager_name.toLowerCase().includes(needle)) &&
        (cancelOnly ? !!r.cancelled_at : !hideCancelled || !r.cancelled_at),
    );
    out = [...out].sort((a, b) => {
      if (sort === "name") return a.church_name.localeCompare(b.church_name, "ko");
      if (sort === "status") return a.status.localeCompare(b.status);
      return b.created_at.localeCompare(a.created_at);
    });
    return out;
  }, [rows, q, sort, cancelOnly, hideCancelled]);

  const summary = useMemo(() => {
    const cat: Record<string, number> = {};
    const lodging = { church: 0, external: 0, none: 0 };
    const group = {
      all: { count: 0, people: 0, fee: 0 },
      confirmed: { count: 0, people: 0, fee: 0 },
      pending: { count: 0, people: 0, fee: 0 },
    };
    for (const r of rows) {
      if (r.cancelled_at) continue;
      const people = r.members.length;
      const fee = r.expected_fee ?? 0;
      const bucket = r.status === "applied" ? group.confirmed : group.pending;
      group.all.count++; group.all.people += people; group.all.fee += fee;
      bucket.count++; bucket.people += people; bucket.fee += fee;
      for (const m of r.members) {
        cat[m.category] = (cat[m.category] ?? 0) + 1;
        if (m.lodging_type === "church") lodging.church++;
        else if (m.lodging_type === "external") lodging.external++;
        else lodging.none++;
      }
    }
    return { cat, lodging, ...group };
  }, [rows]);

  const selected = rows.find((r) => r.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">사전접수 관리</h1>
          <p className="text-sm text-muted-foreground">
            교회가 직접 제출한 활성 시즌 사전접수 건
          </p>
        </div>
        <Button variant="outline" onClick={async () => {
          if (imweb.enabled) {
            try { await imweb.sync.mutateAsync(false); } catch { /* useImwebOrders reports the failure */ }
            await imweb.query.refetch();
          }
          void refetch();
          if (!regionStats.isViewingPast) void regionStats.refetch();
        }} disabled={isFetching || regionStats.isFetching || imweb.sync.isPending}>
          <RefreshCw className={`h-4 w-4 mr-1 ${isFetching || imweb.sync.isPending ? "animate-spin" : ""}`} />
          새로고침
        </Button>
      </header>

      <StaleLocksPanel password={password} />

      {isError && (
        <Card className="p-4 text-sm text-destructive">
          {(error as any)?.message ?? "불러오지 못했습니다."}
        </Card>
      )}

      <Card className="p-4">
        <div className={`grid gap-3 ${regionStats.isViewingPast ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
          <GroupStat title="전체" g={summary.all} feeLabel="회비 합계" />
          <GroupStat title="확정" g={summary.confirmed} feeLabel="확정 회비 합계" />
          <GroupStat title="미확정 (검토대기+재검토)" g={summary.pending} feeLabel="미확정 회비 합계" />
          {!regionStats.isViewingPast && (
            <DuplicateChurchStat
              confirmedCount={summary.confirmed.count}
              churchCount={!isLoading && !isError && !regionStats.isError && data?.seasonId === regionStats.data?.seasonId ? regionStats.data?.total ?? null : null}
              failed={regionStats.isError || isError}
            />
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
          <span>숙박 유형(전체): 교회 {summary.lodging.church} · 외부 {summary.lodging.external} · 비숙박 {summary.lodging.none}</span>
          <span className="font-medium text-destructive">취소 {cancelledCount}건</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {CATEGORY_ORDER.filter(
            (c) => !(LEGACY_MEMBER_CATEGORIES as readonly string[]).includes(c) || (summary.cat[c] ?? 0) > 0,
          ).map((c) => (
            <span key={c} className="rounded-full bg-muted px-3 py-1">
              {CATEGORY_LABEL[c]} {summary.cat[c] ?? 0}
            </span>
          ))}
        </div>
      </Card>


      <Card className="p-3 flex flex-wrap items-center gap-2">
        <span className="w-full text-xs text-muted-foreground">홈페이지 주문 마지막 동기화 {imweb.query.data?.syncedAt ? formatKst(imweb.query.data.syncedAt) : "-"}{imweb.sync.isPending ? " · 동기화 중…" : ""}</span>
        {(imweb.query.error || imweb.sync.error) && <span role="alert" className="w-full text-xs text-destructive">{imweb.query.error?.message ?? imweb.sync.error?.message}</span>}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="교회명 · 담당자 검색"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex gap-1">
          {([["recent", "제출 최신순"], ["status", "상태순"], ["name", "교회명순"]] as const).map(
            ([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={sort === key ? "default" : "outline"}
                onClick={() => setSort(key)}
              >
                {label}
              </Button>
            ),
          )}
        </div>
        <Button size="sm" variant={cancelOnly ? "default" : "outline"} onClick={() => setCancelOnly((value) => !value)}>
          취소 {cancelledCount}
        </Button>
        <label className="flex items-center gap-1.5 whitespace-nowrap text-xs">
          <input type="checkbox" checked={hideCancelled} disabled={cancelOnly}
            onChange={(event) => setHideCancelled(event.target.checked)} />
          취소 건 숨기기
        </label>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm [&_td]:align-top">
          <thead className="bg-muted/50 text-left">
            <tr>
              {["교회명", "교단명", "담당자", "연락처", "인원", "확정 회비", "숙박(교회/외부/비숙박)", "상태", "납부", "제출", "수정", "삭제"].map(
                (h) => (
                  <th key={h} className={`px-3 py-2 whitespace-nowrap font-medium ${h === "상태" ? "min-w-40" : ""}`}>{h}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr><td colSpan={12} className="px-3 py-6 text-muted-foreground">불러오는 중…</td></tr>
            )}
            {!isLoading && filtered.length === 0 && (
              <tr><td colSpan={12} className="px-3 py-6 text-muted-foreground">사전접수 건이 없습니다.</td></tr>
            )}
            {filtered.map((r) => {
              const l = lodgingCounts(r);
              return (
                <tr
                  key={r.id}
                  className={`border-t cursor-pointer ${r.cancelled_at ? "bg-destructive/5 text-muted-foreground hover:bg-destructive/10" : "hover:bg-muted/40"}`}
                  onClick={() => setOpenId(r.id)}
                >
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{r.church_name}{handover.map.get(r.id)?.memo && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-normal text-amber-800" title="메모 있음">메모</span>}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.denomination ?? "-"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.manager_name}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.manager_phone}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{r.head_count}명</td>
                  <td className="px-3 py-2 whitespace-nowrap">{krw(r.expected_fee)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{lodgingCellText(l)}</td>
                  <td className="min-w-40 px-3 py-2 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={r.status} />
                      {r.cancelled_at && (
                        <div className="flex flex-col items-start gap-0.5 whitespace-nowrap">
                          <Badge variant="secondary" className="bg-destructive/10 text-destructive">홈페이지 취소</Badge>
                          <span className="text-xs text-muted-foreground">{formatKst(r.cancelled_at).slice(5, 16)}</span>
                        </div>
                      )}
                      {r.homepage_cancellation === "partial" && (
                        <Badge variant="secondary" className="whitespace-nowrap bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">일부 취소</Badge>
                      )}
                      {r.cancel_checked_in && (
                        <Badge variant="secondary" className="whitespace-nowrap bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">취소됨 · 체크인됨 확인 필요</Badge>
                      )}
                      {r.cancel_restore_needed && (
                        <Badge variant="secondary" className="whitespace-nowrap bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">복원 필요</Badge>
                      )}
                      {r.cancelled_at && role === "admin" && (
                        <Button size="sm" variant="outline" className="h-7" disabled={restoring}
                          onClick={(event) => { event.stopPropagation(); void restoreReg(r); }}>복원</Button>
                      )}
                      <NotificationDisplay notification={r.notification} represented={r.notification_represented}
                        onFailure={() => { setOpenId(r.id); setFailureId(r.id); }} />
                      {r.needs_additional_payment && (
                        <span className="inline-flex whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                          추가 납부 필요
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant={r.paid ? "default" : "outline"}
                      disabled={paying}
                      onClick={() => togglePaid(r.id, !r.paid)}
                    >
                      {r.paid ? "납부 완료" : "미납"}
                    </Button>
                    <ImwebPaymentDisplay orders={(imweb.query.data?.rows ?? []).filter(o => o.registration_id === r.id)} fee={r.expected_fee}
                      autoPaid={imweb.query.data?.autoPaymentRegistrationIds.includes(r.id) ?? false} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatKst(r.created_at)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatKst(r.updated_at)}</td>
                  <td className="px-3 py-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      disabled={deleting}
                      onClick={() => removeReg(r)}
                      aria-label={`${r.church_name} 사전접수 삭제`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <DetailDialog
        password={password}
        seasonId={data?.seasonId ?? undefined}
        reg={selected}
        preRegFee={data?.preRegFee ?? 0}
        categoryFees={data?.categoryFees ?? {}}
        onClose={() => { setOpenId(null); setFailureId(null); }}
        showFailure={failureId === selected?.id}
        onFailureToggle={() => setFailureId(failureId === selected?.id ? null : selected?.id ?? null)}
        onRefresh={() => refetch()}
        onTogglePaid={togglePaid}
        paying={paying}
        onDelete={removeReg}
        deleting={deleting}
      />

    </div>
  );
}

function GroupStat({
  title,
  g,
  feeLabel,
}: {
  title: string;
  g: { count: number; people: number; fee: number };
  feeLabel: string;
}) {
  return (
    <div className="rounded-xl border p-3">
      <div className="text-xs text-muted-foreground">{title}</div>
      <div className="text-lg font-semibold mt-0.5">{g.count}건 · {g.people}명</div>
      <div className="text-sm text-muted-foreground mt-0.5">{feeLabel} {krw(g.fee)}</div>
    </div>
  );
}


function DetailDialog({
  password,
  reg,
  preRegFee,
  categoryFees,
  onClose,
  onRefresh,
  onTogglePaid,
  paying,
  onDelete,
  deleting,
  showFailure,
  onFailureToggle,
  seasonId,
}: {
  seasonId?: string;
  password: string;
  reg: AdminPreRegistration | null;
  preRegFee: number;
  categoryFees: CategoryFeeMap;
  onClose: () => void;
  onRefresh: () => void;
  onTogglePaid: (id: string, paid: boolean) => void;
  paying: boolean;
  onDelete: (r: AdminPreRegistration) => void;
  deleting: boolean;
  showFailure: boolean;
  onFailureToggle: () => void;
}) {

  const changesFn = useServerFn(getPreRegistrationChanges);
  const candidatesFn = useServerFn(findChurchCandidates);
  const confirmFn = useServerFn(confirmPreRegistration);
  const resendFn = useServerFn(resendPreRegistrationAlimtalk);
  const [sending, setSending] = useState(false);
  const sendBusy = useRef(false);
  const confirmBusy = useRef(false);
  const [candidates, setCandidates] = useState<ChurchCandidate[] | null>(null);
  const [mode, setMode] = useState<"link" | "new">("new");
  const [pickedChurch, setPickedChurch] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [qr, setQr] = useState("");
  const accessUrl =
    reg && typeof window !== "undefined" ? `${window.location.origin}/apply/${reg.access_token}` : "";

  useEffect(() => {
    if (!accessUrl) return setQr("");
    QRCode.toDataURL(accessUrl, { width: 240, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [accessUrl]);

  const { data: changes } = useQuery({
    queryKey: ["pre-reg-admin-changes", reg?.id],
    enabled: !!reg?.id,
    retry: false,
    queryFn: () => changesFn({ data: { password, id: reg!.id } }),
    // 지연 없이 최신 이력 — 이전 건 데이터를 비춰 주지 않고, 열 때마다 새로 읽는다.
    staleTime: 0,
    refetchOnMount: "always",
    placeholderData: undefined,
    refetchInterval: 15_000,
  });
  const qc = useQueryClient();
  useEffect(() => {
    if (reg?.id) qc.invalidateQueries({ queryKey: ["pre-reg-admin-changes", reg.id] });
  }, [reg?.id, reg?.updated_at, reg?.head_count, qc]);

  const regId = reg?.id ?? null;
  const alreadyLinked = !!reg?.church_id;
  const previewFn=useServerFn(previewReconfirmation);
  const preview=useQuery({queryKey:["reconfirm",regId,reg?.updated_at],enabled:!!regId&&alreadyLinked,
    queryFn:()=>previewFn({data:{password,id:regId!}}),refetchInterval:15000,refetchOnMount:"always",retry:1});
  const review=alreadyLinked&&!preview.isError?preview.data:null;
  const comparison = candidates?.find(c => c.id === pickedChurch) ?? candidates?.[0];
  const [comparisonFailed,setComparisonFailed] = useState(false);
  useEffect(() => {
    setCandidates(null);
    setComparisonFailed(false);
    setPickedChurch(null);
    setMode("new");
    if (!regId) return;
    let alive = true;
    candidatesFn({ data: { password, id: regId } })
      .then((c) => {
        if (!alive) return;
        setCandidates(c);
        if (c.length) setMode("link");
      })
      .catch(() => alive && setComparisonFailed(true));
    return () => {
      alive = false;
    };
  }, [regId, reg?.updated_at, password, candidatesFn]);

  const runConfirm = async () => {
    if (!reg || confirmBusy.current || sendBusy.current) return;
    if (reg.cancelled_at) {
      toast.error("홈페이지에서 취소된 접수입니다. 복원 후 확정해 주세요.");
      return;
    }
    const suffix = reg.manager_phone.replace(/[^0-9]/g, "").slice(-4);
    const notice = reg.status !== "applied" && !reg.applied_at && !reg.church_id
      ? `확정하면 담당자(수신번호 뒤 4자리: ${suffix})에게 알림톡이 자동 발송됩니다.\n\n확정할까요?`
      : "재확정 시 알림톡은 자동 발송되지 않습니다. 재확정할까요?";
    if (!window.confirm(notice)) return;
    confirmBusy.current = true;
    setConfirming(true);
    try {
      const res = await confirmFn({
        data: {
          password,
          id: reg.id,
          revision:review?.revision,
          mode: alreadyLinked ? "new" : mode,
          ...(!alreadyLinked && mode === "link" && pickedChurch ? { churchId: pickedChurch } : {}),
        },
      });
      toast.success(`확정 완료 — ${res.peopleCount}명 등록 · 회비 ${krw(res.amount)}`);
      if (res.notification?.status === "failed") toast.error(`알림톡 발송 실패 · ${res.notification.failure_reason}`);
      if (res.notification?.status === "unsent") toast.warning(notificationLabel(res.notification));
      onRefresh();
      qc.invalidateQueries({ queryKey: ["pre-reg-admin-changes"], refetchType: "all" });
      notifyDataChanged();
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "확정 처리에 실패했습니다.");
    } finally {
      confirmBusy.current = false;
      setConfirming(false);
    }
  };

  const runResend = async () => {
    if (!reg || sendBusy.current || confirmBusy.current) return;
    sendBusy.current = true;
    try {
      await resendWithConfirmation(() => window.confirm("알림톡을 다시 보낼까요?"), async () => {
        setSending(true);
        const result = await resendFn({ data: { pre_registration_id: reg.id } });
        if (result.status === "failed") toast.error(`알림톡 발송 실패 · ${result.failure_reason}`);
        else if (result.status === "sent") toast.success("알림톡 발송됨 (솔라피 접수)");
        else toast.warning(notificationLabel(result));
        await onRefresh();
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "알림톡 재발송에 실패했습니다.");
    } finally {
      sendBusy.current = false;
      setSending(false);
    }
  };

  const breakdown = reg ? feeBreakdown(reg.members.map((m) => m.category), categoryFees, preRegFee) : null;

  return (
    <Dialog open={!!reg} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        {reg && (
          <>
            <DialogHeader>
              <DialogTitle className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 pr-6">
                <span className="min-w-0 break-words">{reg.church_name}</span>
                <StatusBadge status={reg.status} />
              </DialogTitle>
            </DialogHeader>

            <div className="flex flex-col items-start gap-2">
              <NotificationDisplay notification={reg.notification} represented={reg.notification_represented} sending={sending}
                onFailure={onFailureToggle} expanded={showFailure} />
              {showFailure && reg.notification?.status === "failed" && (
                <div className="max-w-full break-words text-sm text-destructive">
                  {reg.notification.failure_reason ?? "발송 오류"}
                </div>
              )}
              {reg.status === "applied" && (reg.notification?.status !== "failed" || showFailure) && (
                <Button size="sm" variant="outline" onClick={runResend}
                  disabled={sending || confirming || reg.notification?.status === "sending"}>
                  <RefreshCw className={`h-4 w-4 mr-1 ${sending ? "animate-spin" : ""}`} />
                  {sending ? "발송 중…" : "알림톡 재발송"}
                </Button>
              )}
            </div>

            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div>교단명: {reg.denomination ?? "-"}</div>
              <div>담당자: {reg.manager_name} ({reg.manager_phone})</div>
              <div className="sm:col-span-2">교회 주소: {reg.region || "-"}</div>
              <div>제출: {formatKst(reg.created_at)}</div>
              <div>수정: {formatKst(reg.updated_at)}</div>
            </div>
            <div><BasicInfoEditButton password={password} reg={reg} disabled={confirming || sending} enableSegeroDepartments /></div>
            <HandoverNotePanel seasonId={seasonId} regs={[{ id: reg.id, managerName: reg.manager_name }]} />

            <Card className="p-3 text-sm">
              <div className="font-medium mb-1">회비 내역</div>
              {breakdown && <FeeBreakdown lines={breakdown.lines} total={reg.expected_fee} />}
              <div className="text-muted-foreground text-xs mt-1">
                {reg.source === "operating"
                  ? "확정 건 — 접수 명단(운영 명단)의 현재 인원·분류 기준으로 계산합니다. 납부 표시는 직접 바꿀 때만 변경됩니다."
                  : `사전등록 확정은 전원 기본 단가(${krw(preRegFee)})로 등록됩니다.`}
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span className="text-muted-foreground text-xs">납부</span>
                <Button
                  size="sm"
                  variant={reg.paid ? "default" : "outline"}
                  disabled={paying}
                  onClick={() => onTogglePaid(reg.id, !reg.paid)}
                >
                  {reg.paid ? "납부 완료" : "미납"}
                </Button>
                {reg.paid && reg.paid_at && (
                  <span className="text-xs text-muted-foreground">{formatKst(reg.paid_at)}</span>
                )}
              </div>
            </Card>

            <Card className="p-3 space-y-3 text-sm">
              <div className="font-medium">
                {reg.status === "applied" ? "확정 완료" : reg.status === "needs_review" ? "재확정" : "확정"}
              </div>
              {reg.cancelled_at && (
                <div className="text-destructive">홈페이지에서 취소된 접수입니다. 복원 후 확정해 주세요.</div>
              )}
              {alreadyLinked ? (
                <div className="text-muted-foreground">
                  {review ? <div className="space-y-3 text-foreground">
                    <div className="font-bold">재확정 전 비교 · 이 접수 기준</div>
                    {review.fees.map((f,i)=><div key={f.title} className={i===4?"flex justify-between bg-primary/10 p-2 rounded-lg text-primary font-bold":"flex justify-between"}><span>{f.title}</span><span>{f.value}</span></div>)}
                    <p className="text-xs text-muted-foreground">직접 받은 회비는 따로 확인하세요. 자동 청구·환불되지 않습니다.</p>
                    <div className="grid grid-cols-2 font-bold"><span>기존 명단 {review.oldCount}명</span><span>최종 명단 {review.newCount}명</span></div>
                    {review.rows.map((row,i)=><div key={i} className="grid grid-cols-2 gap-2 border-t pt-2">
                      {[row.before,row.after].map((v,j)=><div key={j} className="break-words"><b>{v.split(" · ")[0]||"—"}</b>{row.tag&&j===(row.after?1:0)&&<strong className="ml-2 text-primary">{row.tag}</strong>}<div className="text-xs text-muted-foreground">{v.split(" · ").slice(1).join(" · ")}</div></div>)}
                    </div>)}
                  </div> : preview.isError?<button onClick={()=>void preview.refetch()}>비교 내역 다시 불러오기</button>:"명단과 회비 확인 중…"}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-1">
                    <Button size="sm" variant={mode === "new" ? "default" : "outline"} onClick={() => setMode("new")}>
                      신규 교회 생성
                    </Button>
                    <Button
                      size="sm"
                      variant={mode === "link" ? "default" : "outline"}
                      disabled={!candidates?.length}
                      onClick={() => setMode("link")}
                    >
                      기존 교회 연결
                    </Button>
                  </div>
                  {comparisonFailed && <p className="text-destructive">교회 정보를 불러오지 못했습니다. 닫았다가 다시 열어 주세요.</p>}
                  {mode === "link" && (
                    <div className="space-y-1">
                      {!candidates?.length && <div className="text-muted-foreground">유사한 교회가 없습니다.</div>}
                      {(candidates ?? []).map((c) => (
                        <label key={c.id} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="church-candidate"
                            checked={pickedChurch === c.id}
                            onChange={() => setPickedChurch(c.id)}
                          />
                          <span>
                            {c.name} {c.denomination ? `(${c.denomination})` : ""} · {c.peopleCount}명
                            {c.exact ? " · 이름 일치" : ""} · {c.address.verdict}
                          </span>
                        </label>
                      ))}
                      {comparison && (
                        <section className="space-y-2 rounded-lg border bg-muted/30 p-3">
                          <p className="font-semibold">{comparison.address.verdict} · 이름 겹침 {comparison.names.count}명</p>
                          <div className="grid grid-cols-2 gap-3">
                            {(["incoming","existing"] as const).map(side => (
                              <div key={side} className="min-w-0 space-y-1">
                                <strong>{side === "incoming" ? "신청" : "기존"} · {comparison.names[side].length}명</strong>
                                <div>{side === "incoming" ? reg.church_name : comparison.name}</div>
                                <p className="text-xs text-muted-foreground">{comparison.address[side]}</p>
                                <div className="flex flex-wrap gap-1">
                                  {comparison.names[side].map((m,i) => <span key={i} className={m.overlap ? "rounded bg-orange-100 px-1 font-bold text-orange-900" : "px-1"}>{m.name}</span>)}
                                </div>
                              </div>
                            ))}
                          </div>
                          <p className="text-xs">강조한 이름은 동명이인일 수 있습니다. 합쳐도 중복은 자동 삭제되지 않습니다.</p>
                          {!pickedChurch && <p className="text-primary">합칠 교회를 직접 선택하거나 신규 교회를 생성하세요.</p>}
                        </section>
                      )}
                    </div>
                  )}
                </div>
              )}
              <Button
                onClick={runConfirm}
                disabled={confirming || sending || (alreadyLinked&&!review) || (!alreadyLinked && !candidates) || !!reg.cancelled_at || (!alreadyLinked && mode === "link" && !pickedChurch)}
              >
                {confirming ? "처리 중…" : reg.status === "submitted" ? "확정" : "재확정"}
              </Button>
            </Card>

            <Card className="p-3 space-y-2 text-sm border-destructive/40">
              <div className="font-medium text-destructive">사전접수 건 삭제</div>
              <div className="text-muted-foreground text-xs">
                {reg.status === "applied"
                  ? "확정되어 운영 명단과 연결된 건입니다. 삭제하면 이 건에서 등록된 인원도 함께 삭제됩니다(수동 추가 인원은 유지)."
                  : "운영 명단에 등록된 데이터가 없어 사전접수 건만 삭제됩니다."}
              </div>
              <Button variant="destructive" size="sm" disabled={deleting} onClick={() => onDelete(reg)}>
                <Trash2 className="h-4 w-4 mr-1" />
                {deleting ? "삭제 중…" : "삭제"}
              </Button>
            </Card>




            <Card className="p-3">
              <div className="font-medium text-sm mb-2">
                참석자 명단 ({reg.members.length}명)
                {reg.source === "operating" && <span className="ml-2 text-xs font-normal text-muted-foreground">접수 명단 기준</span>}
                {reg.church_id && (
                  <Link to="/rosters" search={{ church: reg.church_id }} className="ml-2 text-xs font-semibold text-primary underline-offset-2 hover:underline">
                    명단 수정 →
                  </Link>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left">
                    <tr>
                      {["이름", "전화번호", "분류", "숙박 유형"].map((h) => (
                        <th key={h} className="px-2 py-1.5 font-medium whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reg.members.map((m) => (
                      <tr key={m.id} className="border-t">
                        <td className="px-2 py-1.5 whitespace-nowrap">{m.name}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{m.phone ?? "-"}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{CATEGORY_LABEL[m.category] ?? m.category}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{LODGING_LABEL[m.lodging_type] ?? m.lodging_type}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="p-3 flex flex-wrap items-center gap-4">
              {qr && <img src={qr} alt={`${reg.church_name} 사전접수 QR`} className="h-40 w-40" />}
              <div className="space-y-2 text-sm min-w-[220px] flex-1">
                <div className="font-medium">접근 링크(재공유용)</div>
                <div className="break-all text-xs text-muted-foreground">{accessUrl}</div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(accessUrl);
                      toast.success("링크가 복사되었습니다");
                    } catch {
                      toast.error("복사 실패");
                    }
                  }}
                >
                  <Copy className="h-4 w-4 mr-1" />
                  링크 복사
                </Button>
              </div>
            </Card>

            <Card className="p-3 text-sm">
              <div className="font-medium mb-2">변경 이력</div>
              {!changes?.length && <div className="text-muted-foreground">변경 이력이 없습니다.</div>}
              <ul className="space-y-2">
                {(changes ?? []).map((c) => (
                  <li key={c.id} className="border-t pt-2 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="font-medium">{actorLabel(c.actor)}</span>
                      <span className="text-xs text-muted-foreground">{CHANGE_TYPE_LABEL[c.change_type] ?? c.change_type}</span>
                      <span className="text-muted-foreground text-xs">{formatKst(c.created_at)}</span>
                    </div>
                    <div className="text-muted-foreground">
                      인원 {c.before_count} → {c.after_count} · 회비 증감 {krw(c.fee_delta)}
                      {c.note ? ` · ${c.note}` : ""}
                    </div>
                    {c.details.length > 0 && (
                      <ul className="mt-1 list-disc pl-5 text-xs space-y-0.5">
                        {c.details.map((d, i) => <li key={i}>{d}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** 전체관리자 전용 — 5분 이상 남아 있는 확정 처리 잠금만 표시하고, 재확인 후 수동 해제한다. */
function StaleLocksPanel({ password }: { password: string }) {
  const role = useAuthRole();
  const listFn = useServerFn(listStaleOperationLocks);
  const releaseFn = useServerFn(forceReleaseOperationLock);
  const [busy, setBusy] = useState<string | null>(null);
  const isAdmin = role === "admin";
  const { data, refetch } = useQuery({
    queryKey: ["pre-reg-stale-locks"],
    enabled: isAdmin,
    queryFn: () => listFn({ data: { password } }),
    refetchInterval: 60_000,
    retry: false,
  });
  if (!isAdmin || !data?.length) return null;
  const release = async (owner: string, startedAt: string) => {
    if (!window.confirm(`${formatKst(startedAt)}에 시작된 확정 처리 잠금을 해제할까요?\n처리가 실제로 진행 중이 아닌지 먼저 확인해 주세요.`)) return;
    setBusy(owner);
    try {
      await releaseFn({ data: { password, owner } });
      toast.success("잠금을 해제했습니다.");
    } catch (e: any) {
      toast.error(e?.message ?? "잠금 해제에 실패했습니다.");
    } finally {
      setBusy(null);
      void refetch();
    }
  };
  return (
    <Card className="p-4 space-y-2 border-destructive/40">
      <p className="text-sm font-medium">남아 있는 확정 처리 잠금 {data.length}건 (5분 이상 경과)</p>
      <ul className="space-y-2">
        {data.map((l) => (
          <li key={l.owner} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">시작 {formatKst(l.startedAt)} · 대상 {l.resourceKeys.length}건</span>
            <Button size="sm" variant="outline" disabled={busy === l.owner} onClick={() => release(l.owner, l.startedAt)}>
              잠금 해제
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
