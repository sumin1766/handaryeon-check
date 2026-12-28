import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ClipboardList,
  CheckSquare,
  UserPlus,
  Building2,
  Tag,
  Bath,
  ReceiptText,
  Settings,
  AlertCircle,
  Lock,
  Sun,
  Moon,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  QrCode,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useActiveSeason, useBackendKeepalive, type Season } from "@/lib/use-active-season";
import { isTestSeasonName } from "@/lib/test-season";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { PasswordGate } from "@/components/password-gate";
import { useAuthRole, clearAuthSession, type AuthRole } from "@/lib/use-auth-role";
import { useTheme } from "@/lib/use-theme";
import { setReadOnlyMode } from "@/lib/read-only";
import { useNavMenuConfig, applyKnownNavConfig } from "@/lib/nav-menu-config";
import { useGlobalRealtime } from "@/lib/use-realtime";
import logoAsset from "@/assets/handaryeon-symbol.png.asset.json";
import { useWebMCP } from "use-webmcp-tool";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

type RoleSet = readonly AuthRole[];
const ALL: RoleSet = ["admin", "staff", "user"];
const STAFF: RoleSet = ["admin", "staff"];
const ADMIN: RoleSet = ["admin"];

const TABS = [
  { to: "/", label: "대시보드", icon: LayoutDashboard, allowEnded: true, roles: ALL },
  { to: "/pre-registration", label: "사전접수", icon: ClipboardList, roles: STAFF },
  { to: "/pre-registration-admin", label: "사전접수 관리", icon: ClipboardList, roles: STAFF },
  { to: "/homepage-orders", label: "홈페이지 신청 관리", icon: ReceiptText, roles: STAFF },
  { to: "/intake-sheet", label: "접수시트", icon: CheckSquare, roles: ALL },
  { to: "/registry", label: "접수 명단", icon: Users, roles: STAFF },
  { to: "/onsite", label: "현장접수", icon: UserPlus, roles: ALL },
  { to: "/qr-checkin", label: "QR 체크인", icon: QrCode, roles: STAFF },
  { to: "/lodgings", label: "숙소배치", icon: Building2, roles: STAFF },
  { to: "/places", label: "장소배치", icon: Building2, roles: STAFF },
  { to: "/nametags", label: "이름표 출력", icon: Tag, roles: STAFF },
  { to: "/rosters", label: "명단 수정", icon: ClipboardList, roles: STAFF },
  { to: "/bath-coupons", label: "목욕쿠폰", icon: Bath, roles: STAFF },
  { to: "/receipt", label: "영수증", icon: ReceiptText, roles: STAFF },
  { to: "/apply-form", label: "사전접수 폼", icon: ClipboardList, roles: STAFF },
  { to: "/settings", label: "설정", icon: Settings, allowEnded: true, roles: ADMIN },
] as const;

/** Map of route path → allowed roles. Used by per-route guards. */
export const PAGE_ACCESS: Record<string, RoleSet> = Object.fromEntries(
  [...TABS.map((t) => [t.to, t.roles]), ["/notification-history", ADMIN]],
);

export function roleAllowed(role: AuthRole | null, path: string): boolean {
  if (!role) return false;
  const allowed = PAGE_ACCESS[path] ?? ALL;
  return allowed.includes(role);
}

/**
 * AppShell is now a thin pass-through kept for backwards compatibility with
 * existing route files. The real chrome (header, tabs) lives in AppLayout
 * mounted once at the root, so it survives route navigations and the
 * sliding tab indicator can animate smoothly between any tabs.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** 로그인/비밀번호 없이 접근하는 공개 경로 (사전접수 폼 등) */
const PUBLIC_PATHS = ["/apply", "/guide", "/agent-login", "/.lovable/oauth/consent"];

export function AppLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isPublic) return <>{children}</>;
  return (
    <PasswordGate>
      <AppLayoutInner>{children}</AppLayoutInner>
    </PasswordGate>
  );
}

