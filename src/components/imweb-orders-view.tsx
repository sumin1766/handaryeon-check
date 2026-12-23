import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { Checkbox } from "./ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "./ui/dialog";
import { Search, RefreshCw, Link2, Send, Download, Copy } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { notifyDataChanged } from "@/lib/use-realtime";
import { toast } from "sonner";
import { previewRosterNotices, sendImwebRosterNotices, saveImwebSendContacts, previewFeeNotices, sendImwebFeeNotices, previewFeePaidNotices, sendImwebFeePaidNotices } from "@/lib/imweb-orders.functions";
import { validSendPhone } from "@/lib/imweb-orders";
import { getSessionPassword } from "@/lib/session-password";
import { formatKst, krw } from "@/lib/format";
import {
  inOrderGroup,
  orderGroupTotals,
  orderGroupLabels,
  orderExportHeaders,
  orderExportRow,
  orderClipboardRows,
  orderPhone,
  orderLodging,
  digitsOnly,
  sortOrderExportRows,
  displayManagerName,
  type RosterPreviewRow,
  type RosterExcludedRow,
  type FeeExcludeReason,
  type FeePaidExcludeReason,
  type OrderGroupFilter,
  isMissingRoster,
  paymentLabel,
  visibleNotices,
  filterOrderRows,
  filterExcelOrderRows,
  unpaidOrderSyncStatus,
  type OrderPaymentFilter,
  type OrderView,
  type OrderRegistration,
} from "@/lib/imweb-orders";

type FeeInfo = { quantity?: number; total_price?: number };
const feeInfo = (o: FeeInfo) =>
  o.quantity != null && o.total_price != null ? ` · ${o.quantity}명 · ₩${o.total_price.toLocaleString("ko-KR")}` : "";
