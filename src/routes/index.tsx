import { useServerFn } from "@tanstack/react-start";
import { getHomepageStats } from "@/lib/imweb-orders.functions";
import { getSessionPassword } from "@/lib/session-password";
import { useAuthRole } from "@/lib/use-auth-role";
import { createFileRoute } from "@tanstack/react-router";
import type * as React from "react";
import { AppShell } from "@/components/app-shell";
import { RegionChurchMap } from "@/components/region-church-map";
import { useActiveSeason } from "@/lib/use-active-season";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sdb } from "@/lib/secure-db";
import { useRealtimeInvalidate } from "@/lib/use-realtime";
import { num } from "@/lib/format";
import { fetchAll } from "@/lib/fetch-all";
import { resilientQueryCache, writeCachedData } from "@/lib/query-session-cache";
import { ArrowDown, ArrowUp, Minus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDashboardOrder, DEFAULT_DASHBOARD_ORDER } from "@/lib/dashboard-order";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "대시보드 — 한다련 캠프" },
    { name: "description", content: "한다련 캠프 사전접수·실접수 현황과 활성 시즌의 지역별 참석 교회 지도." },
    { property: "og:title", content: "대시보드 — 한다련 캠프" },
    { property: "og:description", content: "캠프 접수 현황과 전국 지역별 교회 집계를 확인합니다." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: DashboardPage,
});

const CAT_ROWS = [
  { key: "lodging", label: "숙박", lodging: true },
  { key: "non_lodging", label: "비숙박", lodging: false },
] as const;

const CAT_COLS = [
  { key: "ms", label: "남학생", g: "M", a: "student" },
  { key: "fs", label: "여학생", g: "F", a: "student" },
  { key: "ma", label: "남자어른", g: "M", a: "adult" },
  { key: "fa", label: "여자어른", g: "F", a: "adult" },
] as const;

