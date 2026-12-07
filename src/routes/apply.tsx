// 공개 사전접수 폼 (로그인/비밀번호 불필요). 제출은 서버 함수만 사용한다.
import { createFileRoute } from "@tanstack/react-router";
import { ApplyForm } from "@/components/apply-form";
import { getPublicFeeConfig } from "@/lib/pre-registration-public.functions";

export const Route = createFileRoute("/apply")({
  head: () => ({
    meta: [
      { title: "참석자 사전접수 — 한다련 캠프" },
      { name: "description", content: "한다련 캠프 참석자 사전접수 신청 폼입니다." },
      { property: "og:title", content: "참석자 사전접수 — 한다련 캠프" },
      { property: "og:description", content: "한다련 캠프 참석자 사전접수 신청 폼입니다." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // 첫 화면부터 저장된 안내가 보이도록 안내 문구만 실어 보낸다. 실패하면 null(화면이 기존처럼 읽음).
  loader: async () => {
    try {
      const cfg = await getPublicFeeConfig();
      return { notices: cfg.notices ?? [] };
    } catch {
      return { notices: null };
    }
  },
  errorComponent: () => <ApplyForm />,
  notFoundComponent: () => <ApplyForm />,
  component: ApplyPage,
});

function ApplyPage() {
  const { notices } = Route.useLoaderData();
  return <ApplyForm initialNotices={notices} />;
}