function AppLayoutInner({ children }: { children: ReactNode }) {
  const {
    season,
    isEnded: seasonEnded,
    isSuccess,
    isError,
    refetch,
    all: allSeasons,
    activeSeason,
    isViewingPast,
    selectSeason,
    clearSelection,
  } = useActiveSeason();
  const { failing, failures } = useBackendKeepalive();
  const backendDown = failing || (isError && !season);
  // 모든 탭이 같은 전역 갱신 신호를 구독한다(데이터 변경 → 즉시 최신화).
  useGlobalRealtime();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const queryClient = useQueryClient();
  const role = useAuthRole();
  const [theme, setTheme] = useTheme();
  const isAdmin = role === "admin";
  const { data: navCfg, loading: navLoading, isError: navError } = useNavMenuConfig(season?.id);
  const roleTabs = TABS.filter((t) => role !== null && (t.roles as readonly AuthRole[]).includes(role));
  const visibleTabs = applyKnownNavConfig(roleTabs, navCfg);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // While the full admin browses a finished season (the active one after it
  // ends, or an explicitly selected past season), keep every tab reachable but
  // read-only. Locking for staff/general users is unchanged.
  const isEnded = seasonEnded && !isAdmin;
  const readOnly = isAdmin && (seasonEnded || isViewingPast);
  useWebMCP({
    name: "read_camp_navigation",
    description: "현재 사용자가 접근할 수 있는 캠프 메뉴와 표시 중인 시즌을 확인합니다.",
    enabled: role !== null,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () => runWebMCPTool("read_camp_navigation", () => `${season?.name ?? "시즌 조회 중"} · ${visibleTabs.map((tab) => tab.label).join(" · ")}`),
  });
  useWebMCP({
    name: "open_camp_menu",
    description: "현재 화면에 표시되는 메뉴로 이동합니다. 데이터는 수정하지 않습니다.",
    enabled: role !== null,
    inputSchema: { type: "object", properties: { menu: { type: "string", description: "표시된 메뉴의 정확한 이름" } }, required: ["menu"] },
    execute: ({ menu }: { menu: string }) => runWebMCPTool("open_camp_menu", async () => {
      if (typeof menu !== "string") throw new Error("메뉴 이름이 필요합니다.");
      const matches = visibleTabs.filter((tab) => tab.label === menu);
      const tab = matches[0];
      if (matches.length !== 1 || !tab || (isEnded && !("allowEnded" in tab && tab.allowEnded))) throw new Error("접근 가능한 메뉴가 아닙니다.");
      await router.navigate({ to: tab.to });
      return `${menu} 화면으로 이동했습니다.`;
    }),
  });

  useEffect(() => {
    setReadOnlyMode(readOnly);
  }, [readOnly]);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Role-based URL guard: redirect to dashboard if user opens a forbidden path.
  useEffect(() => {
    if (role && pathname !== "/" && !roleAllowed(role, pathname)) {
      router.navigate({ to: "/" });
    }
  }, [role, pathname, router]);

  return (
    <div className="min-h-screen text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/40 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-6 py-3">
          <Link
            to="/"
            className="group flex items-center gap-3 rounded-xl px-1.5 py-1 -ml-1.5 transition-colors hover:bg-muted/60"
            aria-label="대시보드로 이동"
          >
            <img
              src={logoAsset.url}
              alt="한국다음세대훈련원"
              className="h-12 w-12 object-contain"
            />
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground group-hover:text-foreground/80">
                한다련 캠프 접수 관리
              </div>
              <div className="text-sm font-semibold leading-tight">
                {season ? season.name : backendDown ? "연결 복구 중" : "시즌 미설정"}
              </div>
            </div>
          </Link>
          <div className="flex items-center gap-2 text-xs">
            {isAdmin && allSeasons.length > 0 && (
              <SeasonSelect
                season={season}
                activeSeasonId={activeSeason?.id ?? null}
                allSeasons={allSeasons}
                onSelect={(id) => {
                  if (!id || id === activeSeason?.id) clearSelection();
                  else selectSeason(id);
                }}
              />
            )}

            {isTestSeasonName(season?.name) && (
              <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                [테스트]
              </span>
            )}
            {season && (
              <div className="hidden md:flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1.5 tabular-nums">
                <span className="text-muted-foreground">접수기간</span>
                <span className="font-medium">
                  {formatDate(season.start_date)} ~ {formatDate(season.end_date)}
                </span>
                {isEnded && (
                  <span className="ml-2 rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                    종료됨
                  </span>
                )}
              </div>
            )}
            <span className="hidden sm:inline rounded-full border bg-muted/40 px-2.5 py-1 text-[11px] font-medium">
              {role === "admin" ? "전체관리자" : role === "staff" ? "접수담당자" : "일반 사용자"}
            </span>
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground hover:bg-muted/60"
              title={theme === "dark" ? "라이트 모드" : "다크 모드"}
              aria-label="테마 전환"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void clearAuthSession(queryClient)}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60"
              title="다시 잠금"
            >
              <Lock className="h-3 w-3" />
              잠금
            </Button>
          </div>
        </div>
        {navLoading && season && <p className="mx-auto max-w-[1600px] px-6 py-1 text-xs text-muted-foreground" role="status">메뉴 설정 확인 중…</p>}
        {navError && <p className="mx-auto max-w-[1600px] px-6 py-1 text-xs text-muted-foreground" role="alert">{navCfg ? "메뉴 설정 최신화 지연 · 마지막 설정 표시 중" : "메뉴 설정을 불러오지 못했습니다"}</p>}
        <div className="mx-auto hidden max-w-[1600px] px-6 lg:block">
          <SlidingTabs tabs={visibleTabs} pathname={pathname} isEnded={isEnded} />
        </div>
        <MobileArrowNav
          tabs={visibleTabs}
          pathname={pathname}
          isEnded={isEnded}
          open={mobileMenuOpen}
          setOpen={setMobileMenuOpen}
        />
      </header>

      {readOnly && season && (
        <div className="mx-auto max-w-[1600px] px-6 pt-6">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-sky-400/40 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:bg-sky-900/20 dark:text-sky-100">
            <AlertCircle className="h-4 w-4" />
            <div className="flex-1 min-w-[200px]">
              <span className="font-semibold">조회 전용 — 지난 시즌</span>
              <span className="ml-2 text-xs">
                「{season.name}」은 종료된 시즌이라 보기만 가능합니다. 등록·수정·삭제는 현재
                시즌으로 돌아온 뒤에 하세요.
              </span>
            </div>
            {isViewingPast && (
              <button
                type="button"
                onClick={() => clearSelection()}
                className="rounded-md border border-sky-400/50 bg-white/60 px-2.5 py-1 text-xs font-medium hover:bg-white dark:bg-transparent dark:hover:bg-sky-900/30"
              >
                현재 시즌으로 돌아가기
              </button>
            )}
          </div>
        </div>
      )}

      {backendDown ? (
        <div className="mx-auto max-w-[1600px] px-6 pt-6">
          <div className="flex items-start gap-3 rounded-lg border border-amber-400/40 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
            <AlertCircle className="h-4 w-4 mt-0.5 animate-pulse" />
            <div className="flex-1">
              <div className="font-semibold">백엔드 재연결 중…</div>
              <div className="text-xs mt-0.5">
                응답 지연 중에도 마지막으로 불러온 화면 데이터는 유지됩니다
                {failures > 0 ? ` (${failures}회 감지)` : ""}. 새로고침하지 말고 그대로 두세요.
              </div>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-md border border-amber-400/50 bg-white/60 px-2.5 py-1 text-xs font-medium hover:bg-white dark:bg-transparent dark:hover:bg-amber-900/30"
            >
              즉시 재시도
            </button>
          </div>
        </div>
      ) : isSuccess && !season ? (
        <div className="mx-auto max-w-[1600px] px-6 pt-6">
          <div className="flex items-start gap-3 rounded-lg border border-amber-400/40 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
            <AlertCircle className="h-4 w-4 mt-0.5" />
            <div>
              <div className="font-semibold">활성 시즌이 없습니다.</div>
              <div className="text-xs mt-0.5">
                <Link to="/settings" className="underline">
                  설정
                </Link>
                에서 시즌을 먼저 생성하세요.
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-[1600px] px-6 py-6">{children}</main>
    </div>
  );
}

/**
 * 시즌 선택 드롭다운.
 *
 * 네이티브 select는 목록에서 가장 긴 옵션에 맞춰 폭이 정해지기 때문에,
 * 선택한 시즌 이름이 짧아도 버튼에 큰 빈 공간이 남는다. 현재 선택된 라벨을
 * 숨겨 둔 요소로 먼저 그려 폭을 만들고, select를 그 위에 절대 위치로 덮어써
 * 내용 기반 가변폭으로 만든다. 최대 폭을 넘으면 말줄임 처리한다.
 */
function SeasonSelect({
  season,
  activeSeasonId,
  allSeasons,
  onSelect,
}: {
  season: Season | null | undefined;
  activeSeasonId: string | null;
  allSeasons: Season[];
  onSelect: (id: string) => void;
}) {
  const label = season
    ? `${isTestSeasonName(season.name) ? "[테스트] " : ""}${season.name}${season.id === activeSeasonId ? " (현재)" : ""}`
    : "시즌 미설정";
  const isTest = isTestSeasonName(season?.name);
  return (
    <span
      className={cn(
        "relative inline-block max-w-[min(13rem,45vw)] align-middle",
        isTest && "text-destructive",
      )}
    >
      {/* 선택된 라벨이 버튼 폭을 결정한다. 최대 폭을 넘으면 말줄임 처리한다. */}
      <span
        aria-hidden
        className="pointer-events-none relative z-10 block truncate border border-transparent px-2.5 py-1 pr-7 text-[11px] font-medium"
      >
        {label}
      </span>
      {/* select는 배경·테두리·드롭다운 기능만 담당하고 글자는 숨긴다(말줄임은 라벨이 담당). */}
      <select
        value={season?.id ?? ""}
        onChange={(e) => onSelect(e.target.value)}
        className={cn(
          "absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full border border-border px-2.5 text-[11px] font-medium text-transparent",
          isTest ? "border-destructive bg-destructive/10" : "bg-muted/40",
        )}
        title="조회할 시즌 선택"
        aria-label="조회할 시즌 선택"
      >

        {allSeasons
          .filter((s) => !isTestSeasonName(s.name))
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.id === activeSeasonId ? " (현재)" : ""}
            </option>
          ))}
        {allSeasons.some((s) => isTestSeasonName(s.name)) && (
          <optgroup label="── 테스트 전용 ──">
            {allSeasons
              .filter((s) => isTestSeasonName(s.name))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  [테스트] {s.name}
                  {s.id === activeSeasonId ? " (현재)" : ""}
                </option>
              ))}
          </optgroup>
        )}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 z-10 h-3 w-3 -translate-y-1/2 opacity-60" />
    </span>

  );
}

