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
const sourceLabels = { web: "웹", mobile: "앱", unknown: "미기록" };
const sentTime = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });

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
      {(["all", ...noticeHistoryTypes] as const).map((value) => <Button key={value} type="button" size="sm"
        variant={type === value ? "default" : "outline"} aria-pressed={type === value} onClick={() => setType(value)}>
        {value === "all" ? "전체" : noticeHistoryLabels[value]}</Button>)}
    </div>
    <p className="text-xs text-muted-foreground">‘발송 접수’는 발송 서비스가 요청을 받았다는 뜻이며, 수신 완료와 다릅니다. 기록되지 않은 발송 경로나 번호는 추정하지 않습니다.</p>
    {checkinNotStarted && <p role="status" className="rounded-md border bg-muted/35 p-4 text-sm">체크인 안내 내역은 캠프 당일부터 확인할 수 있어요.</p>}
    {showCheckinNotice && <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      {checkin === "unconfigured" ? "체크인용 알림톡 템플릿을 확인할 수 없어 해당 내역을 조회하지 못했습니다." : "체크인 안내의 솔라피 조회가 완료되지 않았습니다. 잠시 후 다시 확인해 주세요."}
    </p>}
    {history.isPending && <p role="status" className="py-12 text-center text-muted-foreground">발송 내역 불러오는 중…</p>}
    {history.isError && <p role="alert" className="rounded-md border p-4 text-sm text-destructive">발송 내역을 불러오지 못했습니다. 권한 확인 후 새로고침해 주세요.</p>}
    {!history.isPending && !history.isError && !rows.length && !showCheckinNotice && !checkinNotStarted &&
      <p role="status" className="rounded-lg border bg-card p-12 text-center text-muted-foreground">조회된 발송 기록이 없습니다.</p>}
    {rows.length > 0 && <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[660px] text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
          {["발송 시각 (KST)", "알림 유형", "교회", "수신번호", "발송 경로", "처리 상태"].map((label) => <th scope="col" key={label} className="px-4 py-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y">{rows.map((row) => <tr key={row.id}>
          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{sentTime.format(new Date(row.occurredAt))}</td>
          <td className="px-4 py-3 font-medium">{noticeHistoryLabels[row.type]}</td>
          <td className="px-4 py-3">{row.churchName ?? "—"}</td>
          <td className="whitespace-nowrap px-4 py-3">{row.recipientMasked ?? "—"}</td>
          <td className="px-4 py-3 text-muted-foreground">{sourceLabels[row.source]}</td>
          <td className="whitespace-nowrap px-4 py-3">{statusLabels[row.status]}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {history.hasNextPage && <div className="text-center"><Button variant="outline" disabled={history.isFetching}
      onClick={() => void history.fetchNextPage()}>{history.isFetchingNextPage ? "불러오는 중…" : "더 보기"}</Button></div>}
  </section>;
}
