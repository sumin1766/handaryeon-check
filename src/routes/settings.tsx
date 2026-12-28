import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { RegionStatsTable, RegionStatsSummary } from "@/components/region-stats-table";
import { MapPinned, Smartphone } from "lucide-react";
import { useActiveSeason, useSeasons } from "@/lib/use-active-season";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sdb } from "@/lib/secure-db";
import { getOcrStatusFn, updateOcrConfigFn, updateOcrBackupKeyFn } from "@/lib/auth.functions";
import { useServerFn } from "@tanstack/react-start";
import { getApplyFormNotices, saveApplyFormNotices, getApplyFormBlock, saveApplyFormBlock } from "@/lib/apply-form-notices.functions";
import { DEFAULT_APPLY_BLOCK_MESSAGE } from "@/lib/test-season";
import { getSessionPassword } from "@/lib/session-password";
import { fetchAll } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { isTestSeasonName } from "@/lib/test-season";
import { DEFAULT_LODGINGS } from "@/lib/default-lodgings";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sortLodgings } from "@/lib/lodging-sort";
import {
  useReceiptLayout, useSaveReceiptLayout, DEFAULT_LAYOUT, RECEIPT_ELEMENTS,
  type ReceiptLayout,
} from "@/lib/receipt-layout";
import { ReceiptLayoutEditor, type ReceiptData, type ReceiptMode } from "@/components/receipt-document";
import { toast } from "sonner";
import { Plus, Star, Calendar, Building2, Bath, Maximize2, Trash2, FileText, Lock, ScanText, CheckCircle2, XCircle, Loader2, LayoutDashboard, ChevronUp, ChevronDown, Menu as MenuIcon, Eye, EyeOff, Save, ExternalLink, GripVertical } from "lucide-react";
import {
  useDashboardOrder, useSaveDashboardOrder, DEFAULT_DASHBOARD_ORDER,
  DASHBOARD_SECTION_LABEL, type DashboardSectionKey,
} from "@/lib/dashboard-order";
import {
  useNavMenuConfig, useSaveNavMenuConfig,
  DEFAULT_NAV_ORDER, NAV_PROTECTED_PATHS,
  type NavMenuConfig,
} from "@/lib/nav-menu-config";
import { PAGE_ACCESS } from "@/components/app-shell";
import { useRealtimeInvalidate } from "@/lib/use-realtime";
import { krw } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthRole } from "@/lib/use-auth-role";
import {
  MEMBER_CATEGORIES,
  CATEGORY_LABELS,
  defaultCategoryFee,
  type AnyMemberCategory,
} from "@/lib/member-categories";
import {
  useSettingsCardOrder, useSaveSettingsCardOrder, DEFAULT_SETTINGS_CARD_ORDER,
} from "@/lib/settings-card-order";
import { useChangePasswords } from "@/lib/auth-config";
import {
  useFeeConfig, useSaveFeeConfig,
  DEFAULT_PRE_REG_FEE, DEFAULT_SEGUE_MEMBER_FEE, DEFAULT_APPLY_NOTICES,
  type FeeConfig,
} from "@/lib/pre-registration-config";
import { RotateCcw, ArchiveRestore } from "lucide-react";
import { TrashDeleteSection, TrashRestoreSection, TrashRestoreSummary } from "@/components/registration-trash-panel";
import { SeasonImportButton } from "@/components/season-import-dialog";
import { SeasonResetSection, SeasonResetSummary } from "@/components/season-reset-panel";
import { GuideSettings } from "@/components/guide-settings";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [
    { title: "설정 — 한다련 캠프" },
    { name: "description", content: "한다련 캠프 설정과 활성 시즌의 시도·시군구별 교회 집계 및 PDF·PNG 내보내기." },
    { property: "og:title", content: "설정 — 한다련 캠프" },
    { property: "og:description", content: "시즌 설정과 지역별 교회 집계표를 확인합니다." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SettingsPage,
});

function SettingsPage() {
  const role = useAuthRole();
  if (role && role !== "admin") {
    return (
      <AppShell>
        <div className="max-w-md mx-auto mt-16">
          <Card className="p-6 text-center">
            <Lock className="h-8 w-8 mx-auto text-muted-foreground" />
            <h1 className="mt-3 text-lg font-semibold">접근 권한 없음</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              설정 페이지는 전체관리자만 접근할 수 있습니다.
            </p>
          </Card>
        </div>
      </AppShell>
    );
  }
  return <SettingsContent isAdmin={role === "admin"} />;
}

function SettingsContent({ isAdmin }: { isAdmin: boolean }) {
  const { season } = useActiveSeason();
  const { data: savedOrder } = useSettingsCardOrder(season?.id);
  const saveOrder = useSaveSettingsCardOrder(season?.id);
  const [order, setOrder] = useState<string[]>(DEFAULT_SETTINGS_CARD_ORDER);
  const [editMode, setEditMode] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const savedKey = JSON.stringify(savedOrder ?? DEFAULT_SETTINGS_CARD_ORDER);
  useEffect(() => {
    if (savedOrder) setOrder(savedOrder);
  }, [savedKey]);

  const CARDS: Record<string, ReactNode> = {
    "apply-form": (
      <SettingsCard
        icon={<ExternalLink className="h-5 w-5" />}
        title="사전접수 폼 관리"
        summary={<ApplyFormSummary />}
      >
        <ApplyFormSection />
      </SettingsCard>
    ),
    "region-stats": (
      <SettingsCard icon={<MapPinned className="h-5 w-5" />} title="지역별 교회 집계" summary={<RegionStatsSummary />}>
        <RegionStatsTable />
      </SettingsCard>
    ),
    seasons: (
      <SettingsCard icon={<Calendar className="h-5 w-5" />} title="시즌 관리" summary={<SeasonsSummary />}>
        <SeasonsSection />
      </SettingsCard>
    ),
    lodgings: (
      <SettingsCard icon={<Building2 className="h-5 w-5" />} title="숙소 설정" summary={<LodgingsSummary />}>
        <LodgingsSection />
      </SettingsCard>
    ),
    places: (
      <SettingsCard icon={<Building2 className="h-5 w-5" />} title="장소 설정" summary={<PlacesSummary />}>
        <PlacesSection />
      </SettingsCard>
    ),
    "bath-price": (
      <SettingsCard icon={<Bath className="h-5 w-5" />} title="목욕쿠폰 단가" summary={<BathPriceSummary />}>
        <BathPriceSection />
      </SettingsCard>
    ),
    "mobile-app": (
      <SettingsCard icon={<Smartphone className="h-5 w-5" />} title="스태프 앱" summary={<MobileAppSummary />}>
        <MobileAppSection />
      </SettingsCard>
    ),
    fee: (
      <SettingsCard icon={<Bath className="h-5 w-5" />} title="회비 관리" summary={<FeeSummary />}>
        <FeeSection />
      </SettingsCard>
    ),
    receipt: (
      <SettingsCard icon={<FileText className="h-5 w-5" />} title="영수증 서식 설정" summary={<ReceiptLayoutSummary />}>
        <ReceiptLayoutSection />
      </SettingsCard>
    ),
    password: (
      <SettingsCard icon={<Lock className="h-5 w-5" />} title="비밀번호 변경" summary={<PasswordSummary />}>
        <PasswordSection />
      </SettingsCard>
    ),
    ocr: (
      <SettingsCard icon={<ScanText className="h-5 w-5" />} title="OCR / API 키 설정" summary={<OcrSummary />}>
        <OcrSection />
      </SettingsCard>
    ),
    "dashboard-order": (
      <SettingsCard icon={<LayoutDashboard className="h-5 w-5" />} title="대시보드 섹션 순서" summary={<DashboardOrderSummary />}>
        <DashboardOrderSection />
      </SettingsCard>
    ),
    "nav-menu": (
      <SettingsCard icon={<MenuIcon className="h-5 w-5" />} title="메뉴(탭) 순서·표시" summary={<NavMenuSummary />}>
        <NavMenuSection />
      </SettingsCard>
    ),
    ...(isAdmin
      ? {
          guide: (
            <SettingsCard icon={<FileText className="h-5 w-5" />} title="안내 페이지" summary={<span>{season?.name ?? "활성 시즌"} 안내문</span>}>
              <GuideSettings seasonId={season?.id} isActive={!!season?.is_active} />
            </SettingsCard>
          ),
          "data-reset": (
            <SettingsCard icon={<RotateCcw className="h-5 w-5" />} title="데이터 초기화" summary={<SeasonResetSummary />}>
              <SeasonResetSection />
              <div className="mt-4"><TrashDeleteSection /></div>
            </SettingsCard>
          ),
          "trash-restore": (
            <SettingsCard icon={<ArchiveRestore className="h-5 w-5" />} title="삭제 명단 복구" summary={<TrashRestoreSummary />}>
              <TrashRestoreSection />
            </SettingsCard>
          ),
        }
      : {}),
  };

  const moveTo = (from: number, to: number) => {
    if (from === to || to < 0 || to >= order.length) return;
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setOrder(next);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">설정</h1>
            <p className="text-sm text-muted-foreground">
              {editMode
                ? "카드를 끌어서 순서를 바꾼 뒤 저장하세요."
                : "카드를 클릭하면 전체 내용을 팝업으로 열어볼 수 있습니다."}
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              {!editMode ? (
                <Button variant="outline" onClick={() => setEditMode(true)}>
                  <GripVertical className="h-4 w-4 mr-1" />카드 순서 편집
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setOrder(savedOrder ?? DEFAULT_SETTINGS_CARD_ORDER);
                      setEditMode(false);
                    }}
                  >
                    취소
                  </Button>
                  <Button
                    onClick={() =>
                      saveOrder.mutate(order, {
                        onSuccess: () => { toast.success("카드 순서 저장됨"); setEditMode(false); },
                        onError: (e: any) => toast.error(e.message ?? "저장 실패"),
                      })
                    }
                    disabled={saveOrder.isPending}
                  >
                    {saveOrder.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
                    저장
                  </Button>
                </>
              )}
            </div>
          )}
        </header>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {order.map((id, i) =>
            CARDS[id] ? (
              <div
                key={id}
                draggable={editMode}
                onDragStart={() => setDragIdx(i)}
                onDragOver={(e) => { if (editMode && dragIdx !== null) e.preventDefault(); }}
                onDrop={(e) => {
                  if (!editMode || dragIdx === null) return;
                  e.preventDefault();
                  moveTo(dragIdx, i);
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                className={cn(
                  "relative h-full",
                  editMode && "cursor-grab rounded-lg ring-2 ring-primary/40",
                  editMode && dragIdx === i && "opacity-50",
                )}
              >
                {editMode && (
                  <div className="absolute right-2 top-2 z-10 rounded bg-background/90 p-1">
                    <GripVertical className="h-4 w-4 text-muted-foreground" />
                  </div>
                )}
                <div className={cn("h-full", editMode && "pointer-events-none")}>{CARDS[id]}</div>
              </div>
            ) : null,
          )}
        </div>
      </div>
    </AppShell>
  );
}