function SlidingTabs({

  tabs,
  pathname,
  isEnded,
}: {
  tabs: ReadonlyArray<(typeof TABS)[number]>;
  pathname: string;
  isEnded: boolean;
}) {
  const containerRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [indicator, setIndicator] = useState<{ left: number; top: number; width: number } | null>(
    null,
  );

  const activeIndex = tabs.findIndex((t) => t.to === pathname);

  useLayoutEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const el = itemRefs.current[activeIndex];
      if (!container || !el) return;
      const left = el.offsetLeft;
      const width = el.offsetWidth;
      // 탭이 두 줄로 내려가도 밑줄이 해당 줄 아래에 붙도록 세로 위치까지 측정한다.
      const top = el.offsetTop + el.offsetHeight - 2;
      setIndicator((prev) =>
        prev && prev.left === left && prev.width === width && prev.top === top
          ? prev
          : { left, top, width },
      );
    };
    measure();
    const fonts = (document as any).fonts;
    if (fonts?.ready) fonts.ready.then(measure).catch(() => {});
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [activeIndex, tabs.length]);

  return (
    <nav className="relative">
      <ul
        ref={containerRef}
        className="relative flex flex-wrap items-stretch gap-y-0"
      >
        {tabs.map((t, i) => {
          const Icon = t.icon;
          const isActive = pathname === t.to;
          const disabled = isEnded && !("allowEnded" in t && t.allowEnded);
          return (
            <li
              key={t.to}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              className="flex-1 basis-[9.5rem] min-w-[9.5rem]"
            >
              <Link
                to={t.to}
                disabled={disabled}
                aria-disabled={disabled}
                onClick={(e) => disabled && e.preventDefault()}
                className={cn(
                  "flex h-full w-full items-center justify-center gap-2 whitespace-nowrap px-3 py-4 text-base font-medium transition-[color,background-color] duration-200 ease-out hover:bg-foreground/[0.04]",
                  isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  disabled && "cursor-not-allowed opacity-40 hover:text-muted-foreground hover:bg-transparent",
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {t.label}
              </Link>
            </li>
          );
        })}
        {indicator && (
          <span
            className="tab-indicator"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: indicator.width,
              top: indicator.top,
              bottom: "auto",
            }}
          />
        )}
      </ul>
    </nav>
  );
}

