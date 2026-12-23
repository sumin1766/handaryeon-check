import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, History, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { useActiveSeason } from "@/lib/use-active-season";
import { useAuthRole } from "@/lib/use-auth-role";
import { getSessionPassword } from "@/lib/session-password";
import { getNoticeHistory } from "@/lib/notification-history.functions";
import { noticeHistoryLabels, noticeHistoryTypes, type NoticeHistoryType } from "@/lib/notification-history";

export const Route = createFileRoute("/notification-history")({
  head: () => ({ meta: [{ title: "알림톡 발송 내역 — 한다련 캠프" }, { name: "robots", content: "noindex" }] }),
  component: NotificationHistoryPage,
});
const statusLabels = { accepted: "발송 접수", delivered: "수신 완료", failed: "실패", unknown: "상태 미확인" };
// Keep these category colors aligned with the native history filters and badges.
const typeTone = {
  registration_confirmed: "bg-[#DDEBF7] text-[#24466D] border-[#9FBED8] dark:bg-[#2B3D50] dark:text-[#D8E8FA] dark:border-[#607E9B]",
  roster_reminder: "bg-[#ECE2F5] text-[#503875] border-[#BDA8D4] dark:bg-[#3D334C] dark:text-[#EEE2FB] dark:border-[#8B76A5]",
  checkin_notice: "bg-[#F7DEE5] text-[#76384D] border-[#D8A3B2] dark:bg-[#4E333E] dark:text-[#F8E0E8] dark:border-[#A47487]",
  fee_reminder: "bg-[#F6E9CB] text-[#654619] border-[#CCB77A] dark:bg-[#473D2C] dark:text-[#F6E7C9] dark:border-[#A58D5C]",
  fee_paid: "bg-[#DBEFE1] text-[#2D563F] border-[#99BFA8] dark:bg-[#2A4136] dark:text-[#D8EFE1] dark:border-[#648B75]",
  all: "bg-muted text-foreground border-border",
} satisfies Record<NoticeHistoryType | "all", string>;


function NotificationHistoryPage() {
  const role = useAuthRole();
  const [hasSession, setHasSession] = useState(false);
  useEffect(() => setHasSession(Boolean(getSessionPassword())), [role]);
  return <AppShell>
    {role !== "admin" ? <p className="text-sm text-muted-foreground">전체관리자만 발송 내역을 볼 수 있습니다.</p>
      : hasSession ? <NotificationHistory /> : <p className="text-sm text-muted-foreground">권한 확인 중…</p>}
  </AppShell>;
}
function NotificationHistory() {
  const [type, setType] = useState<NoticeHistoryType | "all">("all");
  const read = useServerFn(getNoticeHistory);
  const { activeSeason } = useActiveSeason();
  const history = useInfiniteQuery({
    queryKey: ["notification-history", activeSeason?.id, type],
    enabled: Boolean(activeSeason?.id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => read({ data: { password: getSessionPassword() ?? "", seasonId: activeSeason?.id, type, cursor: pageParam ?? undefined } }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false, staleTime: 0, gcTime: 0,
  });
  const rows = history.data?.pages.flatMap((page) => page.items) ?? [];
  const checkin = history.data?.pages[0]?.checkinAvailability;
  const someRecipientsUnavailable = history.data?.pages.some((page) => page.recipientLookupPartial);
  const needsProviderAccess = history.data?.pages.some((page) => page.recipientLookupIssue === "access");
  const providerReadFailed = history.data?.pages.some((page) => page.recipientLookupIssue === "service");
  const checkinNotStarted = type === "checkin_notice" && checkin === "not_started";
  const showCheckinNotice = (type === "all" || type === "checkin_notice") &&
    (checkin === "unconfigured" || checkin === "unavailable");
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <Link to="/homepage-orders" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> 홈페이지 신청 관리</Link>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><History className="size-6 text-primary" />알림톡 발송 내역</h1>
        <p className="text-sm text-muted-foreground">{activeSeason?.name ?? "현재 시즌"} 발송 기록을 조회합니다. 이 화면에서는 메시지를 보내지 않습니다.</p>
      </div>
      <Button variant="outline" size="sm" disabled={history.isFetching} onClick={() => void history.refetch()}><RefreshCw className="size-4" />새로고침</Button>
    </div>
    <div role="group" aria-label="알림톡 종류" className="flex flex-wrap gap-2">
      {(["all", ...noticeHistoryTypes] as const).map((value) => <button key={value} type="button"
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:brightness-95 dark:hover:brightness-110 ${typeTone[value]} ${type === value ? "ring-2 ring-current ring-offset-1 ring-offset-background" : ""}`}
        aria-pressed={type === value} onClick={() => setType(value)}>
        {type === value && <span aria-hidden="true">✓</span>}{value === "all" ? "전체" : noticeHistoryLabels[value]}</button>)}
    </div>
    <p className="text-xs text-muted-foreground">‘발송 접수’는 솔라피가 요청을 받았다는 뜻이에요. 수신번호는 실제 알림톡 기록과 일치할 때만 표시합니다.</p>
    {someRecipientsUnavailable && <p role="status" className="text-xs text-muted-foreground">{needsProviderAccess ? "솔라피 발송 이력 조회 권한을 확인해야 수신번호를 표시할 수 있습니다."
      : providerReadFailed ? "솔라피에서 일부 수신번호를 불러오지 못했습니다."
      : "솔라피에서 확인되지 않은 수신번호는 ‘미확인’으로 표시합니다."}</p>}
    {checkinNotStarted && <p role="status" className="rounded-md border bg-muted/35 p-4 text-sm">체크인 안내 내역은 캠프 당일부터 확인할 수 있어요.</p>}
    {showCheckinNotice && <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      {checkin === "unconfigured" ? "체크인용 알림톡 템플릿을 확인할 수 없어 해당 내역을 조회하지 못했습니다." : "체크인 안내의 솔라피 조회가 완료되지 않았습니다. 잠시 후 다시 확인해 주세요."}
    </p>}
    {history.isPending && <p role="status" className="py-12 text-center text-muted-foreground">발송 내역 불러오는 중…</p>}
    {history.isError && <p role="alert" className="rounded-md border p-4 text-sm text-destructive">발송 내역을 불러오지 못했습니다. 권한 확인 후 새로고침해 주세요.</p>}
    {!history.isPending && !history.isError && !rows.length && !showCheckinNotice && !checkinNotStarted &&
      <p role="status" className="rounded-lg border bg-card p-12 text-center text-muted-foreground">조회된 발송 기록이 없습니다.</p>}
    {rows.length > 0 && <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[570px] text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
          {["교회 이름", "담당자 이름", "전화번호", "처리 상태"].map((label) => <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y">{rows.map((row) => <tr key={row.id}>
          <td className="px-4 py-3">
            <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${typeTone[row.type]}`}>{noticeHistoryLabels[row.type]}</span>
            <p className="mt-1 font-medium">{row.churchName ?? "미확인"}</p>
          </td>
          <td className="px-4 py-3">{row.managerName ?? "미확인"}</td>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{row.recipientPhone ?? "미확인"}</td>
          <td className="whitespace-nowrap px-4 py-3">{statusLabels[row.status]}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {history.hasNextPage && <div className="text-center"><Button variant="outline" disabled={history.isFetching}
      onClick={() => void history.fetchNextPage()}>{history.isFetchingNextPage ? "불러오는 중…" : "더 보기"}</Button></div>}
  </section>;
}