function SettingsCard({
  icon, title, summary, children,
}: { icon: ReactNode; title: string; summary: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-left w-full h-full"
      >
        <Card className="flex h-full min-h-[168px] flex-col p-4 transition hover:shadow-md hover:border-primary/50 cursor-pointer">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">{icon}</div>
              <h2 className="text-base font-semibold truncate">{title}</h2>
            </div>
            <Maximize2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          </div>
          <div className="mt-3 flex-1 text-sm text-muted-foreground">{summary}</div>
          <div className="mt-3 text-xs text-primary font-medium">클릭하여 열기 →</div>
        </Card>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-full sm:max-w-5xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-4 sm:px-6 pt-5 sm:pt-6 pb-3 border-b">
            <DialogTitle className="flex items-center gap-2">
              {icon} {title}
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto px-4 sm:px-6 py-4">{children}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** 공개 사전접수 폼 안내 문구 조회 (전체관리자) */
function useApplyFormNotices(seasonId?: string) {
  const getFn = useServerFn(getApplyFormNotices);
  return useQuery({
    queryKey: ["apply-form-notices", seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<string[]> => {
      const password = getSessionPassword();
      if (!password) return [];
      return getFn({ data: { password, seasonId: seasonId! } });
    },
  });
}

function ApplyFormSummary() {
  const { season } = useActiveSeason();
  const { data: notices = [] } = useApplyFormNotices(season?.id);
  return (
    <div>
      <div>
        추가 안내 문구 <b className="text-foreground">{notices.length}</b>개
      </div>
      <div className="truncate">{notices[0] ?? "공개 폼 안내 문구를 직접 추가할 수 있습니다."}</div>
    </div>
  );
}

function ApplyFormSection() {
  const { season } = useActiveSeason();
  const qc = useQueryClient();
  const { data: saved = [], isLoading } = useApplyFormNotices(season?.id);
  const [items, setItems] = useState<string[]>([]);
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    // 저장된 값이 없으면 공개 폼에 이미 표시 중인 기본 안내 문구를 그대로 불러와 편집하게 한다.
    setItems(saved.length ? saved : DEFAULT_APPLY_NOTICES);
  }, [savedKey]);

  const saveFn = useServerFn(saveApplyFormNotices);
  const save = useMutation({
    mutationFn: async (notices: string[]) => {
      const password = getSessionPassword();
      if (!password) throw new Error("세션이 만료되었습니다. 다시 로그인해 주세요.");
      if (!season?.id) throw new Error("활성 시즌이 없습니다.");
      return saveFn({ data: { password, seasonId: season.id, notices } });
    },
    onSuccess: () => {
      toast.success("안내 문구를 저장했습니다. 공개 폼에 즉시 반영됩니다.");
      qc.invalidateQueries({ queryKey: ["apply-form-notices"] });
      qc.invalidateQueries({ queryKey: ["public-pre-reg-fee"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "저장 실패"),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          공개 사전접수 폼 상단에 표시되는 안내 문구입니다. 저장하면 곧바로 반영됩니다.
        </p>
        <Button variant="outline" asChild>
          <a href="/apply" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="h-4 w-4 mr-1" />
            공개 폼 새 탭에서 열기
          </a>
        </Button>
      </div>

      <ApplyBlockSection seasonId={season?.id} />

      {isLoading ? (
        <div className="text-sm text-muted-foreground">불러오는 중…</div>
      ) : (
        <div className="space-y-2">
          {items.map((v, i) => (
            <div key={i} className="flex items-start gap-2">
              <Textarea
                value={v}
                rows={Math.min(6, Math.max(2, v.split("\n").length))}
                maxLength={500}
                placeholder="예: 입금 후 신청서를 작성해 주세요."
                onChange={(e) =>
                  setItems((p) => p.map((x, idx) => (idx === i ? e.target.value : x)))
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="문구 삭제"
                onClick={() => setItems((p) => p.filter((_, idx) => idx !== i))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {items.length === 0 && (
            <div className="text-sm text-muted-foreground">추가된 안내 문구가 없습니다.</div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setItems((p) => [...p, ""])}>
          <Plus className="h-4 w-4 mr-1" />
          문구 추가
        </Button>
        <Button onClick={() => save.mutate(items)} disabled={save.isPending}>
          {save.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
          저장
        </Button>
      </div>
    </div>
  );
}

/** 사전접수 수동 차단 토글 + 차단 안내 문구 (활성 시즌별 저장) */
function ApplyBlockSection({ seasonId }: { seasonId?: string }) {
  const qc = useQueryClient();
  const getFn = useServerFn(getApplyFormBlock);
  const saveFn = useServerFn(saveApplyFormBlock);
  const { data } = useQuery({
    queryKey: ["apply-form-block", seasonId],
    enabled: !!seasonId,
    queryFn: async () => {
      const password = getSessionPassword();
      if (!password) return { blocked: false, message: "" };
      return getFn({ data: { password, seasonId: seasonId! } });
    },
  });
  const [blocked, setBlocked] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (data) {
      setBlocked(data.blocked);
      setMessage(data.message);
    }
  }, [data?.blocked, data?.message]);

  const save = useMutation({
    mutationFn: async (v: { blocked: boolean; message: string }) => {
      const password = getSessionPassword();
      if (!password) throw new Error("세션이 만료되었습니다. 다시 로그인해 주세요.");
      if (!seasonId) throw new Error("활성 시즌이 없습니다.");
      return saveFn({ data: { password, seasonId, ...v } });
    },
    onSuccess: (r) => {
      toast.success(r.blocked ? "공개 사전접수를 차단했습니다." : "공개 사전접수를 허용했습니다.");
      qc.invalidateQueries({ queryKey: ["apply-form-block"] });
      qc.invalidateQueries({ queryKey: ["public-pre-reg-fee"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "저장 실패"),
  });

  return (
    <Card className={cn("space-y-3 p-4", blocked && "border-destructive")}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold">사전접수 차단</div>
          <div className="text-xs text-muted-foreground">
            켜면 공개 폼(/apply) 제출만 막힙니다. 관리자 화면과 QR 체크인은 그대로 동작합니다.
          </div>
        </div>
        <Switch
          checked={blocked}
          onCheckedChange={(v) => {
            setBlocked(v);
            save.mutate({ blocked: v, message });
          }}
          disabled={save.isPending || !seasonId}
          aria-label="사전접수 차단"
        />
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium">차단 안내 문구</span>
        <div className="flex gap-2">
          <Input
            value={message}
            maxLength={500}
            placeholder={`비어 있으면 기본 문구: ${DEFAULT_APPLY_BLOCK_MESSAGE}`}
            onChange={(e) => setMessage(e.target.value)}
          />
          <Button
            variant="outline"
            onClick={() => save.mutate({ blocked, message })}
            disabled={save.isPending || !seasonId}
          >
            <Save className="h-4 w-4 mr-1" />
            저장
          </Button>
        </div>
      </label>
    </Card>
  );
}

// ----- Summaries -----

function SeasonsSummary() {
  const { data: seasons = [] } = useSeasons();
  const active = seasons.find((s) => s.is_active);
  return (
    <div className="tabular-nums">
      <div>총 <b className="text-foreground">{seasons.length}</b>개 시즌</div>
      <div className="truncate">활성: <b className="text-foreground">{active?.name ?? "—"}</b></div>
    </div>
  );
}

function LodgingsSummary() {
  const { season } = useActiveSeason();
  const { data: lodgings = [] } = useQuery({
    queryKey: ["lodgings-settings", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("lodgings").select("id, active, capacity").eq("season_id", season!.id);
      return data ?? [];
    },
  });
  const active = lodgings.filter((l: any) => l.active).length;
  const cap = lodgings.filter((l: any) => l.active).reduce((s: number, l: any) => s + l.capacity, 0);
  return (
    <div className="tabular-nums">
      <div>활성 숙소 <b className="text-foreground">{active}</b> / {lodgings.length}</div>
      <div>총 정원 <b className="text-foreground">{cap}</b>명</div>
    </div>
  );
}

// ----- 스태프 앱: 행사 기간 모드 (앱의 더보기 스위치와 같은 값) -----
function useMobileIntakeDefault() {
  const { season } = useActiveSeason();
  const { data: settings } = useQuery({
    queryKey: ["app_settings", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("app_settings").select("*").eq("season_id", season!.id).maybeSingle();
      return data;
    },
  });
  return { season, onsite: (settings as { mobile_intake_default?: string } | null | undefined)?.mobile_intake_default === "onsite" };
}

function MobileAppSummary() {
  const { onsite } = useMobileIntakeDefault();
  return <div>4번 탭 <b className="text-foreground">{onsite ? "현장접수 (행사 기간)" : "사전접수"}</b></div>;
}

function MobileAppSection() {
  const qc = useQueryClient();
  const { season, onsite } = useMobileIntakeDefault();
  if (!season) return <div className="text-sm text-muted-foreground">시즌이 없습니다.</div>;
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-sm font-medium">행사 기간 모드</span>
        <span className="block text-xs text-muted-foreground">켜면 스태프 앱의 4번 탭이 현장접수로 열리고 탭 이름도 현장접수로 바뀝니다. 앱을 다시 설치할 필요가 없습니다.</span>
      </span>
      <Switch
        checked={onsite}
        onCheckedChange={async (on) => {
          const { error } = await sdb.from("app_settings").upsert({ season_id: season.id, mobile_intake_default: on ? "onsite" : "pre" }, { onConflict: "season_id" });
          if (error) return void toast.error("설정을 바꾸지 못했습니다");
          qc.invalidateQueries({ queryKey: ["app_settings"] });
          toast.success(on ? "앱 4번 탭이 현장접수로 열립니다" : "앱 4번 탭이 사전접수로 열립니다");
        }}
      />
    </label>
  );
}

function BathPriceSummary() {
  const { season } = useActiveSeason();
  const { data: settings } = useQuery({
    queryKey: ["app_settings", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("app_settings").select("*").eq("season_id", season!.id).maybeSingle();
      return data;
    },
  });
  return <div>1매 단가 <b className="text-foreground">{krw(settings?.bath_unit_price ?? 5000)}</b></div>;
}

// ----- Full sections -----

function SeasonsSection() {
  const { data: seasons = [] } = useSeasons();
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", start_date: "", end_date: "" });
  const [confirmTarget, setConfirmTarget] = useState<{ id: string; name: string } | null>(null);
  const [confirmText, setConfirmText] = useState("");

  const createSeason = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("시즌 이름을 입력하세요");
      const { data, error } = await sdb
        .from("seasons")
        .insert({
          name: form.name.trim(),
          start_date: form.start_date || null,
          end_date: form.end_date || null,
          is_active: seasons.length === 0,
        })
        .select("id")
        .single();
      if (error) throw error;
      const rows = DEFAULT_LODGINGS.map((l) => ({
        season_id: data.id,
        name: l.name,
        building: l.building,
        floor: l.floor,
        capacity: l.capacity,
        note: l.note ?? null,
        sort_order: l.sort_order,
      }));
      await sdb.from("lodgings").insert(rows);
      await sdb.from("app_settings").insert({ season_id: data.id, bath_unit_price: 5000 });
      return data.id;
    },
    onSuccess: () => {
      toast.success("시즌 생성 완료 (기본 숙소 자동 추가)");
      setForm({ name: "", start_date: "", end_date: "" });
      qc.invalidateQueries({ queryKey: ["seasons"] });
    },
    onError: (e: any) => toast.error(e.message ?? "생성 실패"),
  });

  const activate = useMutation({
    mutationFn: async (id: string) => {
      const off = await sdb.from("seasons").update({ is_active: false }).neq("id", id);
      if (off.error) throw off.error;
      const { error } = await sdb.from("seasons").update({ is_active: true }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("활성 시즌 변경");
      qc.invalidateQueries({ queryKey: ["seasons"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "활성 시즌 변경 실패"),
  });

  const updateSeason = useMutation({
    mutationFn: async (s: any) => {
      const { error } = await sdb
        .from("seasons")
        .update({ name: s.name, start_date: s.start_date, end_date: s.end_date })
        .eq("id", s.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["seasons"] }),
  });

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_180px_auto] gap-2 mb-4">
        <div>
          <Label className="text-xs">시즌 이름</Label>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="예: 2026 여름캠프" />
        </div>
        <div>
          <Label className="text-xs">시작일</Label>
          <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
        </div>
        <div>
          <Label className="text-xs">종료일</Label>
          <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        </div>
        <div className="flex items-end">
          <Button onClick={() => createSeason.mutate()} disabled={createSeason.isPending}>
            <Plus className="h-4 w-4 mr-1" /> 시즌 생성
          </Button>
        </div>
      </div>

      <SeasonTable
        rows={seasons.filter((s) => !isTestSeasonName(s.name))}
        onActivate={(s) => activate.mutate(s.id)}
        onUpdate={(s) => updateSeason.mutate(s)}
      />

      {seasons.some((s) => isTestSeasonName(s.name)) && (
        <details className="mt-6 rounded-md border border-destructive/40 bg-destructive/5 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-destructive">
            테스트 전용 시즌 ({seasons.filter((s) => isTestSeasonName(s.name)).length})
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            부하 테스트용 시즌입니다. 활성화하려면 시즌 이름을 직접 입력해 재확인해야 합니다.
          </p>
          <SeasonTable
            rows={seasons.filter((s) => isTestSeasonName(s.name))}
            onActivate={(s) => { setConfirmTarget(s); setConfirmText(""); }}
            onUpdate={(s) => updateSeason.mutate(s)}
            test
          />
        </details>
      )}

      <AlertDialog open={!!confirmTarget} onOpenChange={(o) => { if (!o) setConfirmTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>테스트 시즌 활성화</AlertDialogTitle>
            <AlertDialogDescription className="text-destructive font-medium">
              주의: 부하 테스트 전용 시즌입니다. 활성화하면 실제 운영 시즌이 비활성화되고 외부 사전신청이 차단됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label className="text-xs">확인을 위해 시즌 이름 <b>{confirmTarget?.name}</b> 을(를) 입력하세요</Label>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoFocus />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={!confirmTarget || confirmText !== confirmTarget.name || activate.isPending}
              onClick={() => {
                if (!confirmTarget || confirmText !== confirmTarget.name) return;
                activate.mutate(confirmTarget.id, { onSuccess: () => setConfirmTarget(null) });
              }}
            >
              테스트 시즌 활성화
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SeasonTable({
  rows, onActivate, onUpdate, test = false,
}: {
  rows: any[];
  onActivate: (s: any) => void;
  onUpdate: (s: any) => void;
  test?: boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>활성</TableHead>
          <TableHead>이름</TableHead>
          <TableHead>시작일</TableHead>
          <TableHead>종료일</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((s) => (
          <TableRow key={s.id}>
            <TableCell>
              {s.is_active ? (
                <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  <Star className="h-3 w-3" /> 활성
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => onActivate(s)}>활성화</Button>
              )}
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-2">
                {test && (
                  <span className="shrink-0 rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                    [테스트]
                  </span>
                )}
                <Input defaultValue={s.name} onBlur={(e) => onUpdate({ ...s, name: e.target.value })} className="h-8" />
              </div>
            </TableCell>
            <TableCell>
              <Input type="date" defaultValue={s.start_date ?? ""} onBlur={(e) => onUpdate({ ...s, start_date: e.target.value || null })} className="h-8 w-40" />
            </TableCell>
            <TableCell>
              <Input type="date" defaultValue={s.end_date ?? ""} onBlur={(e) => onUpdate({ ...s, end_date: e.target.value || null })} className="h-8 w-40" />
            </TableCell>
            <TableCell></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

type LodgingDraft = {
  name: string; building: string; floor: string; capacity: number;
  gender: "M" | "F" | "none"; active: boolean; note: string;
};

function LodgingsSection() {
  const { season } = useActiveSeason();
  const qc = useQueryClient();
  useRealtimeInvalidate(["lodgings", "people"], [["lodgings-settings"], ["lodgings-settings-full"]]);
  const { data: rawLodgings = [] } = useQuery({
    queryKey: ["lodgings-settings-full", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("lodgings").select("*").eq("season_id", season!.id).order("sort_order");
      return data ?? [];
    },
  });
  const { data: settingsRow } = useQuery({
    queryKey: ["app_settings-lodging-order", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await (sdb.from as any)("app_settings")
        .select("season_id, lodging_manual_order")
        .eq("season_id", season!.id)
        .maybeSingle();
      return data as { season_id: string; lodging_manual_order: boolean } | null;
    },
  });
  const manualOrder = !!settingsRow?.lodging_manual_order;
  const sorted = useMemo(() => sortLodgings(rawLodgings as any[], manualOrder), [rawLodgings, manualOrder]);

  // 순서 편집 모드 (명시적 저장)
  const [orderEditMode, setOrderEditMode] = useState(false);
  const [orderDraft, setOrderDraft] = useState<string[] | null>(null);
  useEffect(() => {
    if (orderEditMode && !orderDraft) {
      setOrderDraft(sorted.map((l: any) => l.id));
    }
    if (!orderEditMode && orderDraft) {
      setOrderDraft(null);
    }
  }, [orderEditMode, orderDraft, sorted]);

  const lodgings = useMemo(() => {
    if (orderEditMode && orderDraft) {
      const map = new Map((rawLodgings as any[]).map((l) => [l.id, l]));
      const out: any[] = [];
      for (const id of orderDraft) {
        const l = map.get(id);
        if (l) { out.push(l); map.delete(id); }
      }
      if (map.size > 0) out.push(...sortLodgings(Array.from(map.values()), false));
      return out;
    }
    return sorted;
  }, [rawLodgings, sorted, orderEditMode, orderDraft]);

  const bulkReorder = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      if (!season) return;
      for (let i = 0; i < orderedIds.length; i++) {
        const { error } = await sdb.from("lodgings").update({ sort_order: i + 1 }).eq("id", orderedIds[i]);
        if (error) throw error;
      }
      const { error: upErr } = await (sdb.from as any)("app_settings")
        .upsert({ season_id: season.id, lodging_manual_order: true }, { onConflict: "season_id" });
      if (upErr) throw upErr;
    },
    onSuccess: () => {
      toast.success("숙소 순서가 저장되었습니다.");
      setOrderEditMode(false);
      setOrderDraft(null);
      qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] });
      qc.invalidateQueries({ queryKey: ["app_settings-lodging-order"] });
      qc.invalidateQueries({ queryKey: ["lodgings-page"] });
    },
    onError: (e: any) => toast.error(e.message ?? "저장 실패"),
  });
  const resetAuto = useMutation({
    mutationFn: async () => {
      if (!season) return;
      const { error } = await (sdb.from as any)("app_settings")
        .upsert({ season_id: season.id, lodging_manual_order: false }, { onConflict: "season_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("자동 정렬로 되돌림");
      qc.invalidateQueries({ queryKey: ["app_settings-lodging-order"] });
      qc.invalidateQueries({ queryKey: ["lodgings-page"] });
    },
    onError: (e: any) => toast.error(e.message ?? "실패"),
  });

  const moveDraft = (id: string, dir: -1 | 1) => {
    setOrderDraft((prev) => {
      if (!prev) return prev;
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      // 층/건물 경계 없이 전체 리스트에서 자유 스왑
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const { data: assignedMap = {} } = useQuery({
    queryKey: ["lodgings-assigned-count", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const data = await fetchAll<{ lodging_id: string | null }>(
        "people",
        (q) => q.select("lodging_id").not("lodging_id", "is", null),
      );
      const map: Record<string, number> = {};
      for (const p of data) {
        if (p.lodging_id) map[p.lodging_id] = (map[p.lodging_id] ?? 0) + 1;
      }
      return map;
    },
  });
  const update = useMutation({
    mutationFn: async (row: any) => {
      const { error } = await sdb.from("lodgings").update({
        name: row.name, building: row.building, floor: row.floor,
        capacity: row.capacity, gender: row.gender, active: row.active, note: row.note,
      }).eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sdb.from("lodgings").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("숙소 삭제됨");
      qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] });
      qc.invalidateQueries({ queryKey: ["lodgings-assigned-count"] });
    },
    onError: (e: any) => toast.error(e.message ?? "삭제 실패"),
  });

  const [form, setForm] = useState({
    name: "", building: "교육관", floor: "", capacity: 0, gender: "none" as "M" | "F" | "none", active: true,
  });
  const add = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("숙소명을 입력하세요");
      const maxSort = lodgings.reduce((m: number, l: any) => Math.max(m, l.sort_order ?? 0), 0);
      const { error } = await sdb.from("lodgings").insert({
        season_id: season!.id,
        name: form.name.trim(),
        building: form.building,
        floor: form.floor || null,
        capacity: form.capacity || 0,
        gender: form.gender === "none" ? null : form.gender,
        active: form.active,
        sort_order: maxSort + 1,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("숙소 추가됨");
      setForm({ name: "", building: "교육관", floor: "", capacity: 0, gender: "none", active: true });
      qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] });
    },
    onError: (e: any) => toast.error(e.message ?? "추가 실패"),
  });

  // 지난 시즌 가져오기 초안 — 저장 전까지 현재 시즌에 쓰지 않는다.
  const { isViewingPast } = useActiveSeason();
  const [draft, setDraft] = useState<LodgingDraft[] | null>(null);
  const saveDraft = useMutation({
    mutationFn: async (rows: LodgingDraft[]) => {
      if (!season) throw new Error("시즌이 없습니다");
      const clean = rows.filter((r) => r.name.trim());
      const { error: delErr } = await sdb.from("lodgings").delete().eq("season_id", season.id);
      if (delErr) throw delErr;
      if (clean.length) {
        const { error } = await sdb.from("lodgings").insert(
          clean.map((r, i) => ({
            season_id: season.id,
            name: r.name.trim(),
            building: r.building || "기타",
            floor: r.floor.trim() || null,
            capacity: r.capacity || 0,
            gender: r.gender === "none" ? null : r.gender,
            active: r.active,
            note: r.note.trim() || null,
            sort_order: i + 1,
          })),
        );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("현재 시즌에 숙소를 저장했습니다.");
      setDraft(null);
      qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] });
      qc.invalidateQueries({ queryKey: ["lodgings-assigned-count"] });
      qc.invalidateQueries({ queryKey: ["lodgings-page"] });
    },
    onError: (e: any) => toast.error(e.message ?? "저장 실패"),
  });

  if (!season) return <div className="text-sm text-muted-foreground">시즌이 없습니다.</div>;

  if (draft) {
    const set = (i: number, patch: Partial<LodgingDraft>) =>
      setDraft((d) => d!.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    const assignedTotal = Object.values(assignedMap as Record<string, number>).reduce((a, b) => a + b, 0);
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-primary/40 bg-primary/5 p-2 text-sm">
          지난 시즌에서 불러온 숙소 {draft.length}개입니다. 자유롭게 고친 뒤 <b>저장</b>을 누르면 현재 시즌(<b>{season.name}</b>)의 숙소가 이 목록으로 교체됩니다.
          {assignedTotal > 0 && <span className="block text-destructive">현재 숙소에 배정된 {assignedTotal}명은 저장 시 배정이 해제됩니다.</span>}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>숙소명</TableHead><TableHead>건물</TableHead><TableHead>층</TableHead>
                <TableHead className="text-right">정원</TableHead><TableHead>성별</TableHead><TableHead>활성</TableHead><TableHead>비고</TableHead><TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {draft.map((r, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="h-8" /></TableCell>
                  <TableCell>
                    <Select value={r.building} onValueChange={(v) => set(i, { building: v })}>
                      <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="교육관">교육관</SelectItem>
                        <SelectItem value="본당">본당</SelectItem>
                        <SelectItem value="기타">기타</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell><Input value={r.floor} onChange={(e) => set(i, { floor: e.target.value })} className="h-8 w-20" /></TableCell>
                  <TableCell><Input type="number" value={r.capacity} onChange={(e) => set(i, { capacity: parseInt(e.target.value) || 0 })} className="h-8 w-20 text-right tabular-nums" /></TableCell>
                  <TableCell>
                    <Select value={r.gender} onValueChange={(v: any) => set(i, { gender: v })}>
                      <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">남</SelectItem>
                        <SelectItem value="F">여</SelectItem>
                        <SelectItem value="none">미지정</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell><Switch checked={r.active} onCheckedChange={(v) => set(i, { active: v })} /></TableCell>
                  <TableCell><Input value={r.note} onChange={(e) => set(i, { note: e.target.value })} className="h-8" /></TableCell>
                  <TableCell>
                    <Button size="icon" variant="ghost" aria-label="행 삭제" onClick={() => setDraft((d) => d!.filter((_, idx) => idx !== i))}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setDraft((d) => [...d!, { name: "", building: "교육관", floor: "", capacity: 0, gender: "none", active: true, note: "" }])}>
            <Plus className="h-3 w-3 mr-1" /> 행 추가
          </Button>
          <div className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => setDraft(null)}>취소</Button>
          <Button size="sm" onClick={() => saveDraft.mutate(draft)} disabled={saveDraft.isPending}>
            {saveDraft.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}저장
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <p className="text-xs text-muted-foreground">성별(남=하늘색, 여=분홍색, 미지정=회색)은 숙소배치·접수시트에 동일하게 표시됩니다.</p>
        <SeasonImportButton
          currentSeasonId={season.id}
          what="숙소"
          hasCurrentData={rawLodgings.length > 0}
          disabled={isViewingPast}
          onLoad={async (src) => {
            const { data, error } = await sdb.from("lodgings").select("*").eq("season_id", src).order("sort_order");
            if (error) { toast.error("불러오기에 실패했습니다."); throw error; }
            const rows: LodgingDraft[] = (data ?? []).map((l: any) => ({
              name: l.name ?? "", building: l.building ?? "기타", floor: l.floor ?? "",
              capacity: l.capacity ?? 0, gender: l.gender === "M" || l.gender === "F" ? l.gender : "none",
              active: l.active !== false, note: l.note ?? "",
            }));
            if (!rows.length) { toast.warning("선택한 시즌에 저장된 숙소가 없습니다."); return 0; }
            setDraft(rows);
            return rows.length;
          }}
        />
      </div>

      <Card className="p-3 mb-4 bg-muted/30">
        <div className="text-xs font-semibold mb-2">숙소 추가</div>
        <div className="grid grid-cols-2 md:grid-cols-7 gap-2 items-end">
          <div className="col-span-2">
            <Label className="text-[11px]">숙소명</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-8" placeholder="예: 305호" />
          </div>
          <div>
            <Label className="text-[11px]">건물</Label>
            <Select value={form.building} onValueChange={(v) => setForm({ ...form, building: v })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="교육관">교육관</SelectItem>
                <SelectItem value="본당">본당</SelectItem>
                <SelectItem value="기타">기타</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-[11px]">층</Label>
            <Input value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} className="h-8" placeholder="3층" />
          </div>
          <div>
            <Label className="text-[11px]">정원</Label>
            <Input type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: parseInt(e.target.value) || 0 })} className="h-8 text-right tabular-nums" />
          </div>
          <div>
            <Label className="text-[11px]">성별</Label>
            <Select value={form.gender} onValueChange={(v: any) => setForm({ ...form, gender: v })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="M">남</SelectItem>
                <SelectItem value="F">여</SelectItem>
                <SelectItem value="none">미지정</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col items-start gap-1">
            <Label className="text-[11px]">활성</Label>
            <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
          </div>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" onClick={() => add.mutate()} disabled={add.isPending}>
            <Plus className="h-3 w-3 mr-1" /> 숙소 추가
          </Button>
        </div>
      </Card>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">순서</TableHead>
              <TableHead>숙소명</TableHead>
              <TableHead>건물</TableHead>
              <TableHead>층</TableHead>
              <TableHead className="text-right">정원</TableHead>
              <TableHead>성별</TableHead>
              <TableHead>활성</TableHead>
              <TableHead>비고</TableHead>
              <TableHead className="text-right">배정</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lodgings.map((l: any, idx: number) => {
              const assigned = (assignedMap as Record<string, number>)[l.id] ?? 0;
              const canUp = orderEditMode && idx > 0;
              const canDown = orderEditMode && idx < lodgings.length - 1;
              return (
                <TableRow key={l.id}>
                  <TableCell>
                    {orderEditMode ? (
                      <div className="flex items-center gap-0.5">
                        <span className="text-[10px] text-muted-foreground w-5 text-right tabular-nums">{idx + 1}</span>
                        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={!canUp} onClick={() => moveDraft(l.id, -1)} aria-label="위로">
                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={!canDown} onClick={() => moveDraft(l.id, 1)} aria-label="아래로">
                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">{idx + 1}</span>
                    )}
                  </TableCell>
                  <TableCell><Input defaultValue={l.name} onBlur={(e) => update.mutate({ ...l, name: e.target.value })} className="h-8" /></TableCell>
                  <TableCell>
                    <Select defaultValue={l.building} onValueChange={(v) => update.mutate({ ...l, building: v })}>
                      <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="교육관">교육관</SelectItem>
                        <SelectItem value="본당">본당</SelectItem>
                        <SelectItem value="기타">기타</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell><Input defaultValue={l.floor ?? ""} onBlur={(e) => update.mutate({ ...l, floor: e.target.value })} className="h-8 w-20" /></TableCell>
                  <TableCell className="text-right">
                    <Input type="number" defaultValue={l.capacity} onBlur={(e) => update.mutate({ ...l, capacity: parseInt(e.target.value) || 0 })} className="h-8 w-20 text-right tabular-nums" />
                  </TableCell>
                  <TableCell>
                    <Select defaultValue={l.gender ?? "none"} onValueChange={(v) => update.mutate({ ...l, gender: v === "none" ? null : v })}>
                      <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="M">남</SelectItem>
                        <SelectItem value="F">여</SelectItem>
                        <SelectItem value="none">미지정</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Switch checked={l.active} onCheckedChange={(v) => update.mutate({ ...l, active: v })} />
                  </TableCell>
                  <TableCell><Input defaultValue={l.note ?? ""} onBlur={(e) => update.mutate({ ...l, note: e.target.value || null })} className="h-8" /></TableCell>
                  <TableCell className="text-right tabular-nums text-xs">{assigned}명</TableCell>
                  <TableCell>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        const warn = assigned > 0
                          ? `'${l.name}'에 ${assigned}명이 배정되어 있습니다. 정말 삭제할까요? (배정은 해제됩니다)`
                          : `'${l.name}'을(를) 삭제할까요?`;
                        if (confirm(warn)) remove.mutate(l.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">현재 정렬:</span>
        <b>{manualOrder ? "수동" : "자동 (건물→층→방번호)"}</b>
        {!orderEditMode ? (
          <>
            <Button size="sm" variant="outline" className="h-8" onClick={() => setOrderEditMode(true)}>
              순서 편집 시작
            </Button>
            {manualOrder && (
              <Button size="sm" variant="ghost" className="h-8" onClick={() => resetAuto.mutate()} disabled={resetAuto.isPending}>
                자동 정렬로 되돌리기
              </Button>
            )}
          </>
        ) : (
          <>
            <span className="text-primary font-semibold">· 순서 편집 중 (층/건물 경계 없이 이동 가능)</span>
            <Button
              size="sm"
              className="h-8"
              onClick={() => orderDraft && bulkReorder.mutate(orderDraft)}
              disabled={bulkReorder.isPending || !orderDraft}
            >
              <Save className="h-4 w-4 mr-1" />저장
            </Button>
            <Button size="sm" variant="outline" className="h-8" onClick={() => { setOrderEditMode(false); setOrderDraft(null); }}>
              취소
            </Button>
          </>
        )}
      </div>
    </div>
  );
}


function FeeSummary() {
  const { season } = useActiveSeason();
  const { data } = useFeeConfig(season?.id);
  return (
    <div className="tabular-nums">
      <div>기본 단가 <b className="text-foreground">{krw(data?.preRegFee ?? DEFAULT_PRE_REG_FEE)}</b></div>
      <div>
        세계로 성도 회비{" "}
        <b className="text-foreground">
          {data?.segueFeeEnabled === false ? "안 받음" : krw(data?.segueMemberFee ?? DEFAULT_SEGUE_MEMBER_FEE)}
        </b>
      </div>
    </div>
  );
}

function FeeSection() {
  const { season } = useActiveSeason();
  const { data } = useFeeConfig(season?.id);
  const save = useSaveFeeConfig(season?.id);
  const [draft, setDraft] = useState<FeeConfig | null>(null);
  const savedKey = JSON.stringify(data ?? null);
  useEffect(() => {
    if (data) setDraft(data);
  }, [savedKey]);

  if (!season) return <div className="text-sm text-muted-foreground">시즌이 없습니다.</div>;
  const cfg: FeeConfig = draft ?? {
    preRegFee: DEFAULT_PRE_REG_FEE,
    segueMemberFee: DEFAULT_SEGUE_MEMBER_FEE,
    segueFeeEnabled: true,
    categoryFees: {},
  };
  const feeOf = (c: AnyMemberCategory) =>
    cfg.categoryFees[c] ?? defaultCategoryFee(c, cfg.preRegFee);
  const setFee = (c: AnyMemberCategory, patch: Partial<{ enabled: boolean; amount: number }>) =>
    setDraft({
      ...cfg,
      categoryFees: { ...cfg.categoryFees, [c]: { ...feeOf(c), ...patch } },
    });

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        활성 시즌({season.name})에만 저장됩니다. 사전접수 예상 회비 = 각 참석자 분류의 설정 금액 합계.
        세계로 성도 회비는 현장등록 전용으로 저장만 되며 사전접수·확정 계산에는 쓰이지 않습니다.
      </p>

      <div className="w-full sm:w-60">
        <Label className="text-xs">기본 단가 (분류별 설정이 없을 때, 원/인)</Label>
        <Input
          type="number"
          value={cfg.preRegFee}
          onChange={(e) => setDraft({ ...cfg, preRegFee: parseInt(e.target.value) || 0 })}
          className="tabular-nums"
        />
      </div>

      <div className="space-y-2">
        <div className="text-sm font-semibold">분류별 회비</div>
        {MEMBER_CATEGORIES.map((c) => {
          const f = feeOf(c);
          return (
            <div key={c} className="flex flex-wrap items-center gap-3 rounded-md border bg-card px-3 py-2">
              <span className="min-w-[9rem] font-medium">{CATEGORY_LABELS[c]}</span>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={f.enabled} onCheckedChange={(v) => setFee(c, { enabled: v })} />
                {f.enabled ? "받음" : "안 받음"}
              </label>
              <Input
                type="number"
                value={f.amount}
                disabled={!f.enabled}
                onChange={(e) => setFee(c, { amount: parseInt(e.target.value) || 0 })}
                className="w-32 tabular-nums"
              />
              <span className="text-xs text-muted-foreground">{krw(f.enabled ? f.amount : 0)}</span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 px-3 py-2">
        <span className="min-w-[9rem] font-medium">세계로 성도 회비</span>
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={cfg.segueFeeEnabled}
            onCheckedChange={(v) => setDraft({ ...cfg, segueFeeEnabled: v })}
          />
          {cfg.segueFeeEnabled ? "받음" : "안 받음"}
        </label>
        <Input
          type="number"
          value={cfg.segueMemberFee}
          disabled={!cfg.segueFeeEnabled}
          onChange={(e) => setDraft({ ...cfg, segueMemberFee: parseInt(e.target.value) || 0 })}
          className="w-32 tabular-nums"
        />
        <span className="text-xs text-muted-foreground">현장등록 전용 · 사전접수에는 미적용</span>
      </div>

      <Button
        disabled={save.isPending}
        onClick={() =>
          save.mutate(cfg, {
            onSuccess: () => toast.success("저장됨"),
            onError: (e: any) => toast.error(e.message ?? "저장 실패"),
          })
        }
      >
        <Save className="h-4 w-4 mr-1" />저장
      </Button>
    </div>
  );
}

function BathPriceSection() {
  const { season } = useActiveSeason();
  const qc = useQueryClient();
  const { data: settings } = useQuery({
    queryKey: ["app_settings", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("app_settings").select("*").eq("season_id", season!.id).maybeSingle();
      return data;
    },
  });
  const [price, setPrice] = useState<number>(settings?.bath_unit_price ?? 5000);
  if (!season) return <div className="text-sm text-muted-foreground">시즌이 없습니다.</div>;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-full sm:w-48">
        <Label className="text-xs">단가 (원/매)</Label>
        <Input type="number" value={price} onChange={(e) => setPrice(parseInt(e.target.value) || 0)} className="tabular-nums" />
      </div>
      <Button onClick={async () => {
        await sdb.from("app_settings").upsert({ season_id: season.id, bath_unit_price: price });
        qc.invalidateQueries({ queryKey: ["app_settings"] });
        toast.success("저장됨");
      }}>저장</Button>
      <span className="text-sm text-muted-foreground">현재: {krw(settings?.bath_unit_price ?? 5000)}</span>
    </div>
  );
}

// ----- Receipt layout -----
function ReceiptLayoutSummary() {
  const { data: layout } = useReceiptLayout();
  const count = layout ? Object.keys(layout).length : 0;
  return (
    <div>
      <div>편집 가능한 요소 <b className="text-foreground">{RECEIPT_ELEMENTS.length}</b>개</div>
      <div className="text-xs">{count > 0 ? "사용자 정의 레이아웃 적용 중" : "기본 레이아웃"}</div>
    </div>
  );
}

function ReceiptLayoutSection() {
  const { data: saved } = useReceiptLayout();
  const save = useSaveReceiptLayout();
  const [layout, setLayout] = useState<ReceiptLayout>({});
  const [mode, setMode] = useState<ReceiptMode>("transfer");
  const initialized = useRef(false);
  if (!initialized.current && saved !== undefined) {
    initialized.current = true;
    setLayout({ ...DEFAULT_LAYOUT, ...saved });
  }
  const sample: ReceiptData = {
    church: "샘플교회",
    date: new Date().toISOString().slice(0, 10),
    amount: 500000,
    method: mode === "transfer" ? "계좌이체" : "신용카드(홈페이지)",
    lodging_count: 10,
    non_lodging_count: 5,
    content: "한다련 여름캠프 회비",
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-xs text-muted-foreground flex-1">각 요소를 드래그해서 위치를 조정하세요. 저장 시 영수증 페이지 미리보기·인쇄에 반영됩니다.</p>
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as ReceiptMode)}
          className="h-8 rounded border bg-background px-2 text-xs"
        >
          <option value="transfer">입금확인서</option>
          <option value="card">결제확인서</option>
        </select>
        <Button size="sm" variant="outline" onClick={() => setLayout({ ...DEFAULT_LAYOUT })}>
          기본값으로 초기화
        </Button>
        <Button size="sm" onClick={() => save.mutate(layout, { onSuccess: () => toast.success("레이아웃 저장됨") })} disabled={save.isPending}>
          저장
        </Button>
      </div>
      <div className="overflow-auto">
        <ReceiptLayoutEditor mode={mode} f={sample} total={15} layout={layout} onChange={setLayout} />
      </div>
    </div>
  );
}

// ----- Password change (admin only) -----

function PasswordSummary() {
  return (
    <div>
      <div>전체관리자 / 접수담당자 / 일반 사용자 비밀번호를 변경합니다.</div>
      <div className="text-xs mt-1 text-muted-foreground">
        해시로만 저장됩니다. 변경하려면 현재 관리자 비밀번호가 필요합니다.
      </div>
    </div>
  );
}

function PasswordField({ id, label, value, set, placeholder, auto, show }: any) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        autoComplete={auto}
      />
    </div>
  );
}

function PasswordSection() {
  const change = useChangePasswords();
  const [current, setCurrent] = useState("");
  const [admin, setAdmin] = useState("");
  const [staff, setStaff] = useState("");
  const [user, setUser] = useState("");
  const [show, setShow] = useState(false);

  const cT = current.trim(), aT = admin.trim(), sT = staff.trim(), uT = user.trim();
  const empty = !cT || !aT || !sT || !uT;
  const dup = (aT && (aT === sT || aT === uT)) || (sT && sT === uT);
  const disabled = change.isPending || empty || !!dup;

  const onSave = () => {
    change.mutate(
      { current_admin: current, new_admin: admin, new_staff: staff, new_user: user },
      {
        onSuccess: () => {
          toast.success("비밀번호가 변경되었습니다.");
          setCurrent(""); setAdmin(""); setStaff(""); setUser("");
        },
        onError: (e: any) => toast.error(e?.message ?? "저장 실패"),
      },
    );
  };

  return (
    <div className="space-y-4 w-full max-w-md">
      <PasswordField id="current-pw" label="현재 관리자 비밀번호" value={current} set={setCurrent} placeholder="현재 관리자 비밀번호 확인" auto="current-password" show={show} />
      <PasswordField id="admin-pw" label="새 전체관리자 비밀번호 (admin)" value={admin} set={setAdmin} placeholder="새 비밀번호 입력" auto="new-password" show={show} />
      <PasswordField id="staff-pw" label="새 접수담당자 비밀번호 (staff)" value={staff} set={setStaff} placeholder="새 비밀번호 입력" auto="new-password" show={show} />
      <PasswordField id="user-pw" label="새 일반 사용자 비밀번호 (user)" value={user} set={setUser} placeholder="새 비밀번호 입력" auto="new-password" show={show} />
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setShow((v) => !v)}>
          {show ? "비밀번호 숨김" : "비밀번호 표시"}
        </Button>
      </div>
      {empty && <div className="text-xs text-destructive">모든 비밀번호 칸을 채워주세요.</div>}
      {dup && <div className="text-xs text-destructive">세 비밀번호는 모두 달라야 합니다.</div>}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onSave} disabled={disabled}>
          {change.isPending ? "저장 중..." : "저장"}
        </Button>
        <span className="text-xs text-muted-foreground">
          저장 즉시 적용되며, 다음 잠금 해제부터 새 비밀번호가 사용됩니다.
        </span>
      </div>
      <div className="text-xs text-muted-foreground border-t pt-3">
        역할별 권한:<br />
        • <b>admin</b> — 전 메뉴 + 설정 + 모든 수정/삭제<br />
        • <b>staff</b> — 설정 제외 전 메뉴(접수명단 포함), 접수시트 수정/삭제 불가<br />
        • <b>user</b> — 대시보드 · 접수시트 · 현장접수 (수정/삭제 불가)
      </div>
    </div>
  );
}

// ----- OCR / API key (admin only) -----

function useOcrStatus() {
  return useQuery({
    queryKey: ["ocr_status"],
    queryFn: async () => {
      return await getOcrStatusFn({ data: { password: getSessionPassword() ?? "" } });
    },
  });
}

function useOcrEnabled() {
  const { season } = useActiveSeason();
  return useQuery({
    queryKey: ["app_settings_ocr", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await sdb.from("app_settings").select("*").eq("season_id", season!.id).maybeSingle();
      return { enabled: !!(data as any)?.ocr_enabled, seasonId: season!.id };
    },
  });
}

function OcrSummary() {
  const { data: status } = useOcrStatus();
  const { data: en } = useOcrEnabled();
  return (
    <div>
      <div>
        {en?.enabled ? <span className="text-emerald-600 font-medium">사용 중</span> : <span className="text-muted-foreground">꺼짐</span>}
        {" · "}
        {status?.has_key
          ? <>키 등록됨 <span className="font-mono">●●●●{status.key_last4}</span></>
          : <span className="text-red-600">키 미등록</span>}
      </div>
      <div className="text-xs mt-1 text-muted-foreground">NVIDIA Nemotron-OCR-v2</div>
    </div>
  );
}

function OcrSection() {
  const qc = useQueryClient();
  const { data: status, refetch: refetchStatus } = useOcrStatus();
  const { data: en } = useOcrEnabled();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<null | { ok: boolean; msg: string }>(null);
  const [editing, setEditing] = useState(false);
  const [pwd, setPwd] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const hasKey = !!status?.has_key;

  const runTest = async () => {
    setTesting(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke("ocr-image", { body: { test: true }, headers: { "x-session-password": getSessionPassword() ?? "" } });
      if (error) throw error;
      if (data?.ok) setResult({ ok: true, msg: "정상적으로 OCR 서비스에 연결되었습니다." });
      else setResult({ ok: false, msg: data?.detail ? `연결 실패 (${data.status ?? "?"}) — ${String(data.detail).slice(0, 200)}` : "연결 실패" });
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message ?? "연결 실패" });
    } finally {
      setTesting(false);
    }
  };

  const toggle = async (next: boolean) => {
    if (!en?.seasonId) return;
    if (next && !hasKey) {
      toast.error("API 키가 등록되지 않았습니다. 먼저 키를 등록하세요.");
      return;
    }
    const { error } = await sdb.from("app_settings").upsert({ season_id: en.seasonId, ocr_enabled: next } as any);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["app_settings"] });
    qc.invalidateQueries({ queryKey: ["app_settings_ocr"] });
    qc.invalidateQueries({ queryKey: ["ocr_enabled"] });
    toast.success(next ? "OCR 기능이 켜졌습니다" : "OCR 기능이 꺼졌습니다");
  };

  const saveConfig = async () => {
    if (!pwd.trim()) { toast.error("관리자 비밀번호를 입력하세요."); return; }
    if (!newKey.trim() && !newUrl.trim()) { toast.error("변경할 값을 입력하세요."); return; }
    setSaving(true);
    try {
      await updateOcrConfigFn({ data: { current_admin: pwd, new_api_key: newKey || null, new_base_url: newUrl || null } });
      toast.success("저장되었습니다");
      setPwd(""); setNewKey(""); setNewUrl(""); setEditing(false);
      await refetchStatus();
    } catch (e: any) {
      toast.error(e?.message ?? "저장 실패");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 w-full max-w-xl">
      {/* Toggle */}
      <div className="rounded-lg border p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium">OCR 기능 사용</div>
          <div className="text-xs text-muted-foreground mt-1">
            끄면 사전접수 화면에서 이미지 첨부/OCR 입력이 숨겨집니다.
          </div>
          {!hasKey && (
            <div className="text-xs text-red-600 mt-1">API 키가 등록되어 있지 않아 켤 수 없습니다.</div>
          )}
        </div>
        <Switch checked={!!en?.enabled} onCheckedChange={toggle} disabled={!hasKey} className="shrink-0" />
      </div>

      {/* Status */}
      <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {hasKey ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className="h-4 w-4 shrink-0 text-red-600" />}
          {hasKey
            ? <>API 키 등록됨 <span className="font-mono text-muted-foreground">●●●●{status?.key_last4}</span></>
            : <>API 키 미등록</>}
        </div>
        <div className="text-xs text-muted-foreground break-all">
          엔드포인트: <code className="font-mono">{status?.base_url || "https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2"}</code>
        </div>
        <div className="text-xs text-muted-foreground">
          모델: <b>NVIDIA Nemotron-OCR-v2</b> · PNG/JPEG 이미지에서 텍스트 추출
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 flex-wrap">
        <Button onClick={runTest} disabled={testing} size="sm">
          {testing ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> 테스트 중...</> : "연결 테스트"}
        </Button>
        <Button size="sm" variant={editing ? "secondary" : "outline"} onClick={() => setEditing((v) => !v)}>
          {editing ? "취소" : "키 변경 / 수정"}
        </Button>
      </div>

      {/* Edit form */}
      {editing && (
        <div className="rounded-lg border p-4 space-y-3 bg-background">
          <div className="w-full">
            <Label className="text-xs">관리자 비밀번호 (확인)</Label>
            <Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="현재 관리자 비밀번호" className="w-full" />
          </div>
          <div className="w-full">
            <Label className="text-xs">새 API 키 (비워두면 유지)</Label>
            <Input type="password" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="nvapi-..." className="w-full font-mono" />
          </div>
          <div className="w-full">
            <Label className="text-xs">새 엔드포인트 URL (비워두면 유지)</Label>
            <Input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2" className="w-full font-mono text-xs" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={saveConfig} disabled={saving} size="sm">
              {saving ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> 저장 중...</> : "저장"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setEditing(false); setPwd(""); setNewKey(""); setNewUrl(""); }}>취소</Button>
          </div>
          <div className="text-xs text-muted-foreground">
            빈 값은 저장되지 않으며 기존 값이 유지됩니다. 저장된 키는 서버에만 보관되고 마지막 4자리만 표시됩니다.
          </div>
        </div>
      )}

      {result && (
        <div className={`rounded border px-3 py-2 text-sm flex items-start gap-2 ${
          result.ok ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-100" :
                     "border-red-300 bg-red-50 text-red-900 dark:bg-red-900/20 dark:text-red-100"
        }`}>
          {result.ok ? <CheckCircle2 className="h-4 w-4 mt-0.5" /> : <XCircle className="h-4 w-4 mt-0.5" />}
          <div className="break-all">{result.msg}</div>
        </div>
      )}

      <div className="text-xs text-muted-foreground border-t pt-3 space-y-1">
        <div>• API 키/엔드포인트는 서버에만 저장되며, 화면에는 마지막 4자리만 노출됩니다.</div>
        <div>• 사용처: 사전접수 페이지의 이미지 첨부 → 자동 텍스트 추출 → 기존 파서로 명단 추출.</div>
      </div>

      <BackupKeySection status={status} refetchStatus={refetchStatus} />
    </div>
  );
}

function BackupKeySection({
  status,
  refetchStatus,
}: {
  status: { has_backup_key?: boolean; backup_key_last4?: string | null } | undefined;
  refetchStatus: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pwd, setPwd] = useState("");
  const [newKey, setNewKey] = useState("");
  const [saving, setSaving] = useState(false);
  const has = !!status?.has_backup_key;

  const save = async (clear = false) => {
    if (!pwd.trim()) { toast.error("관리자 비밀번호를 입력하세요."); return; }
    if (!clear && !newKey.trim()) { toast.error("새 백업 키를 입력하세요."); return; }
    setSaving(true);
    try {
      await updateOcrBackupKeyFn({ data: { current_admin: pwd, new_key: clear ? "" : newKey } });
      toast.success(clear ? "백업 키를 삭제했습니다" : "백업 키를 저장했습니다");
      setPwd(""); setNewKey(""); setEditing(false);
      await refetchStatus();
    } catch (e: any) {
      toast.error(e?.message ?? "저장 실패");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border-2 border-violet-200 dark:border-violet-900/50 bg-violet-50/50 dark:bg-violet-900/10 p-4 space-y-3 mt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">
          대용량 파서 API 키 <span className="text-xs font-normal text-muted-foreground">(3단계 백업)</span>
        </div>
        <div className="text-xs">
          {has
            ? <span className="text-emerald-700 dark:text-emerald-400">등록됨 <span className="font-mono">nvapi-...{status?.backup_key_last4}</span></span>
            : <span className="text-red-600">미등록</span>}
        </div>
      </div>
      <div className="text-xs text-muted-foreground">
        기본 AI(2단계)가 토큰 초과·오류로 실패할 때만 대용량 모델(<span className="font-mono">nvidia/nemotron-3-ultra-550b-a55b</span>)로 자동 재시도합니다.
        키 값은 서버에만 저장되며, 화면에는 마지막 4자리만 노출됩니다.
      </div>
      {!editing ? (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            {has ? "백업 키 변경" : "백업 키 등록"}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div>
            <Label className="text-xs">관리자 비밀번호</Label>
            <Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="현재 관리자 비밀번호" className="w-full" />
          </div>
          <div>
            <Label className="text-xs">새 백업 API 키</Label>
            <Input type="password" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="nvapi-..." className="w-full font-mono" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save(false)} disabled={saving}>
              {saving ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> 저장 중...</> : "저장"}
            </Button>
            {has && (
              <Button size="sm" variant="destructive" onClick={() => save(true)} disabled={saving}>
                삭제
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setPwd(""); setNewKey(""); }}>취소</Button>
          </div>
        </div>
      )}
    </div>
  );
}



// ----- Dashboard section order -----

function DashboardOrderSummary() {
  const { season } = useActiveSeason();
  const { data: order } = useDashboardOrder(season?.id);
  const eff = order ?? DEFAULT_DASHBOARD_ORDER;
  return (
    <div className="space-y-1">
      {eff.map((k, i) => (
        <div key={k} className="truncate">
          <span className="text-muted-foreground">{i + 1}.</span>{" "}
          <b className="text-foreground">{DASHBOARD_SECTION_LABEL[k]}</b>
        </div>
      ))}
    </div>
  );
}

function DashboardOrderSection() {
  const { season } = useActiveSeason();
  const { data: saved } = useDashboardOrder(season?.id);
  const save = useSaveDashboardOrder(season?.id);
  const [order, setOrder] = useState<DashboardSectionKey[]>(saved ?? DEFAULT_DASHBOARD_ORDER);
  const savedKey = (saved ?? DEFAULT_DASHBOARD_ORDER).join(",");
  useEffect(() => {
    if (saved) setOrder(saved);
  }, [savedKey]);
  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[idx], next[j]] = [next[j], next[idx]];
    setOrder(next);
  };
  const reset = () => setOrder(DEFAULT_DASHBOARD_ORDER);
  const dirty = order.join(",") !== savedKey;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        대시보드 상단부터 순서대로 표시됩니다. 저장 후 새로고침·다른 기기에서도 동일하게 적용됩니다.
      </p>
      <ul className="space-y-2">
        {order.map((k, i) => (
          <li key={k} className="flex items-center gap-2 rounded-md border bg-card px-3 py-2.5">
            <span className="w-6 tabular-nums text-sm text-muted-foreground">{i + 1}.</span>
            <span className="flex-1 font-medium">{DASHBOARD_SECTION_LABEL[k]}</span>
            <Button size="icon" variant="outline" onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로">
              <ChevronUp className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="outline" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label="아래로">
              <ChevronDown className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => save.mutate(order, {
            onSuccess: () => toast.success("순서 저장됨"),
            onError: (e: any) => toast.error(e.message ?? "저장 실패"),
          })}
          disabled={!dirty || save.isPending}
        >
          {save.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
          저장
        </Button>
        <Button variant="outline" onClick={reset} disabled={order.join(",") === DEFAULT_DASHBOARD_ORDER.join(",")}>
          기본값으로
        </Button>
      </div>
    </div>
  );
}

// ----- Nav menu (top tab) order + visibility -----

const NAV_LABEL: Record<string, string> = {
  "/": "대시보드",
  "/homepage-orders": "홈페이지 신청 관리",
  "/pre-registration": "사전접수",
  "/intake-sheet": "접수시트",
  "/registry": "접수 명단",
  "/onsite": "현장접수",
  "/lodgings": "숙소배치",
  "/places": "장소배치",
  "/nametags": "이름표 출력",
  "/rosters": "명단 수정",
  "/bath-coupons": "목욕쿠폰",
  "/receipt": "영수증",
  "/settings": "설정",
};

function NavMenuSummary() {
  const { season } = useActiveSeason();
  const { data: cfg, loading, serverReady } = useNavMenuConfig(season?.id);
  const order = cfg?.order ?? DEFAULT_NAV_ORDER;
  const hidden = new Set(cfg?.hidden ?? []);
  const visible = order.filter((p) => !hidden.has(p));
  if (!cfg) return <div className="text-muted-foreground">{loading ? "메뉴 설정 확인 중…" : "메뉴 설정 확인 필요"}</div>;
  return (
    <div className="tabular-nums">
      <div>표시 <b className="text-foreground">{visible.length}</b> / 전체 {order.length}{!serverReady && <span className="ml-1 text-xs text-muted-foreground">(마지막 확인 기준)</span>}</div>
      {hidden.size > 0 && (
        <div className="truncate">숨김: <b className="text-foreground">
          {Array.from(hidden).map((p) => NAV_LABEL[p] ?? p).join(", ")}
        </b></div>
      )}
    </div>
  );
}

function NavMenuSection() {
  const { season } = useActiveSeason();
  const { data: saved, loading, isFetching, serverReady, refetch } = useNavMenuConfig(season?.id);
  const save = useSaveNavMenuConfig(season?.id);
  const [cfg, setCfg] = useState<NavMenuConfig>(
    saved ?? { order: DEFAULT_NAV_ORDER, hidden: [] },
  );
  const savedKey = JSON.stringify(saved ?? { order: DEFAULT_NAV_ORDER, hidden: [] });
  useEffect(() => {
    if (saved) setCfg(saved);
  }, [savedKey]);

  const hiddenSet = new Set(cfg.hidden);
  const move = (idx: number, dir: -1 | 1) => {
    if (!serverReady) return;
    const j = idx + dir;
    if (j < 0 || j >= cfg.order.length) return;
    const next = [...cfg.order];
    [next[idx], next[j]] = [next[j], next[idx]];
    setCfg({ ...cfg, order: next });
  };
  const toggleHide = (path: string) => {
    if (!serverReady) return;
    if (NAV_PROTECTED_PATHS.has(path)) return;
    const next = hiddenSet.has(path)
      ? cfg.hidden.filter((p) => p !== path)
      : [...cfg.hidden, path];
    // Safety: ensure at least one non-protected tab remains visible
    const remaining = cfg.order.filter((p) => !next.includes(p));
    if (remaining.length === 0) {
      toast.error("최소 하나의 메뉴는 표시되어야 합니다.");
      return;
    }
    setCfg({ ...cfg, hidden: next });
  };
  const reset = () => { if (serverReady) setCfg({ order: DEFAULT_NAV_ORDER, hidden: [] }); };
  const dirty = JSON.stringify(cfg) !== savedKey;

  return (
    <div className="space-y-4">
      {!serverReady && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
        {loading || isFetching ? "최신 메뉴 설정 확인 중 · 편집·저장 잠시 대기" : "메뉴 설정을 불러오지 못했습니다. 다시 불러온 뒤 편집·저장할 수 있습니다."}
        {!loading && !isFetching && <Button variant="outline" onClick={() => void refetch()}>다시 시도</Button>}
      </div>}
      <p className="text-sm text-muted-foreground">
        상단 네비게이션의 순서·표시를 변경합니다. 저장 후 새로고침·다른 기기에서도 유지됩니다.
        각 메뉴의 <b>권한</b>은 그대로 유지되며, 여기서 숨긴 메뉴는 권한이 있어도 화면에서 감춰집니다.
        <br />
        <span className="text-xs">
          ※ <b>대시보드</b>와 <b>설정</b> 메뉴는 안전을 위해 숨길 수 없습니다.
        </span>
      </p>
      {saved && <ul className="space-y-2">
        {cfg.order.map((path, i) => {
          const isHidden = hiddenSet.has(path);
          const protectedItem = NAV_PROTECTED_PATHS.has(path);
          const roles = PAGE_ACCESS[path];
          return (
            <li
              key={path}
              className={cn(
                "flex items-center gap-2 rounded-md border bg-card px-3 py-2.5",
                isHidden && "opacity-60",
              )}
            >
              <span className="w-6 tabular-nums text-sm text-muted-foreground">{i + 1}.</span>
              <span className="flex-1 min-w-0">
                <div className="font-medium truncate">{NAV_LABEL[path] ?? path}</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {path}
                  {roles && (
                    <span className="ml-1">
                      · 권한: {roles.map((r) => r === "admin" ? "관리자" : r === "staff" ? "담당자" : "일반").join("/")}
                    </span>
                  )}
                </div>
              </span>
              <Button
                size="icon"
                variant={isHidden ? "outline" : "secondary"}
                onClick={() => toggleHide(path)}
                disabled={!serverReady || protectedItem || save.isPending}
                title={protectedItem ? "이 메뉴는 숨길 수 없습니다" : isHidden ? "표시" : "숨김"}
                aria-label={isHidden ? "표시" : "숨김"}
              >
                {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button size="icon" variant="outline" onClick={() => move(i, -1)} disabled={!serverReady || save.isPending || i === 0} aria-label="위로">
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="outline" onClick={() => move(i, 1)} disabled={!serverReady || save.isPending || i === cfg.order.length - 1} aria-label="아래로">
                <ChevronDown className="h-4 w-4" />
              </Button>
            </li>
          );
        })}
      </ul>}
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => { if (!serverReady) return; save.mutate(cfg, {
            onSuccess: () => { toast.success("메뉴 설정 저장됨"); },
            onError: (e: any) => toast.error(e.message ?? "저장 실패"),
          }); }}
          disabled={!serverReady || !dirty || save.isPending}
        >
          {save.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
          저장
        </Button>
        <Button
          variant="outline"
          onClick={reset}
          disabled={!serverReady || save.isPending || JSON.stringify(cfg) === JSON.stringify({ order: DEFAULT_NAV_ORDER, hidden: [] })}
        >
          기본값으로
        </Button>
      </div>
    </div>
  );
}


// ----- Places (신규 장소 관리) -----

function PlacesSummary() {
  const { season } = useActiveSeason();
  const { data: places = [] } = useQuery({
    queryKey: ["places-summary", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await (sdb.from as any)("places")
        .select("id, purpose").eq("season_id", season!.id);
      return data ?? [];
    },
  });
  const withPurpose = places.filter((p: any) => p.purpose && String(p.purpose).trim() !== "").length;
  return (
    <div className="tabular-nums">
      <div>총 <b className="text-foreground">{places.length}</b>개 장소</div>
      <div>용도 지정 <b className="text-foreground">{withPurpose}</b> / {places.length}</div>
    </div>
  );
}

function PlacesSection() {
  const { season } = useActiveSeason();
  const qc = useQueryClient();
  useRealtimeInvalidate(["places"], [["places-summary"], ["places-full"], ["places-view"]]);
  const { data: places = [] } = useQuery({
    queryKey: ["places-full", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data } = await (sdb.from as any)("places")
        .select("*").eq("season_id", season!.id).order("created_at");
      return data ?? [];
    },
  });
  const update = useMutation({
    mutationFn: async (row: any) => {
      const { error } = await (sdb.from as any)("places").update({
        name: row.name, purpose: row.purpose, note: row.note,
      }).eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["places-full"] }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (sdb.from as any)("places").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("장소 삭제됨");
      qc.invalidateQueries({ queryKey: ["places-full"] });
    },
    onError: (e: any) => toast.error(e.message ?? "삭제 실패"),
  });
  const [form, setForm] = useState({ name: "", purpose: "", note: "" });
  const add = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("장소명을 입력하세요");
      const { error } = await (sdb.from as any)("places").insert({
        season_id: season!.id,
        name: form.name.trim(),
        purpose: form.purpose.trim() || null,
        note: form.note.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("장소 추가됨");
      setForm({ name: "", purpose: "", note: "" });
      qc.invalidateQueries({ queryKey: ["places-full"] });
    },
    onError: (e: any) => toast.error(e.message ?? "추가 실패"),
  });

  // 지난 시즌 가져오기 초안 — 저장 전까지 현재 시즌에 쓰지 않는다.
  const { isViewingPast } = useActiveSeason();
  const [draft, setDraft] = useState<{ name: string; purpose: string; note: string }[] | null>(null);
  const saveDraft = useMutation({
    mutationFn: async (rows: { name: string; purpose: string; note: string }[]) => {
      if (!season) throw new Error("시즌이 없습니다");
      const clean = rows.filter((r) => r.name.trim());
      const { error: delErr } = await (sdb.from as any)("places").delete().eq("season_id", season.id);
      if (delErr) throw delErr;
      if (clean.length) {
        const { error } = await (sdb.from as any)("places").insert(
          clean.map((r) => ({ season_id: season.id, name: r.name.trim(), purpose: r.purpose.trim() || null, note: r.note.trim() || null })),
        );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("현재 시즌에 장소를 저장했습니다.");
      setDraft(null);
      qc.invalidateQueries({ queryKey: ["places-full"] });
      qc.invalidateQueries({ queryKey: ["places-summary"] });
    },
    onError: (e: any) => toast.error(e.message ?? "저장 실패"),
  });

  if (!season) return <div className="text-sm text-muted-foreground">시즌이 없습니다.</div>;

  if (draft) {
    const set = (i: number, patch: Partial<{ name: string; purpose: string; note: string }>) =>
      setDraft((d) => d!.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-primary/40 bg-primary/5 p-2 text-sm">
          지난 시즌에서 불러온 장소 {draft.length}개입니다. 자유롭게 고친 뒤 <b>저장</b>을 누르면 현재 시즌(<b>{season.name}</b>)의 장소가 이 목록으로 교체됩니다.
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>장소명</TableHead><TableHead>용도</TableHead><TableHead>비고</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {draft.map((r, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="h-8" /></TableCell>
                  <TableCell><Input value={r.purpose} onChange={(e) => set(i, { purpose: e.target.value })} className="h-8" /></TableCell>
                  <TableCell><Input value={r.note} onChange={(e) => set(i, { note: e.target.value })} className="h-8" /></TableCell>
                  <TableCell>
                    <Button size="icon" variant="ghost" aria-label="행 삭제" onClick={() => setDraft((d) => d!.filter((_, idx) => idx !== i))}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setDraft((d) => [...d!, { name: "", purpose: "", note: "" }])}>
            <Plus className="h-3 w-3 mr-1" /> 행 추가
          </Button>
          <div className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => setDraft(null)}>취소</Button>
          <Button size="sm" onClick={() => saveDraft.mutate(draft)} disabled={saveDraft.isPending}>
            {saveDraft.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}저장
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          장소는 숙소와 분리된 자유 공간(예: 세미나실, 식당, 카페)입니다. 용도는 자유롭게 입력하세요.
        </p>
        <SeasonImportButton
          currentSeasonId={season.id}
          what="장소"
          hasCurrentData={places.length > 0}
          disabled={isViewingPast}
          onLoad={async (src) => {
            const { data, error } = await (sdb.from as any)("places").select("name, purpose, note").eq("season_id", src).order("created_at");
            if (error) { toast.error("불러오기에 실패했습니다."); throw error; }
            const rows = (data ?? []).map((p: any) => ({ name: p.name ?? "", purpose: p.purpose ?? "", note: p.note ?? "" }));
            if (!rows.length) { toast.warning("선택한 시즌에 저장된 장소가 없습니다."); return 0; }
            setDraft(rows);
            return rows.length;
          }}
        />
      </div>
      <Card className="p-3 mb-4 bg-muted/30">
        <div className="text-xs font-semibold mb-2">장소 추가</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
          <div>
            <Label className="text-[11px]">장소명</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-8" placeholder="예: 대세미나실" />
          </div>
          <div>
            <Label className="text-[11px]">용도</Label>
            <Input value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="h-8" placeholder="예: 청년부 예배" />
          </div>
          <div>
            <Label className="text-[11px]">비고</Label>
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="h-8" />
          </div>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => add.mutate()} disabled={add.isPending}>
              <Plus className="h-3 w-3 mr-1" /> 장소 추가
            </Button>
          </div>
        </div>
      </Card>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>장소명</TableHead>
              <TableHead>용도</TableHead>
              <TableHead>비고</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {places.map((p: any) => (
              <TableRow key={p.id}>
                <TableCell><Input defaultValue={p.name} onBlur={(e) => update.mutate({ ...p, name: e.target.value })} className="h-8" /></TableCell>
                <TableCell><Input defaultValue={p.purpose ?? ""} onBlur={(e) => update.mutate({ ...p, purpose: e.target.value || null })} className="h-8" /></TableCell>
                <TableCell><Input defaultValue={p.note ?? ""} onBlur={(e) => update.mutate({ ...p, note: e.target.value || null })} className="h-8" /></TableCell>
                <TableCell>
                  <Button size="icon" variant="ghost" onClick={() => {
                    if (confirm(`'${p.name}'을(를) 삭제할까요?`)) remove.mutate(p.id);
                  }}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {places.length === 0 && (
              <TableRow><TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-6">등록된 장소가 없습니다.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