type Preview = {
  recipients: (RosterPreviewRow & FeeInfo)[];
  excludedRows: (Omit<RosterExcludedRow, "reason"> & FeeInfo & { reason: RosterExcludedRow["reason"] | FeeExcludeReason | FeePaidExcludeReason })[];
  resendCount: number;
  version: string;
  count: number;
  orderCount: number;
  invalid: { order_no: string; church_name: string; reason: string }[];
  templateReady: boolean;
  excluded?: { cancelled: number; linked: number; invalid: number; sent: number; missing: number };
  reviewCount?: number;
};
export type OrdersViewProps = {
  rows: OrderView[];
  registrations: OrderRegistration[];
  syncedAt: string | null;
  templateReady: boolean;
  feeTemplateReady?: boolean;
  feePaidTemplateReady?: boolean;
  admin: boolean;
  loading: boolean;
  syncing: boolean;
  busy: boolean;
  error: string | null;
  onSync: () => void;
  onLink: (orderNo: string, id: string | null) => Promise<void>;
  onPreview: (includeSent: boolean) => Promise<Preview>;
  onSend: (includeSent: boolean, version: string) => Promise<void>;
};
const hyphenPhone = (v: string) => {
  const d = v.replace(/[^0-9]/g, "").slice(0, 11);
  return d.length > 7 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
};
type ContactEdit = { phone: string; name: string };
function ContactInputs(props: { value: ContactEdit; onChange: (v: ContactEdit) => void }) {
  const bad = !!props.value.phone && !validSendPhone(props.value.phone);
  return (
    <div className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
      <div className="min-w-0">
        <input aria-label="발송용 연락처" inputMode="numeric" placeholder="010-0000-0000"
          className="h-8 w-full rounded-md border px-2 text-sm" value={props.value.phone}
          onChange={(e) => props.onChange({ ...props.value, phone: hyphenPhone(e.target.value) })} />
        {bad && <p className="mt-1 text-xs text-destructive">010으로 시작하는 11자리 번호만 입력할 수 있습니다</p>}
      </div>
      <input aria-label="발송용 담당자 이름" placeholder="담당자 이름(선택)" maxLength={40}
        className="h-8 w-full min-w-0 rounded-md border px-2 text-sm" value={props.value.name}
        onChange={(e) => props.onChange({ ...props.value, name: e.target.value })} />
    </div>
  );
}
const shortTime = (v: string | null) => (v ? formatKst(v).slice(5, 16) : "-");
export function ImwebOrdersView(props: OrdersViewProps) {
  const [q, setQ] = useState(""),
    [sort, setSort] = useState<"recent" | "name" | "status">("recent"),
    [missing, setMissing] = useState(false),
    [payment, setPayment] = useState<OrderPaymentFilter>("all"),
    [hideCancelled, setHideCancelled] = useState(false),
    [includeSent, setIncludeSent] = useState(false),
    [group, setGroup] = useState<OrderGroupFilter | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [previewSelection, setPreviewSelection] = useState<string[] | null>(null),
    [previewIncludeSent, setPreviewIncludeSent] = useState(false),
    [previewKind, setPreviewKind] = useState<"roster" | "fee" | "paid">("roster");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const unpaidSyncStatus = unpaidOrderSyncStatus(props.syncedAt, now);
  const selectedPreview = useServerFn(previewRosterNotices),
    selectedSend = useServerFn(sendImwebRosterNotices),
    feePreviewFn = useServerFn(previewFeeNotices),
    feeSend = useServerFn(sendImwebFeeNotices),
    paidPreviewFn = useServerFn(previewFeePaidNotices),
    paidSend = useServerFn(sendImwebFeePaidNotices);
  const [linkOrder, setLinkOrder] = useState<OrderView | null>(null),
    [selectedId, setSelectedId] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null),
    [pending, setPending] = useState(false),
    [localError, setLocalError] = useState<string | null>(null),
    [edits, setEdits] = useState<Record<string, ContactEdit>>({}),
    [savedEdits, setSavedEdits] = useState<Record<string, ContactEdit>>({});
  const saveContacts = useServerFn(saveImwebSendContacts);
  const active = props.rows.filter((o) => o.status !== "CANCEL"),
    cancelled = props.rows.length - active.length,
    missingCount = active.filter(isMissingRoster).length;
  const filtered = useMemo(
    () =>
      filterOrderRows(props.rows, {
        query: q,
        missingOnly: missing,
        payment,
        hideCancelled,
        group,
      }).sort((a, b) =>
        sort === "name"
          ? a.church_name.localeCompare(b.church_name, "ko")
          : sort === "status"
            ? a.match_status.localeCompare(b.match_status)
            : b.order_time.localeCompare(a.order_time),
      ),
    [props.rows, q, sort, missing, payment, hideCancelled, group],
  );
  const paymentCounts = useMemo(() => {
    const base = filterOrderRows(props.rows, {
      query: q,
      missingOnly: missing,
      payment: "all",
      hideCancelled,
      group,
    });
    return {
      all: base.length,
      card: base.filter((o) => ["card", "samsungpay"].includes(o.pay_type)).length,
      cash: base.filter((o) => o.pay_type === "cash").length,
    };
  }, [props.rows, q, missing, hideCancelled, group]);
  const visibleIds = useMemo(() => new Set(filtered.map((o) => o.order_no)), [filtered]);
  const visibleSelected = selected.filter((id) => visibleIds.has(id));
  useEffect(() => {
    setSelected((ids) => ids.filter((id) => visibleIds.has(id)));
  }, [visibleIds]);
  const downloadExcel = async () => {
    const excelRows = filterExcelOrderRows(props.rows, {
      query: q,
      missingOnly: missing,
      payment,
      hideCancelled,
      group,
    }).sort((a, b) =>
      sort === "name"
        ? a.church_name.localeCompare(b.church_name, "ko")
        : sort === "status"
          ? a.match_status.localeCompare(b.match_status)
          : b.order_time.localeCompare(a.order_time),
    );
    const ExcelJS = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const write = (
      sheet: import("exceljs").Worksheet,
      rows: OrderView[],
      col: number,
      title: string,
      lodgingColumn: boolean,
    ) => {
      sheet.getCell(1, col).value = title;
      const headers = lodgingColumn ? [...orderExportHeaders, "숙박 구분"] : orderExportHeaders;
      headers.forEach((h, i) => {
        sheet.getCell(2, col + i).value = h;
        sheet.getColumn(col + i).width = i === 5 ? 20 : 18;
      });
      rows.forEach((o, i) => {
        const values = orderExportRow(o, i + 1, formatKst);
        if (lodgingColumn) values.push(orderLodging(o));
        values.forEach((v, j) => {
          sheet.getCell(i + 3, col + j).value = v;
        });
      });
      sheet.getRow(1).font = { bold: true, size: 14 };
      sheet.getRow(2).font = { bold: true };
      sheet.views = [{ state: "frozen", ySplit: 2 }];
    };
    if (group === "cancelled" || group === "unpaid") {
      write(
        workbook.addWorksheet(orderGroupLabels[group]),
        excelRows,
        1,
        orderGroupLabels[group],
        true,
      );
    } else {
      const sheet = workbook.addWorksheet("신청자");
      const activeRows = excelRows.filter((o) => o.status !== "CANCEL");
      write(
        sheet,
        sortOrderExportRows(activeRows.filter((o) => o.prod_no.includes(15)), group),
        1,
        "숙박 신청자",
        false,
      );
      write(
        sheet,
        sortOrderExportRows(activeRows.filter((o) => o.prod_no.includes(16)), group),
        orderExportHeaders.length + 2,
        "비숙박 신청자",
        false,
      );
      const cancelledRows = excelRows.filter((o) => o.status === "CANCEL");
      if (cancelledRows.length)
        write(workbook.addWorksheet("취소"), cancelledRows, 1, "취소", true);
    }
    const buffer = await workbook.xlsx.writeBuffer();
    const url = URL.createObjectURL(
      new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(new Date())
      .replace(/[-:]/g, "")
      .replace(" ", "_");
    link.download = `홈페이지신청_${group ? orderGroupLabels[group] : "전체"}_${date}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copyText = async (unpaid: boolean) => {
    const text = unpaid
      ? [
          `회비 미납 ${filtered.length}건 · 합계 ${filtered.reduce((n, o) => n + o.total_price, 0).toLocaleString("ko-KR")}원`,
          ...filtered.map(
            (o) =>
              `${o.church_name} / ${o.manager_name} / ${orderPhone(o.manager_phone)} / ${o.quantity}명 / ${o.total_price.toLocaleString("ko-KR")}원`,
          ),
        ].join("\n")
      : orderClipboardRows(sortOrderExportRows(filtered, group), formatKst);
    await navigator.clipboard.writeText(text);
    toast.success(unpaid ? "텍스트를 복사했습니다." : "CSV를 복사했습니다.");
  };
  const showPreview = (result: Preview) => {
    const init: Record<string, ContactEdit> = {};
    for (const o of [...result.recipients, ...result.excludedRows])
      if (o.override) init[o.order_no] = { phone: hyphenPhone(o.override.phone), name: o.override.name ?? "" };
    setEdits(init);
    setSavedEdits(init);
    setPreview(result);
  };
  const editOf = (id: string) => edits[id] ?? { phone: "", name: "" };
  const setEdit = (id: string, v: ContactEdit) => setEdits((e) => ({ ...e, [id]: v }));
  const promoted = preview?.excludedRows.filter((o) => o.reason === "invalid" && validSendPhone(editOf(o.order_no).phone)) ?? [];
  const demoted = new Set(preview?.recipients.filter((o) => o.override && !validSendPhone(editOf(o.order_no).phone)).map((o) => o.order_no) ?? []);
  const displayCount = (preview?.count ?? 0) + promoted.length - demoted.size;
  const dirtyContacts = Object.entries(edits)
    .filter(([id, v]) => v.phone !== (savedEdits[id]?.phone ?? "") || v.name !== (savedEdits[id]?.name ?? ""))
    .filter(([id, v]) => !v.phone || validSendPhone(v.phone) || !!savedEdits[id])
    .map(([order_no, v]) => ({ order_no, phone: validSendPhone(v.phone) ? v.phone.replace(/[^0-9]/g, "") : "", manager_name: v.name.trim() }));
  const previewMerged = preview?.excludedRows.filter((o) => o.reason === "duplicate").length ?? 0;
  const previewResend = preview?.resendCount ?? 0;
  const loadFeePreview = (ids: string[] | null, sent: boolean): Promise<Preview> =>
    feePreviewFn({ data: { password: getSessionPassword() ?? "", includeSent: sent, ...(ids ? { orderNos: ids } : {}) } });
  const loadPaidPreview = (ids: string[], sent: boolean): Promise<Preview> =>
    paidPreviewFn({ data: { password: getSessionPassword() ?? "", includeSent: sent, orderNos: ids } });
  const openPreview = async (ids: string[] | null, kind: "roster" | "fee" | "paid" = "roster") => {
    const result = kind === "paid" ? await loadPaidPreview(ids ?? [], includeSent) : kind === "fee" ? await loadFeePreview(ids, includeSent) : ids
      ? await selectedPreview({
          data: { password: getSessionPassword() ?? "", includeSent, orderNos: ids },
        })
      : await props.onPreview(includeSent);
    setPreviewSelection(ids);
    setPreviewKind(kind);
    setPreviewIncludeSent(includeSent);
    showPreview(result);
  };
  const run = async (fn: () => Promise<void>) => {
    setPending(true);
    setLocalError(null);
    try {
      await fn();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "처리 실패");
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">홈페이지 신청 관리</h1>
        <div className="flex flex-wrap items-center gap-3">
          {props.admin && <Button asChild variant="outline" size="sm">
            <Link to="/notification-history">알림톡 발송 내역</Link>
          </Button>}
          <span className="text-xs text-muted-foreground">
            마지막 동기화 {props.syncedAt ? formatKst(props.syncedAt) : "-"}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={props.syncing || props.busy || pending}
            onClick={props.onSync}
          >
            <RefreshCw className={`h-4 w-4 ${props.syncing ? "animate-spin" : ""}`} />
            {props.syncing ? "아임웹 확인 중…" : "동기화"}
          </Button>
        </div>
      </div>
      {props.syncing && <p role="status" className="text-sm text-muted-foreground">
        마지막 저장 내역을 표시하고 있습니다. 아임웹 결제·취소 확인이 끝나면 자동으로 갱신됩니다.
      </p>}
      {(props.error || localError) && (
        <p role="alert" className="text-sm text-destructive">
          {localError || props.error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [
            "신청 주문",
            `${active.length}건 · ${active.reduce((n, o) => n + o.quantity, 0)}명`,
            krw(active.reduce((n, o) => n + o.total_price, 0)),
          ],
          ["명단 제출됨", `${active.filter((o) => o.match_status === "linked").length}건`, ""],
          ["명단 미제출", `${missingCount}건`, ""],
          [
            "확인 필요 · 취소",
            `${active.filter((o) => o.match_status === "review").length}건 · 취소 ${cancelled}건`,
            "",
          ],
        ].map(([label, value, detail]) => (
          <Card key={label} className="p-4">
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className="mt-1 text-lg font-semibold">{value}</div>
            {detail && <div className="text-sm text-muted-foreground">{detail}</div>}
          </Card>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="교회명 · 담당자 · 연락처 검색"
          />
        </div>
        {(
          [
            ["recent", "제출 최신순"],
            ["name", "교회명순"],
            ["status", "상태순"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant={sort === key ? "default" : "outline"}
            size="sm"
            onClick={() => setSort(key)}
          >
            {label}
          </Button>
        ))}
        <Button
          size="sm"
          variant={missing ? "default" : "outline"}
          onClick={() => setMissing(!missing)}
        >
          명단 미제출 {missingCount}
        </Button>
        {(
          [
            ["all", "전체"],
            ["card", "카드"],
            ["cash", "입금"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={payment === key ? "default" : "outline"}
            aria-pressed={payment === key}
            onClick={() => setPayment(key)}
          >
            {label} {paymentCounts[key]}
          </Button>
        ))}
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={hideCancelled} onCheckedChange={(v) => setHideCancelled(v === true)} />
          취소 건 숨기기
        </label>
        {props.admin && (
          <>
            {group === "unpaid" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!props.feeTemplateReady || pending || props.busy || props.syncing}
                  onClick={() => void run(() => openPreview(null, "fee"))}
                >
                  <Send className="h-4 w-4" />
                  회비 안내 전체 발송
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!props.feeTemplateReady || !visibleSelected.length || pending || props.busy || props.syncing}
                  onClick={() => void run(() => openPreview([...visibleSelected], "fee"))}
                >
                  <Send className="h-4 w-4" />
                  회비 안내 선택 발송({visibleSelected.length})
                </Button>
              </>
            ) : (
              <>
            <Button
              size="sm"
              variant="outline"
              disabled={!props.templateReady || pending || props.busy || props.syncing}
              onClick={() => void run(() => openPreview(null))}
            >
              <Send className="h-4 w-4" />
              명단 미제출 전체 발송
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                !props.templateReady ||
                !visibleSelected.length ||
                pending ||
                props.busy ||
                props.syncing
              }
              onClick={() => void run(() => openPreview([...visibleSelected]))}
            >
              <Send className="h-4 w-4" />
              선택 발송({visibleSelected.length})
            </Button>
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              title={props.feePaidTemplateReady ? undefined : "템플릿 승인 대기"}
              disabled={!props.feePaidTemplateReady || !visibleSelected.length || pending || props.busy || props.syncing}
              onClick={() => void run(() => openPreview([...visibleSelected], "paid"))}
            >
              <Send className="h-4 w-4" />
              입금확인 발송({visibleSelected.length})
            </Button>
            {!props.feePaidTemplateReady && (
              <span className="whitespace-nowrap text-xs text-muted-foreground">입금확인 템플릿 승인 대기</span>
            )}
            <span className="text-xs text-muted-foreground">선택 {visibleSelected.length}건</span>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={includeSent}
                onCheckedChange={(v) => setIncludeSent(v === true)}
                disabled={pending}
              />
              이미 보낸 곳 포함
            </label>
            {!(group === "unpaid" ? props.feeTemplateReady : props.templateReady) && (
              <span className="text-xs text-muted-foreground">템플릿 승인 대기</span>
            )}
          </>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        {(Object.keys(orderGroupLabels) as OrderGroupFilter[]).map((key) => (
          <Button
            key={key}
            className="h-14 w-full min-w-0 justify-start px-3 sm:w-auto sm:px-5"
            variant={group === key ? "default" : "outline"}
            aria-pressed={group === key}
            disabled={key === "unpaid" && (props.syncing || props.busy || pending)}
            onClick={() => {
              const next = group === key ? null : key;
              setGroup(next);
              if (next === "unpaid") {
                const currentTime = Date.now();
                setNow(currentTime);
                if (unpaidOrderSyncStatus(props.syncedAt, currentTime).needsSync) props.onSync();
              }
            }}
          >
            {key === "unpaid" && props.syncing && <RefreshCw className="h-4 w-4 animate-spin" />}
            {(() => {
              const t = orderGroupTotals(props.rows, key);
              return (
                <span className="flex flex-col items-start leading-tight whitespace-nowrap">
                  <span>
                    {orderGroupLabels[key]} {t.count}
                    {key === "unpaid" && props.syncing ? " · 동기화 중…" : ""}
                  </span>
                  <span className={`text-xs font-normal ${group === key ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                    {t.people.toLocaleString("ko-KR")}명
                    {key === "unpaid" ? ` · ₩${t.amount.toLocaleString("ko-KR")}` : ""}
                  </span>
                </span>
              );
            })()}
          </Button>
        ))}
        </div>
        <span className="text-xs text-muted-foreground">
          {unpaidSyncStatus.minutesAgo === null
            ? "동기화 기록 없음"
            : `${unpaidSyncStatus.minutesAgo}분 전 동기화 기준`}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={props.loading || props.syncing || pending}
            onClick={() => void run(downloadExcel)}
          >
            <Download className="h-4 w-4" />
            엑셀 다운로드
          </Button>
          <Button
            variant="outline"
            disabled={props.loading || props.syncing}
            onClick={() => void run(() => copyText(false))}
          >
            <Copy className="h-4 w-4" />
            CSV 복사
          </Button>
          {group === "unpaid" && (
            <Button
              variant="outline"
              disabled={props.syncing}
              onClick={() => void run(() => copyText(true))}
            >
              <Copy className="h-4 w-4" />
              텍스트 복사
            </Button>
          )}
        </div>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm [&_td]:align-top">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2">
                <Checkbox
                  className="size-6 [&_svg]:size-5" aria-label="보이는 주문 전체 선택"
                  checked={
                    filtered.length > 0 && visibleSelected.length === filtered.length
                      ? true
                      : visibleSelected.length
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(v) =>
                    setSelected(v === true ? filtered.map((o) => o.order_no) : [])
                  }
                />
              </th>
              {[
                "교회명",
                "교단명",
                "담당자",
                "연락처",
                "인원",
                "확정 회비",
                "숙박",
                "상태",
                "납부",
                "제출",
                "취소",
              ].map((label) => (
                <th key={label} className="whitespace-nowrap px-3 py-2 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.loading && (
              <tr>
                <td colSpan={12} className="p-6 text-muted-foreground">
                  불러오는 중…
                </td>
              </tr>
            )}
            {!props.loading && !filtered.length && (
              <tr>
                <td colSpan={12} className="p-6 text-muted-foreground">
                  해당하는 주문이 없습니다
                </td>
              </tr>
            )}
            {filtered.map((o) => (
                <tr
                  key={o.order_no}
                  className={`border-t transition-colors ${visibleSelected.includes(o.order_no) ? "bg-primary/10" : o.status === "CANCEL" ? "bg-muted text-muted-foreground" : ""}`}
                >
                  <td className="px-3 py-3">
                    <Checkbox
                      className="size-6 [&_svg]:size-5" aria-label={`${o.church_name} 주문 선택`}
                      checked={visibleSelected.includes(o.order_no)}
                      onCheckedChange={(v) =>
                        setSelected((ids) =>
                          v === true
                            ? [...new Set([...ids, o.order_no])]
                            : ids.filter((id) => id !== o.order_no),
                        )
                      }
                    />
                  </td>
                  <td className="min-w-32 px-3 py-3 font-medium break-keep">
                    {o.church_name || "-"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{o.denomination || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3">{o.manager_name || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {o.manager_phone || "-"}
                    {!/^010[0-9]{8}$/.test(o.manager_phone) && (
                      <div className="text-xs text-destructive">번호 오류</div>
                    )}
                    {o.send_phone_set && (
                      <div className="text-xs text-primary">발송 번호 지정됨</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{o.quantity}명</td>
                  <td className="whitespace-nowrap px-3 py-3">{krw(o.total_price)}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {o.prod_no.includes(15) && o.prod_no.includes(16)
                      ? "숙박·비숙박"
                      : o.prod_no.includes(15)
                        ? "숙박"
                        : "비숙박"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className="flex flex-col items-start gap-1.5">
                      <Badge
                        variant="secondary"
                        className={`whitespace-nowrap ${
                          o.match_status === "linked"
                            ? "bg-chart-2/15 text-chart-2"
                            : o.match_status === "review"
                              ? "bg-chart-3/15 text-chart-3"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {o.match_status === "linked"
                          ? "명단 제출됨"
                          : o.match_status === "review"
                            ? "확인 필요"
                            : "명단 미제출"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 justify-start whitespace-nowrap px-2"
                        disabled={pending || props.busy || props.syncing}
                        onClick={() => {
                          setLinkOrder(o);
                          setSelectedId(o.registration_id ?? "");
                        }}
                      >
                        <Link2 className="h-3 w-3" />
                        {o.registration_id ? "연결 변경" : "연결"}
                      </Button>
                      {visibleNotices(o).fee && o.fee_notice && (
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            variant="secondary"
                            title={o.fee_notice.reason ?? undefined}
                            className={`whitespace-nowrap ${
                              o.fee_notice.status === "sent"
                                ? "bg-orange-100 text-orange-900"
                                : o.fee_notice.status === "failed"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-chart-1/15 text-chart-1"
                            }`}
                          >
                            {o.fee_notice.status === "sent"
                              ? "회비 안내 발송됨"
                              : o.fee_notice.status === "sending"
                                ? "회비 안내 확인 중"
                                : "회비 안내 발송 실패"}
                          </Badge>
                          <div className="whitespace-nowrap text-xs text-muted-foreground">
                            {shortTime(o.fee_notice.attempted_at)}
                          </div>
                        </div>
                      )}
                      {o.fee_paid_notice && (
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            variant="secondary"
                            title={o.fee_paid_notice.reason ?? undefined}
                            className={`whitespace-nowrap ${
                              o.fee_paid_notice.status === "sent"
                                ? "bg-emerald-100 text-emerald-900"
                                : o.fee_paid_notice.status === "failed"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-chart-1/15 text-chart-1"
                            }`}
                          >
                            {o.fee_paid_notice.status === "sent"
                              ? "입금확인 발송됨"
                              : o.fee_paid_notice.status === "sending"
                                ? "입금확인 확인 중"
                                : "입금확인 발송 실패"}
                          </Badge>
                          <div className="whitespace-nowrap text-xs text-muted-foreground">
                            {shortTime(o.fee_paid_notice.attempted_at)}
                          </div>
                        </div>
                      )}
                      {visibleNotices(o).roster && o.notice && (
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            variant="secondary"
                            title={o.notice.reason ?? undefined}
                            className={`whitespace-nowrap ${
                              o.notice.status === "sent"
                                ? "bg-violet-100 text-violet-900"
                                : o.notice.status === "failed"
                                  ? "bg-destructive/10 text-destructive"
                                  : "bg-chart-1/15 text-chart-1"
                            }`}
                          >
                            {o.notice.status === "sent"
                              ? "명단 안내 발송됨"
                              : o.notice.status === "sending"
                                ? "명단 안내 확인 중"
                                : "명단 안내 발송 실패"}
                          </Badge>
                          {o.notice.attempted_at && (
                            <div className="whitespace-nowrap text-xs text-muted-foreground">
                              {shortTime(o.notice.attempted_at)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <Badge variant="outline" className="whitespace-nowrap">{paymentLabel(o)}</Badge>
                    {o.status === "STANDBY" && o.payment_time && (
                      <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">
                        {shortTime(o.payment_time)}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">
                    {formatKst(o.order_time)}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-3 ${o.status === "CANCEL" ? "text-destructive" : ""}`}>
                    <Checkbox
                      checked={o.status === "CANCEL"}
                      disabled
                      aria-label={`${o.church_name} 취소 여부`}
                    />
                    {o.status === "CANCEL" && <div className="text-xs text-destructive">취소</div>}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </Card>
      <Dialog
        open={!!linkOrder}
        onOpenChange={(open) => {
          if (!open && !pending) setLinkOrder(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{linkOrder?.church_name} 접수 연결</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="order-registration" className="text-sm">
              사전접수
            </label>
            <select
              id="order-registration"
              className="w-full rounded-md border border-input bg-background p-2 text-sm"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={pending}
            >
              <option value="">연결 해제</option>
              {[
                ...(linkOrder?.candidates ?? []),
                ...props.registrations.filter(
                  (r) => !linkOrder?.candidates.some((c) => c.id === r.id),
                ),
              ].map((r) => (
                <option key={r.id} value={r.id}>
                  {linkOrder?.candidates.some((c) => c.id === r.id) ? "후보 · " : ""}
                  {r.church_name} · {displayManagerName(r.manager_name)} · {r.head_count ?? "-"}명 · {({applied:"확정",needs_review:"재검토 필요",pending:"검토대기",submitted:"검토대기"} as Record<string,string>)[r.status ?? ""] ?? r.status ?? "-"}
                </option>
              ))}
            </select>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {linkOrder?.candidates.map((r) => (
                <Button key={r.id} variant={selectedId === r.id ? "secondary" : "outline"}
                  className="h-auto w-full flex-col items-start gap-1 whitespace-normal text-left" disabled={pending}
                  onClick={() => setSelectedId(r.id)}>
                  <span>{r.church_name} / {displayManagerName(r.manager_name)} / {r.head_count ?? "-"}명 / {({applied:"확정",needs_review:"재검토 필요",pending:"검토대기",submitted:"검토대기"} as Record<string,string>)[r.status ?? ""] ?? r.status ?? "-"}</span>
                  <Badge variant="outline">{r.match_reason}</Badge>
                  {r.matched_member_name && <span className="text-xs text-muted-foreground">명단의 {r.matched_member_name}와 일치</span>}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {selectedId ? "선택한 접수에 연결합니다." : "연결 해제 후 자동 연결하지 않습니다."}
            </p>
            {localError && <p className="text-sm text-destructive">{localError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setLinkOrder(null)}>
              닫기
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  if (!linkOrder) return;
                  await props.onLink(linkOrder.order_no, selectedId || null);
                  setLinkOrder(null);
                })
              }
            >
              연결 저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!preview}
        onOpenChange={(open) => {
          if (!open && !pending) setPreview(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{previewKind === "paid" ? "입금확인 발송 확인" : previewKind === "fee" ? "회비 납부 안내 발송 확인" : "명단 제출 안내 발송 확인"}</DialogTitle>
          </DialogHeader>
          <p className="text-base font-semibold">
            {displayCount}곳에 '{previewKind === "paid" ? "회비 납부 완료 안내" : previewKind === "fee" ? "회비 납부 안내" : "명단 제출 안내"}' 알림톡을 보냅니다
          </p>
          <div className="max-h-[45vh] space-y-4 overflow-y-auto">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">보내는 곳 ({displayCount})</h3>
              {preview?.recipients.filter((o) => !demoted.has(o.order_no)).map((o) => (
                <div key={o.order_no} className="text-sm">
                  <p>{o.church_name} · {o.manager_name} · {o.phone}{feeInfo(o)}
                    {o.override && <span className="ml-1 rounded bg-primary/10 px-1.5 text-xs text-primary">직접 입력한 번호</span>}</p>
                  {o.override && <ContactInputs value={editOf(o.order_no)} onChange={(v) => setEdit(o.order_no, v)} />}
                </div>
              ))}
              {promoted.map((o) => {
                const v = editOf(o.order_no), d = v.phone.replace(/[^0-9]/g, "");
                return (
                  <div key={o.order_no} className="text-sm">
                    <p>{o.church_name} · {v.name.trim() || o.manager_name} · 010-****-{d.slice(-4)}{feeInfo(o)}
                      <span className="ml-1 rounded bg-primary/10 px-1.5 text-xs text-primary">직접 입력한 번호</span></p>
                    <ContactInputs value={v} onChange={(nv) => setEdit(o.order_no, nv)} />
                  </div>
                );
              })}
            </section>
            {(() => { const n = preview ? preview.excludedRows.filter((o) => !promoted.includes(o)).length + preview!.recipients.filter((o) => demoted.has(o.order_no)).length : 0; return n > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">보내지 않는 곳 ({n})</h3>
                {preview!.recipients.filter((o) => demoted.has(o.order_no)).map((o) => (
                  <div key={o.order_no} className="text-sm text-destructive">
                    <p>{o.church_name} · {o.manager_name} · 번호 오류</p>
                    <ContactInputs value={editOf(o.order_no)} onChange={(v) => setEdit(o.order_no, v)} />
                  </div>
                ))}
                {preview!.excludedRows.filter((o) => !promoted.includes(o)).map((o) => (
                  <div key={o.order_no}>
                  <p className={`text-sm ${({invalid:"text-destructive",cancelled:"text-chart-4",linked:"text-chart-2",duplicate:"text-chart-1",sent:"text-chart-3",review:"text-chart-5",missing:"text-muted-foreground",paid:"text-chart-2",noinfo:"text-destructive",unpaid:"text-chart-3"})[o.reason]}`}>
                    {o.church_name} · {o.manager_name} · {({cancelled:"취소",linked:"명단 제출됨",invalid:"번호 오류",sent:"이미 보냄",duplicate:"같은 연락처 중복",review:"연결 확인 필요",missing:"조회 불가",paid:"입금 확인됨(미납 아님)",noinfo:"주문 정보 없음",unpaid:"미납(입금대기)"})[o.reason]}
                    {o.reason === "sent" && o.sent_at ? ` (${shortTime(o.sent_at)})` : ""}
                    {o.reason === "duplicate" ? ` (${o.merged_church}와 합침)` : ""}
                    {o.override && <span className="ml-1 rounded bg-primary/10 px-1.5 text-xs text-primary">직접 입력한 번호</span>}
                  </p>
                  {(o.reason === "invalid" || o.override) && (
                    <ContactInputs value={editOf(o.order_no)} onChange={(v) => setEdit(o.order_no, v)} />
                  )}
                  </div>
                ))}
              </section>
            ); })()}
          </div>
          <p className="text-xs text-muted-foreground">
            {previewKind === "paid"
              ? "주문별 인원·결제 금액이 들어간 회비 납부 완료 안내 · 같은 연락처라도 주문 건별로 보냅니다"
              : previewKind === "fee"
              ? "주문별 인원·금액이 들어간 회비 납부 안내 · 같은 연락처라도 주문 건별로 보냅니다"
              : "참가자 명단을 1월 6일(수)까지 제출해 달라는 안내 + [명단 제출하기] 버튼"}
          </p>
          {previewMerged > 0 && (
            <p className="text-sm text-muted-foreground">
              같은 연락처 {previewMerged}건은 1건으로 합쳐 보냅니다
            </p>
          )}
          {(preview?.reviewCount ?? 0) > 0 && (
            <p className="text-sm text-amber-900 dark:text-amber-200">
              연결 확인이 안 된 곳 {preview?.reviewCount ?? 0}곳 포함
            </p>
          )}
          {previewResend > 0 && (
            <p className="text-sm text-muted-foreground">
              이미 보낸 곳 {previewResend}곳에 다시 보냅니다
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            예상 비용 약 {(displayCount * 13).toLocaleString("ko-KR")}원(건당 13원) ·
            알림톡 실패 시 문자로 대체되지 않습니다
          </p>
          {localError && <p className="text-sm text-destructive">{localError}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setPreview(null)}>
              취소
            </Button>
            <Button
              disabled={pending || props.syncing || props.busy || displayCount <= 0 || !preview?.templateReady}
              onClick={() =>
                void run(async () => {
                  if (!preview) return;
                  let current = preview;
                  if (dirtyContacts.length) {
                    // Save first; the server re-reads saved contacts and re-judges targets.
                    await saveContacts({ data: { password: getSessionPassword() ?? "", contacts: dirtyContacts } });
                    notifyDataChanged();
                    current = previewKind === "paid" ? await loadPaidPreview(previewSelection ?? [], previewIncludeSent) : previewKind === "fee" ? await loadFeePreview(previewSelection, previewIncludeSent) : previewSelection
                      ? await selectedPreview({ data: { password: getSessionPassword() ?? "", includeSent: previewIncludeSent, orderNos: previewSelection } })
                      : await props.onPreview(previewIncludeSent);
                    if (current.count !== displayCount) {
                      showPreview(current);
                      toast.info("저장한 번호로 대상이 다시 판정되었습니다. 확인 후 다시 눌러 주세요.");
                      return;
                    }
                  }
                  if (previewKind === "paid") {
                    const result = await paidSend({
                      data: {
                        password: getSessionPassword() ?? "",
                        includeSent: previewIncludeSent,
                        version: current.version,
                        orderNos: previewSelection ?? [],
                      },
                    });
                    notifyDataChanged();
                    toast.info(`성공 ${result.sent}건 · 실패 ${result.failed}건`);
                  } else if (previewKind === "fee") {
                    const result = await feeSend({
                      data: {
                        password: getSessionPassword() ?? "",
                        includeSent: previewIncludeSent,
                        version: current.version,
                        ...(previewSelection ? { orderNos: previewSelection } : {}),
                      },
                    });
                    notifyDataChanged();
                    toast.info(`성공 ${result.sent}건 · 실패 ${result.failed}건`);
                  } else if (previewSelection) {
                    const result = await selectedSend({
                      data: {
                        password: getSessionPassword() ?? "",
                        includeSent: previewIncludeSent,
                        version: current.version,
                        orderNos: previewSelection,
                      },
                    });
                    notifyDataChanged();
                    toast.info(`성공 ${result.sent}건 · 실패 ${result.failed}건`);
                  } else await props.onSend(previewIncludeSent, current.version);
                  setPreview(null);
                })
              }
            >
              {pending
                ? "발송 중…"
                : displayCount > 0
                  ? `${displayCount}곳에 발송`
                  : "보낼 곳이 없습니다"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