export function GenderBadge({ gender }: { gender: string | null }) {
  if (gender === "M")
    return (
      <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold"
        style={{ background: "var(--gender-male-bg)", color: "var(--gender-male-fg)" }}>
        남
      </span>
    );
  if (gender === "F")
    return (
      <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold"
        style={{ background: "var(--gender-female-bg)", color: "var(--gender-female-fg)" }}>
        여
      </span>
    );
  return (
    <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
      미지정
    </span>
  );
}

function MobileArrowNav({
  tabs,
  pathname,
  isEnded,
  open,
  setOpen,
}: {
  tabs: ReadonlyArray<(typeof TABS)[number]>;
  pathname: string;
  isEnded: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const router = useRouter();
  const idx = tabs.findIndex((t) => t.to === pathname);
  const current = idx >= 0 ? tabs[idx] : tabs[0];
  const prev = idx > 0 ? tabs[idx - 1] : null;
  const next = idx >= 0 && idx < tabs.length - 1 ? tabs[idx + 1] : null;
  const CurrentIcon = current?.icon;

  const isDisabled = (t: (typeof TABS)[number] | null) =>
    !t || (isEnded && !("allowEnded" in t && t.allowEnded));

  const go = (t: (typeof TABS)[number] | null) => {
    if (!t || isDisabled(t)) return;
    router.navigate({ to: t.to });
  };

  return (
    <div className="lg:hidden border-t border-border/40">
      <div className="mx-auto max-w-[1600px] px-3 py-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => go(prev)}
          disabled={isDisabled(prev)}
          aria-label="이전 메뉴"
          className={cn(
            "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border",
            isDisabled(prev)
              ? "opacity-30 cursor-not-allowed text-muted-foreground"
              : "text-foreground hover:bg-muted/60",
          )}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full border bg-muted/40 px-4 py-2 text-base font-semibold text-foreground hover:bg-muted/60"
        >
          {CurrentIcon && <CurrentIcon className="h-4 w-4 shrink-0" />}
          <span className="truncate">{current?.label ?? "메뉴"}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 transition-transform duration-200",
              open && "rotate-180",
            )}
          />
        </button>
        <button
          type="button"
          onClick={() => go(next)}
          disabled={isDisabled(next)}
          aria-label="다음 메뉴"
          className={cn(
            "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border",
            isDisabled(next)
              ? "opacity-30 cursor-not-allowed text-muted-foreground"
              : "text-foreground hover:bg-muted/60",
          )}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <div
        className={cn(
          "grid overflow-hidden border-t border-border/40 bg-background/95 backdrop-blur-xl transition-[grid-template-rows] duration-300 ease-out",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <ul className="mx-auto max-w-[1600px] px-3 py-2 flex flex-col gap-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const isActive = pathname === t.to;
              const disabled = isEnded && !("allowEnded" in t && t.allowEnded);
              return (
                <li key={t.to}>
                  <Link
                    to={t.to}
                    disabled={disabled}
                    aria-disabled={disabled}
                    onClick={(e) => {
                      if (disabled) {
                        e.preventDefault();
                        return;
                      }
                      setOpen(false);
                    }}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-4 py-3 text-base font-medium transition-colors",
                      isActive
                        ? "bg-foreground/10 text-foreground"
                        : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
                      disabled &&
                        "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-muted-foreground",
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