function DashboardPage() {
  const { season, isLoading, isError } = useActiveSeason();
  const role = useAuthRole();
  const loadHomepage = useServerFn(getHomepageStats);
  const showHomepage = !!season?.is_active && (role === "admin" || role === "staff");
  const home = useQuery({
    queryKey: ["dashboard", "homepage", season?.id, role],
    enabled: showHomepage,
    queryFn: () => loadHomepage({ data: { password: getSessionPassword() ?? "", seasonId: season!.id } }),
    staleTime: 15000,
    retry: 1,
  });
  const stats = home.data;
  const { data: order } = useDashboardOrder(season?.id);
  useRealtimeInvalidate(["churches", "people"], [["dashboard"]]);
  const dashboardKey = ["dashboard", season?.id] as const;

  const { data, refetch, isFetching } = useQuery({
    queryKey: dashboardKey,
    enabled: !!season?.id,
    queryFn: async () => {
      if (!season?.id) throw new Error("시즌이 없습니다");
      const { data: churches, error } = await sdb
        .from("churches").select("id, name, denomination, is_checked_in, actual_count").eq("season_id", season.id);
      if (error) throw error;
      const churchIds = (churches ?? []).map((c: any) => c.id);
      if (churchIds.length === 0) {
        const emptyResult = { churches: churches ?? [], people: [] };
        writeCachedData(dashboardKey, emptyResult);
        return emptyResult;
      }
      const people = await fetchAll<any>("people", (q) =>
        q.select("church_id, gender, age_group, lodging").in("church_id", churchIds),
      );
      const result = { churches: churches ?? [], people };
      writeCachedData(dashboardKey, result);
      return result;
    },
    ...resilientQueryCache<any>(dashboardKey),
  });

  const churches = data?.churches ?? [];
  const people = data?.people ?? [];

  const preChurchCount = churches.length;
  const preTotal = people.length;
  const matrix = (lodging: boolean) => {
    const out: Record<string, number> = {};
    for (const c of CAT_COLS) {
      out[c.key] = people.filter(
        (p: any) => p.lodging === lodging && p.gender === c.g && p.age_group === c.a,
      ).length;
    }
    return out;
  };

  const checkedChurches = churches.filter((c: any) => c.is_checked_in);
  const actualChurchCount = checkedChurches.length;
  const actualTotal = checkedChurches.reduce((s: number, c: any) => s + (c.actual_count ?? 0), 0);
  const diffChurch = actualChurchCount - preChurchCount;
  const diffTotal = actualTotal - preTotal;
  const pctChurch = preChurchCount ? (diffChurch / preChurchCount) * 100 : 0;
  const pctTotal = preTotal ? (diffTotal / preTotal) * 100 : 0;

  // 세계로 부서 분류 (registry.tsx의 세계로 필터와 동일 판별: name.includes("세계로"))
  // 시스템 이해: 세계로교회는 하나의 교회이지만, 신청이 부서 단위(중등·고등·3·2·1청년·우남·일반)로 나뉘어
  // 각각 별도 그룹으로 집계된다. 우남은 학교이므로 학년별 반, 교직원, 학부모 등으로 다시 여러 그룹으로
  // 세분화되어 그룹 수가 많게 나온다(예: 우남 8개 그룹). 이는 정상 동작이며 중복이나 오류가 아니다.
  // 따라서 대시보드 카드의 부서/합계 아래에는 "개 그룹"을 표시하고, 진짜 서로 다른 교회들의 합인
  // "외부교회"만 "개 교회"로 남긴다.
  // 세계로 계열은 교단명 칸을 "교육부서명"으로 기입하므로, 대시보드 집계에서만 그렇게 해석한다.
  const SEGUE_DEPTS = [
    { key: "중등부", kw: "중등" },
    { key: "고등부", kw: "고등" },
    { key: "3청년회", kw: "3청년" },
    { key: "2청년회", kw: "2청년" },
    { key: "1청년회", kw: "1청년" },
    { key: "바른청년", kw: "바른청년" },
    { key: "우남 학생", kw: null as string | null },
    { key: "우남 학부모", kw: null as string | null },
    { key: "우남 교직원", kw: null as string | null },
    { key: "일반", kw: null as string | null },
  ] as const;
  const classifySegueDept = (c: any) => {
    const name = `${c.name ?? ""}`;
    const dept = `${c.denomination ?? ""}`;
    const s = `${name} ${dept}`;
    if (name.includes("우남")) {
      if (dept.includes("학부모")) return "우남 학부모";
      if (dept.includes("교직원")) return "우남 교직원";
      return "우남 학생";
    }
    if (s.includes("바른청년")) return "바른청년";
    for (const d of SEGUE_DEPTS) {
      if (d.kw && d.kw !== "바른청년" && s.includes(d.kw)) return d.key;
    }
    return "일반";
  };

  const churchDept = new Map<string, string>();
  const segueChurches: any[] = [];
  const externalChurches: any[] = [];
  for (const c of churches) {
    const isSegue = !!(c.name && c.name.includes("세계로"));
    if (isSegue) {
      const dept = classifySegueDept(c);
      churchDept.set(c.id, dept);
      segueChurches.push({ ...c, __dept: dept });
    } else {
      externalChurches.push(c);
    }
  }
  const deptPeopleCount: Record<string, number> = Object.fromEntries(SEGUE_DEPTS.map((d) => [d.key, 0]));
  const deptChurchCount: Record<string, number> = Object.fromEntries(SEGUE_DEPTS.map((d) => [d.key, 0]));
  for (const c of segueChurches) deptChurchCount[c.__dept] += 1;
  let externalPeople = 0;
  for (const p of people) {
    const dept = churchDept.get(p.church_id);
    if (dept) deptPeopleCount[dept] += 1;
    else externalPeople += 1;
  }
  const segueTotal = Object.values(deptPeopleCount).reduce((a, b) => a + b, 0);
  const grandCheck = segueTotal + externalPeople;

  if (typeof window !== "undefined" && churches.length > 0) {
    // 검증용 로그
    const generalList = segueChurches.filter((c) => c.__dept === "일반").map((c) => `${c.name} (${c.denomination ?? ""})`);
    console.log("[dashboard] 세계로 부서별 집계", SEGUE_DEPTS.map((d) => ({
      부서: d.key, 교회수: deptChurchCount[d.key], 인원: deptPeopleCount[d.key],
    })));
    console.log("[dashboard] 일반으로 분류된 세계로 교회", generalList);
    console.log("[dashboard] 총합 대조", { 세계로합계: segueTotal, 외부: externalPeople, 총합: grandCheck, 전체사전접수: preTotal, 일치: grandCheck === preTotal });
  }

  if (!season) {
    return (
      <AppShell>
        <div className="rounded-lg border border-amber-400/40 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
          {isLoading || isError
            ? "백엔드 연결을 복구하는 중입니다. 새로고침하지 말고 잠시 기다려 주세요."
            : "설정에서 시즌을 먼저 생성하세요."}
        </div>
      </AppShell>
    );
  }

  const sections: Record<"pre" | "segue" | "actual", React.ReactNode> = {
    pre: (
      <section key="pre">
        <h2 className="lumina-section-title font-semibold mb-5">사전접수 현황</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-6">
          <Kpi label="접수 교회" value={preChurchCount} unit="교회" />
          <Kpi label="전체 사전접수" value={preTotal} unit="명" />
          <Kpi label="숙박 인원" value={people.filter((p: any) => p.lodging).length} unit="명" />
          <Kpi label="비숙박 인원" value={people.filter((p: any) => !p.lodging).length} unit="명" />
        </div>
        <div className="lumina-glass p-2 sm:p-3">
          <div className="overflow-x-auto rounded-[1.15rem]">
            <table className="w-full min-w-[520px] tabular-nums border-separate border-spacing-0 whitespace-nowrap">
              <thead style={{ background: "var(--lumina-surface-high)" }}>
                <tr className="lumina-muted">
                  <th className="text-center px-3 sm:px-5 py-3 sm:py-4 w-24 sm:w-32 text-[13px] sm:text-base font-semibold">구분</th>
                  {CAT_COLS.map((c) => (
                    <th key={c.key} className="text-center px-2 sm:px-5 py-3 sm:py-4 text-[13px] sm:text-base font-semibold">{c.label}</th>
                  ))}
                  <th className="text-center px-2 sm:px-5 py-3 sm:py-4 lumina-sum-cell text-[13px] sm:text-base font-semibold">합계</th>
                </tr>
              </thead>
              <tbody>
                {CAT_ROWS.map((r, idx) => {
                  const m = matrix(r.lodging);
                  const sum = Object.values(m).reduce((a, b) => a + b, 0);
                  const topBorder = idx === 0 ? "none" : "1px solid var(--lumina-border)";
                  return (
                    <tr key={r.key}>
                      <td className="text-center px-3 sm:px-5 py-4 sm:py-6 text-base sm:text-[21px] font-semibold" style={{ borderTop: topBorder }}>{r.label}</td>
                      {CAT_COLS.map((c) => (
                        <td key={c.key} className="text-center px-2 sm:px-5 py-4 sm:py-6 text-base sm:text-[21px] font-semibold tabular-nums" style={{ borderTop: topBorder }}>{num(m[c.key])}</td>
                      ))}
                      <td className="text-center px-2 sm:px-5 py-4 sm:py-6 lumina-sum-cell text-base sm:text-[21px] font-bold tabular-nums" style={{ borderTop: topBorder }}>
                        {num(sum)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    ),
    segue: (
      <section key="segue">
        <h2 className="lumina-section-title font-semibold mb-5">세계로교회 · 외부교회 집계</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-4">
          {SEGUE_DEPTS.map((d) => (
            <MiniStat
              key={d.key}
              label={`세계로 ${d.key}`}
              value={deptPeopleCount[d.key]}
              sub={`${deptChurchCount[d.key]}개 그룹`}
            />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <MiniStat label="세계로 합계" value={segueTotal} sub={`${segueChurches.length}개 그룹`} strong />
          <MiniStat label="외부교회" value={externalPeople} sub={`${externalChurches.length}개 교회`} strong />
          <MiniStat
            label="합계 대조"
            value={grandCheck}
            sub={grandCheck === preTotal ? "전체와 일치" : `전체 ${preTotal}명과 불일치`}
            strong
          />
        </div>
      </section>
    ),
    actual: (
      <section key="actual">
        <h2 className="lumina-section-title font-semibold mb-5">실접수 현황</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
          <CompareCard label="실접수 교회" actual={actualChurchCount} pre={preChurchCount} diff={diffChurch} pct={pctChurch} unit="교회" />
          <CompareCard label="실접수 총인원" actual={actualTotal} pre={preTotal} diff={diffTotal} pct={pctTotal} unit="명" />
        </div>
      </section>
    ),
  };
  const activeOrder = order ?? DEFAULT_DASHBOARD_ORDER;

  return (
    <AppShell>
      <style>{`
        .lumina-section-title { font-size: 20px; letter-spacing: -0.01em; }
        @media (min-width: 640px) { .lumina-section-title { font-size: 24px; } }
        .lumina-kpi-num { font-size: 36px; }
        @media (min-width: 640px) { .lumina-kpi-num { font-size: 52px; } }
        .lumina-compare-num { font-size: 40px; }
        @media (min-width: 640px) { .lumina-compare-num { font-size: 56px; } }
        .lumina-title { font-size: 28px; }
        @media (min-width: 640px) { .lumina-title { font-size: 40px; } }
        .lumina-subtitle { font-size: 16px; }
        @media (min-width: 640px) { .lumina-subtitle { font-size: 22px; } }
      `}</style>
      <div className="lumina-scope -mx-6 -my-6 min-h-[calc(100vh-130px)]">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-10 py-8 sm:py-12 space-y-8 sm:space-y-12">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="lumina-title font-bold" style={{ fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.1 }}>
                대시보드
              </h1>
              <p className="lumina-muted lumina-subtitle mt-2" style={{ fontWeight: 600, letterSpacing: "-0.01em" }}>
                {season.name} 현황
              </p>
            </div>
            <Button variant="outline" onClick={() => { void refetch(); if (showHomepage) void home.refetch(); }} disabled={isFetching || home.isFetching}>
              <RefreshCw className={`h-4 w-4 mr-1 ${isFetching || home.isFetching ? "animate-spin" : ""}`} />
              새로고침
            </Button>
          </header>
          {showHomepage && (
            <section>
              <h2 className="lumina-section-title font-semibold mb-5">홈페이지 접수 현황</h2>
              {stats && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                  {([
                    ["전체 접수", stats.people, stats.churches],
                    ["숙박 인원", stats.lodging, stats.lodgingChurches],
                    ["비숙박 인원", stats.nonLodging, stats.nonLodgingChurches],
                  ] as const).map(([label, people, churches], i) => (
                    <Kpi
                      key={label}
                      label={label}
                      value={i > 0 && stats.unclassified > 0 ? null : people}
                      unit="명"
                      accent={i === 0}
                      detail={i > 0 && stats.unclassified > 0 ? undefined : `${num(churches)}개 교회`}
                    />
                  ))}
                  <KpiCard>
                    <div className="grid h-full grid-cols-2 gap-2 sm:gap-3">
                      {[stats.external, stats.segye].map((value, i) => (
                        <div key={i} className="min-w-0 [container-type:inline-size]">
                          <div className="lumina-muted text-xs sm:text-sm font-medium">{i ? "세계로" : "세계로 제외"}</div>
                          <div className="mt-2 sm:mt-3 flex items-baseline gap-0.5 whitespace-nowrap">
                            <strong
                              className={`leading-none tracking-tight tabular-nums ${i ? "text-[#59850e] dark:text-[#bef264]" : "lumina-accent"}`}
                              style={{ fontSize: `clamp(15px, ${Math.min(47, 141 / String(num(value)).length)}cqi, 52px)` }}
                            >{num(value)}</strong>
                            <span className="lumina-muted text-xs font-medium">명</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </KpiCard>
                </div>
              )}
              <p className="lumina-muted mt-3 text-sm" role="status">
                {home.isError ? "홈페이지 접수 현황을 갱신하지 못했습니다. 새로고침해 주세요." : stats ? "취소 제외 · 같은 교회는 전체에서 한 번, 숙박 유형별로 각각 집계" : "집계 중…"}
              </p>
            </section>
          )}
          {activeOrder.map((k) => sections[k])}
          <RegionChurchMap />
        </div>
      </div>
    </AppShell>
  );
}

function KpiCard({ children }: { children: React.ReactNode }) {
  return <div className="lumina-glass p-4 sm:p-7 overflow-hidden">{children}</div>;
}

function Kpi({ label, value, unit, accent, detail }: {
  label: string; value: number | null; unit: string; accent?: boolean; detail?: string;
}) {
  return (
    <KpiCard>
      <div className="flex items-baseline justify-between gap-1">
        <div className="text-xs sm:text-sm lumina-muted font-medium truncate">{label}</div>
        {detail && <span className="lumina-muted shrink-0 whitespace-nowrap text-[10px] sm:text-xs">{detail}</span>}
      </div>
      <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5 sm:gap-2 flex-nowrap min-w-0">
        {value === null ? <span className="lumina-kpi-num leading-none"><span className="text-base font-semibold">집계 중</span></span> : <>
          <span
            className={`${accent ? "lumina-accent" : "lumina-num"} lumina-kpi-num whitespace-nowrap`}
            style={{ fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}
          >
            {num(value)}
          </span>
          <span className="lumina-muted whitespace-nowrap shrink-0" style={{ fontSize: "14px" }}>{unit}</span>
        </>}
      </div>
    </KpiCard>
  );
}

function MiniStat({ label, value, sub, strong }: { label: string; value: number; sub?: string; strong?: boolean }) {
  return (
    <div className="lumina-glass p-4 sm:p-5 overflow-hidden">
      <div className="text-xs sm:text-sm lumina-muted font-medium truncate">{label}</div>
      <div className="mt-2 flex items-baseline gap-1.5 sm:gap-2 flex-nowrap min-w-0">
        <span
          className="lumina-num whitespace-nowrap"
          style={{ fontSize: strong ? "clamp(24px, 6vw, 36px)" : "clamp(22px, 5vw, 30px)", fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}
        >
          {num(value)}
        </span>
        <span className="lumina-muted whitespace-nowrap shrink-0" style={{ fontSize: "13px" }}>명</span>
      </div>
      {sub && <div className="mt-2 text-[11px] sm:text-xs lumina-muted truncate">{sub}</div>}
    </div>
  );
}

function CompareCard({ label, actual, pre, diff, pct, unit }: any) {
  const Icon = diff > 0 ? ArrowUp : diff < 0 ? ArrowDown : Minus;
  const trend =
    diff > 0
      ? { color: "#ffffff", bg: "#0d8a5a" }
      : diff < 0
        ? { color: "#ffffff", bg: "#ba1a1a" }
        : { color: "var(--lumina-fg-muted)", bg: "var(--lumina-surface-high)" };
  return (
    <div className="lumina-glass p-4 sm:p-7 overflow-hidden">
      <div className="text-xs sm:text-sm lumina-muted font-medium truncate">{label}</div>
      <div className="mt-2 sm:mt-3 flex items-baseline gap-2 sm:gap-3 flex-wrap min-w-0">
        <span
          className="lumina-num lumina-compare-num whitespace-nowrap"
          style={{ fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}
        >
          {num(actual)}
        </span>
        <span className="lumina-muted whitespace-nowrap shrink-0" style={{ fontSize: "14px" }}>{unit}</span>
        <span className="text-xs sm:text-sm lumina-muted ml-auto whitespace-nowrap">사전 {num(pre)}{unit}</span>
      </div>
      <div
        className="mt-4 sm:mt-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs sm:text-sm font-semibold whitespace-nowrap"
        style={{ color: trend.color, background: trend.bg }}
      >
        <Icon className="h-4 w-4" style={{ color: trend.color }} />
        {diff > 0 ? "+" : ""}{num(diff)} {unit} ({pct >= 0 ? "+" : ""}{pct.toFixed(1)}%)
      </div>
    </div>
  );
}
