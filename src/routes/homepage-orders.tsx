import { useRealtimeInvalidate } from "@/lib/use-realtime";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { ImwebOrdersView } from "@/components/imweb-orders-view";
import { useAuthRole } from "@/lib/use-auth-role";
import { getSessionPassword } from "@/lib/session-password";
import { useImwebOrders } from "@/lib/use-imweb-orders";
import {
  setImwebOrderLink,
  previewRosterNotices,
  sendImwebRosterNotices,
} from "@/lib/imweb-orders.functions";

export const Route = createFileRoute("/homepage-orders")({
  head: () => ({
    meta: [
      { title: "홈페이지 신청 관리 — 한다련 캠프" },
      { name: "description", content: "아임웹 캠프 주문과 사전접수 연결·결제 내역을 확인합니다." },
      { property: "og:title", content: "홈페이지 신청 관리 — 한다련 캠프" },
      { property: "og:description", content: "활성 시즌 홈페이지 신청과 명단 제출·결제 현황." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HomepageOrdersPage,
});
function HomepageOrdersPage() {
  const role = useAuthRole(),
    [password, setPassword] = useState("");
  useEffect(() => setPassword(getSessionPassword() ?? ""), []);
  if (role !== "admin" && role !== "staff")
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">접근 권한이 없습니다.</p>
      </AppShell>
    );
  if (!password)
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">비밀번호 확인 중…</p>
      </AppShell>
    );
  return (
    <AppShell>
      <OrdersContent password={password} admin={role === "admin"} />
    </AppShell>
  );
}
function OrdersContent({ password, admin }: { password: string; admin: boolean }) {
  useRealtimeInvalidate(["pre_registrations"], [["imweb-orders"]]);
  const { query, sync, enabled } = useImwebOrders(password),
    link = useServerFn(setImwebOrderLink),
    preview = useServerFn(previewRosterNotices),
    send = useServerFn(sendImwebRosterNotices);
  return (
    <ImwebOrdersView
      rows={query.data?.rows ?? []}
      registrations={query.data?.registrations ?? []}
      syncedAt={query.data?.syncedAt ?? null}
      templateReady={query.data?.templateReady ?? false}
      feeTemplateReady={query.data?.feeTemplateReady ?? false}
      admin={admin}
      loading={query.isFetching}
      syncing={sync.isPending}
      busy={!enabled}
      error={
        !enabled
          ? "현재 시즌으로 돌아와 주세요."
          : (query.error?.message ?? (sync.error ? `동기화 실패: ${sync.error.message || "사유를 확인하지 못했습니다"}` : null))
      }
      onSync={() => sync.mutate(false)}
      onLink={async (orderNo, registrationId) => {
        await link({ data: { password, orderNo, registrationId } });
        await query.refetch();
        toast.success("접수 연결을 저장했습니다.");
      }}
      onPreview={(includeSent) => preview({ data: { password, includeSent } })}
      onSend={async (includeSent, version) => {
        const r = await send({ data: { password, includeSent, version } });
        await query.refetch();
        toast.info(`발송 ${r.sent}건 · 실패 ${r.failed}건`);
      }}
    />
  );
}
