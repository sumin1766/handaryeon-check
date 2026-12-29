import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getHomepageLodgingSummary } from "@/lib/imweb-orders.functions";
import { getSessionPassword } from "@/lib/session-password";
import { LodgingGenderPlanner } from "@/components/lodging-gender-planner";
import { LodgingToilorReference } from "@/components/lodging-toilor-reference";
import { summarizeToilorRooms } from "@/lib/lodging-toilor-reference";
import { AppShell, GenderBadge } from "@/components/app-shell";
import { useActiveSeason } from "@/lib/use-active-season";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sdb } from "@/lib/secure-db";
import { fetchAll } from "@/lib/fetch-all";
import { resilientQueryCache, writeCachedData } from "@/lib/query-session-cache";
import { useRealtimeInvalidate } from "@/lib/use-realtime";
import { RefreshButton } from "@/components/refresh-button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { num } from "@/lib/format";
import { X, ChevronDown, ChevronUp, Download, Copy, Check, Pencil, ArrowUp, ArrowDown, Save, Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { downloadRowsAsXlsx } from "@/lib/export-xlsx";
import { sortLodgings } from "@/lib/lodging-sort";
import { calculateLodgingSimulation, type SimulationResult } from "@/lib/lodging-soft-target";
import { DEFAULT_LODGING_SIMULATION_RATE, groupRegisteredLodging, projectSimulationPeople, validSimulationRate, calculateEstimatedLodgingGroups, homepageRatioBasis, hasHomepageLodgingSource, hasConfirmedLodgingRatio, type HomepageLodgingSummary, type EstimatedLodgingGroups } from "@/lib/lodging-simulation";

// 배치률 1차 목표선 — 필요 시 여기만 조정
const TARGET_PCT = 80;

export const Route = createFileRoute("/lodgings")({
  head: () => ({ meta: [
    { title: "숙소배치 — 한다련 캠프" },
    { name: "description", content: "캠프 숙소와 참석자 숙박 배정을 확인합니다." },
    { property: "og:title", content: "숙소배치 — 한다련 캠프" },
    { property: "og:description", content: "캠프 숙소와 참석자 숙박 배정을 확인합니다." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: LodgingsPage,
});

type DragPayload = { churchId: string; gender: "M" | "F" };
type MultiDragPayload = { multi: true; items: DragPayload[] };
type LodgingsPageData = { lodgings: any[]; churches: any[]; people: any[] };
type SimulationBasis = "homepage" | "roster";
type Scenario = { basis: SimulationBasis; homepage: HomepageLodgingSummary | null; estimate: EstimatedLodgingGroups | null; seasonId: string; source: LodgingsPageData; manualOrder: boolean; result: SimulationResult; nonLodging: number; calculatedAt: number };
const parseRate = (raw: string) => /^\d{1,3}$/.test(raw) && validSimulationRate(Number(raw)) ? Number(raw) : null;
const rateDraftValid = (draft: Record<string, string>) => Object.values(draft).every(x => parseRate(x) !== null);
const parsedRates = (draft: Record<string, string>) => Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, Number(value)]));
const ownDraft = (draft: Record<string, string>, key: string, fallback: string) => Object.hasOwn(draft, key) ? draft[key] : fallback;

function LodgingsPage() {
  const { season, activeSeason } = useActiveSeason();
  const loadHomepage = useServerFn(getHomepageLodgingSummary);
  const qc = useQueryClient();
  useRealtimeInvalidate(["lodgings", "people", "churches"], [["lodgings-page", season?.id]]);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"actual" | "simulation">("actual");
  const simulationMode = view === "simulation";
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [basis, setBasis] = useState<SimulationBasis>("homepage");
  const estimateMode = simulationMode && basis === "homepage";
  const homepageAllowed = !!season && season.id === activeSeason?.id;
  const homepage = useQuery({
    queryKey: ["lodging-simulation-homepage", season?.id],
    enabled: simulationMode && homepageAllowed,
    queryFn: async () => {
      if (!homepageAllowed || !season) throw new Error("활성 시즌의 홈페이지 신청만 계산할 수 있습니다.");
      return loadHomepage({data:{password:getSessionPassword() ?? "",seasonId:season.id}});
    },
    retry:false, staleTime:0,
  });
  const [buildingDraft, setBuildingDraft] = useState<Record<string, string>>({});
  const [roomDraft, setRoomDraft] = useState<Record<string, string>>({});
  const [allRate, setAllRate] = useState(String(DEFAULT_LODGING_SIMULATION_RATE));
  const [calculating, setCalculating] = useState(false);
  const [calculationError, setCalculationError] = useState<string | null>(null);
  const viewRevision = useRef(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [flipped, setFlipped] = useState<string | null>(null); // `${churchId}:${gender}`
  const [pickMode, setPickMode] = useState<DragPayload | null>(null);
  const retryRef = useRef<Set<string>>(new Set()); // `${churchId}:${gender}:${lodgingId}` previously warned
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const roomRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [notesOpen, setNotesOpen] = useState(false);
  const [sortMode, setSortMode] = useState<"name" | "count-desc" | "count-asc">("count-desc");
  const [copied, setCopied] = useState(false);
  // 다중 선택 (미배치 교회 카드) — key = `${churchId}:${gender}`
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const lastClickRef = useRef<{ section: "M" | "F"; key: string } | null>(null);
  // 정원 초과 배치 확인 대상
  type PendingAssign =
    | { kind: "single"; payload: DragPayload; lodging: any; incoming: number; remain: number }
    | { kind: "multi"; payloads: DragPayload[]; lodging: any; incoming: number; remain: number };
  const [pending, setPending] = useState<PendingAssign | null>(null);
  const lodgingsKey = ["lodgings-page", season?.id] as const;


  const { data, refetch, isFetching, isError, isLoading } = useQuery<LodgingsPageData>({
    queryKey: lodgingsKey,
    enabled: !!season?.id,
    queryFn: async () => {
      const lodgings = await fetchAll<any>("lodgings", (q) => q.select("*").eq("season_id", season!.id).order("sort_order"));
      const churches = await fetchAll<any>("churches", (q) => q.select("id, name, denomination, memo").eq("season_id", season!.id));
      const ids = churches.map((c: any) => c.id);
      const people = [];
      // A bounded IN filter and all pages prevent omitted registrants when the camp grows.
      for (let i = 0; i < ids.length; i += 100) {
        people.push(...await fetchAll<any>("people", (q) => q.select("*").in("church_id", ids.slice(i, i + 100))));
      }
      const result = { lodgings, churches, people };
      writeCachedData(lodgingsKey, result);
      return result;
    },
    ...resilientQueryCache<LodgingsPageData>(lodgingsKey),
  });

  // Reference counts are based on current lodging records, never on simulated people.
  const toilorSummary = useMemo(() => !isError && data ? summarizeToilorRooms(data.lodgings) : undefined, [data, isError]);

  // Simulation owns its snapshot; realtime updates never silently alter a calculated result.
  const activeScenario = simulationMode && scenario?.seasonId === season?.id && scenario?.basis === basis ? scenario : null;
  const displayData = activeScenario?.source ?? data;
  const rawLodgings: any[] = displayData?.lodgings ?? [];
  const churches: any[] = displayData?.churches ?? [];
  const people: any[] = useMemo(() => simulationMode
    ? estimateMode ? [] : projectSimulationPeople(displayData?.people ?? [], activeScenario?.result ?? null)
    : displayData?.people ?? [], [simulationMode, estimateMode, displayData, activeScenario]);
  const resultRooms = useMemo(() => new Map(activeScenario?.result.rooms.map(r => [r.roomId, r]) ?? []), [activeScenario]);
  const rosterCounts = useMemo(() => groupRegisteredLodging(data?.people ?? [], new Map<string, string>()), [data]);
  const homepageAvailable = homepageAllowed && !homepage.isError && hasHomepageLodgingSource(homepage.data);
  const estimateAvailable = homepageAvailable && hasConfirmedLodgingRatio(homepage.data);
  const estimatePreview = estimateAvailable ? calculateEstimatedLodgingGroups(homepage.data!.lodging, homepageRatioBasis(homepage.data!)) : null;
  useEffect(() => {
    viewRevision.current++;
    setScenario(null); setBuildingDraft({}); setRoomDraft({}); setCalculationError(null); setCalculating(false);
    setBasis("homepage"); setView("actual"); setSearch(""); setSelected(null); setPickMode(null); setFlipped(null); setPending(null); setSelectedKeys(new Set());
    setOrderEditMode(false); setOrderDraft(null); setDragOver(null); setHighlightId(null); lastClickRef.current = null; setAllRate(String(DEFAULT_LODGING_SIMULATION_RATE));
  }, [season?.id]);

  // 시즌별 "숙소 순서 수동 지정 여부" 플래그
  const { data: settingsRow, refetch: refetchSettings, isError: settingsError } = useQuery({
    queryKey: ["app_settings-lodging-order", season?.id],
    enabled: !!season?.id,
    queryFn: async () => {
      const { data, error } = await (sdb.from as any)("app_settings")
        .select("season_id, lodging_manual_order")
        .eq("season_id", season!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { season_id: string; lodging_manual_order: boolean } | null;
    },
  });
  const manualOrder = activeScenario?.manualOrder ?? !!settingsRow?.lodging_manual_order;

  // 편집 모드 (숙소 순서 조정)
  const [orderEditMode, setOrderEditMode] = useState(false);
  const [orderDraft, setOrderDraft] = useState<string[] | null>(null);

  // 편집 모드에서는 draft 순서로 정렬. 아니면 manual 여부에 따라 자동/수동.
  const lodgings: any[] = useMemo(() => {
    if (orderEditMode && orderDraft) {
      const map = new Map(rawLodgings.map((l: any) => [l.id, l]));
      const out: any[] = [];
      for (const id of orderDraft) {
        const l = map.get(id);
        if (l) { out.push(l); map.delete(id); }
      }
      // 새로 추가된 항목이 있으면 뒤에 파생 정렬로 붙임
      if (map.size > 0) out.push(...sortLodgings(Array.from(map.values()), false));
      return out;
    }
    return sortLodgings(rawLodgings, manualOrder);
  }, [rawLodgings, manualOrder, orderEditMode, orderDraft]);

  // 편집 진입 시 현재 순서를 draft로 스냅샷
  useEffect(() => {
    if (orderEditMode && !orderDraft) {
      setOrderDraft(sortLodgings(rawLodgings, manualOrder).map((l: any) => l.id));
    }
    if (!orderEditMode && orderDraft) {
      setOrderDraft(null);
    }
  }, [orderEditMode, orderDraft, rawLodgings, manualOrder]);

  const moveDraft = (id: string, dir: -1 | 1) => {
    if (simulationMode) return;
    setOrderDraft((prev) => {
      if (!prev) return prev;
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      // 층/건물 경계 없이 전체 리스트에서 자유롭게 스왑
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };


  const saveOrder = useMutation({
    mutationFn: async () => {
      if (simulationMode || !orderDraft || !season) return;
      // 각 숙소에 sort_order = 인덱스+1 부여
      for (let i = 0; i < orderDraft.length; i++) {
        const id = orderDraft[i];
        const { error } = await sdb.from("lodgings").update({ sort_order: i + 1 }).eq("id", id);
        if (error) throw error;
      }
      // upsert app_settings row (season_id PK)
      const { error: upErr } = await (sdb.from as any)("app_settings")
        .upsert({ season_id: season.id, lodging_manual_order: true }, { onConflict: "season_id" });
      if (upErr) throw upErr;
    },
    onSuccess: () => {
      toast.success("숙소 순서가 저장되었습니다.");
      setOrderEditMode(false);
      setOrderDraft(null);
      qc.invalidateQueries({ queryKey: ["lodgings-page"] });
      qc.invalidateQueries({ queryKey: ["app_settings-lodging-order"] });
      qc.invalidateQueries({ queryKey: ["lodgings-settings-full"] });
    },
    onError: (e: any) => toast.error(e.message ?? "저장 실패"),
  });

  const resetOrderAuto = useMutation({
    mutationFn: async () => {
      if (simulationMode || !season) return;
      const { error } = await (sdb.from as any)("app_settings")
        .upsert({ season_id: season.id, lodging_manual_order: false }, { onConflict: "season_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("자동 정렬로 되돌렸습니다.");
      setOrderEditMode(false);
      setOrderDraft(null);
      qc.invalidateQueries({ queryKey: ["app_settings-lodging-order"] });
    },
    onError: (e: any) => toast.error(e.message ?? "실패"),
  });
  const churchMap = useMemo(
    () => new Map<string, string>(churches.map((c: any) => [c.id, c.denomination ? `${c.name}(${c.denomination})` : c.name])),
    [churches],
  );

  const peopleByLodging = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const p of people) if (p.lodging_id) {
      const arr = m.get(p.lodging_id) ?? []; arr.push(p); m.set(p.lodging_id, arr);
    }
    return m;
  }, [people]);

  // Unassigned (lodging=true && !lodging_id) grouped by church+gender
  const unassignedGroups = useMemo(() => {
    const byKey = new Map<string, { churchId: string; gender: "M" | "F"; persons: any[] }>();
    for (const p of people) {
      if (!p.lodging || p.lodging_id) continue;
      if (simulationMode && p.gender !== "M" && p.gender !== "F") continue;
      const g = p.gender === "F" ? "F" : "M";
      const key = `${p.church_id}:${g}`;
      const e = byKey.get(key) ?? { churchId: p.church_id, gender: g as "M" | "F", persons: [] as any[] };
      e.persons.push(p);
      byKey.set(key, e);
    }
    return Array.from(byKey.values());
  }, [people, simulationMode]);

  // Sort unassigned groups per selected mode (render-order only; source data unchanged).
  const sortGroups = useCallback(
    (arr: { churchId: string; gender: "M" | "F"; persons: any[] }[]) => {
      const copy = [...arr];
      if (sortMode === "name") {
        copy.sort((a, b) =>
          (churchMap.get(a.churchId) ?? "").localeCompare(churchMap.get(b.churchId) ?? "", "ko"),
        );
      } else if (sortMode === "count-desc") {
        copy.sort((a, b) => b.persons.length - a.persons.length);
      } else {
        copy.sort((a, b) => a.persons.length - b.persons.length);
      }
      return copy;
    },
    [sortMode, churchMap],
  );
  const unassignedM = sortGroups(unassignedGroups.filter((g) => g.gender === "M"));
  const unassignedF = sortGroups(unassignedGroups.filter((g) => g.gender === "F"));
  const unMCount = estimateMode ? activeScenario?.result.unassigned.M ?? 0 : unassignedM.reduce((s, g) => s + g.persons.length, 0);
  const unFCount = estimateMode ? activeScenario?.result.unassigned.F ?? 0 : unassignedF.reduce((s, g) => s + g.persons.length, 0);

  // Churches whose registration memo (교회 단위 비고) is non-blank — batch check before placement.
  const notesByChurch = useMemo(() => {
    return churches
      .map((c: any) => ({
        churchId: c.id as string,
        label: (c.denomination ? `${c.name}(${c.denomination})` : c.name) as string,
        memo: (c.memo ?? "").trim(),
      }))
      .filter((c) => c.memo.length > 0)
      .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  }, [churches]);

  const totalCap = lodgings.filter((l: any) => l.active).reduce((s: number, l: any) => s + l.capacity, 0);
  const displayedGender = (l: any) => simulationMode ? resultRooms.get(l.id)?.gender ?? l.gender : l.gender;
  const totalCapM = lodgings.filter((l: any) => l.active && displayedGender(l) === "M").reduce((s: number, l: any) => s + l.capacity, 0);
  const totalCapF = lodgings.filter((l: any) => l.active && displayedGender(l) === "F").reduce((s: number, l: any) => s + l.capacity, 0);
  const roomOccupied = (id: string) => estimateMode ? resultRooms.get(id)?.occupied ?? 0 : peopleByLodging.get(id)?.length ?? 0;
  const totalAssigned = lodgings.reduce((s: number, l: any) => s + roomOccupied(l.id), 0);
  const totalAssignedM = estimateMode ? activeScenario?.result.assigned.M ?? 0 : people.filter((p: any) => p.lodging_id && p.gender === "M").length;
  const totalAssignedF = estimateMode ? activeScenario?.result.assigned.F ?? 0 : people.filter((p: any) => p.lodging_id && p.gender === "F").length;
  const pctAll = totalCap > 0 ? (totalAssigned / totalCap) * 100 : 0;
  const pctM = totalCapM > 0 ? (totalAssignedM / totalCapM) * 100 : 0;
  const pctF = totalCapF > 0 ? (totalAssignedF / totalCapF) * 100 : 0;
  const targetAll = simulationMode && activeScenario ? (totalCap ? activeScenario.result.targetBeds / totalCap * 100 : 0) : TARGET_PCT;
  const genderTarget = (gender: "M" | "F", cap: number) => simulationMode && activeScenario && cap > 0 ? lodgings.filter(l => l.active && displayedGender(l) === gender).reduce((sum, l) => sum + (resultRooms.get(l.id)?.targetBeds ?? 0), 0) / cap * 100 : TARGET_PCT;
  const reachedGoal = pctAll >= targetAll;

  const groups = useMemo(() => {
    const g: Record<string, Record<string, any[]>> = {};
    for (const l of lodgings) {
      const b = l.building ?? "기타";
      const f = l.floor ?? "-";
      g[b] = g[b] ?? {};
      g[b][f] = g[b][f] ?? [];
      g[b][f].push(l);
    }
    return g;
  }, [lodgings]);

  // 통합 검색 → 사람 이름 + 교회명. 배정된 방(roomIds)과 미배치 매치를 함께 반환.
  const searchHits = useMemo(() => {
    const q = search.trim();
    if (!q) return null;
    const matchedChurchIds = new Set<string>(
      churches
        .filter((c: any) => {
          const name = (c.name ?? "").trim();
          const label = c.denomination ? `${name}(${c.denomination})` : name;
          return name.includes(q) || label.includes(q);
        })
        .map((c: any) => c.id),
    );
    const matched = people.filter((p: any) => {
      const nameHit = p.name && String(p.name).trim().includes(q);
      const churchHit = matchedChurchIds.has(p.church_id);
      return nameHit || churchHit;
    });
    const assigned = matched.filter((p: any) => p.lodging_id);
    const unassigned = matched.filter((p: any) => !p.lodging_id);
    const roomIds = new Set<string>(assigned.map((p: any) => p.lodging_id));
    return { matches: matched, assigned, unassigned, roomIds, matchedChurchIds };
  }, [search, people, churches]);
  // 호환 alias (아래 카드 렌더링에서 사용)
  const nameSearchHits = searchHits;

  const focusRoom = (id: string) => {
    setHighlightId(id);
    const el = roomRefs.current.get(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 2500);
  };

  const performAssign = useCallback(async (payload: DragPayload, lodging: any, mode: "ask" | "over" | "split" = "ask") => {
    if (simulationMode) return;
    const group = unassignedGroups.find((g) => g.churchId === payload.churchId && g.gender === payload.gender);
    if (!group || group.persons.length === 0) return;

    // Gender check
    if (lodging.gender && lodging.gender !== payload.gender) {
      const key = `${payload.churchId}:${payload.gender}:${lodging.id}`;
      if (!retryRef.current.has(key)) {
        retryRef.current.add(key);
        toast.warning(`성별이 다른 방입니다 (${lodging.gender === "M" ? "남성" : "여성"} 방). 다시 시도하면 강제 배정됩니다.`);
        return;
      }
      retryRef.current.delete(key);
    }

    // Capacity
    const current = peopleByLodging.get(lodging.id)?.length ?? 0;
    const remain = Math.max(0, (lodging.capacity ?? 0) - current);
    const incoming = group.persons.length;
    const hasCap = lodging.capacity > 0;
    const isOverflow = hasCap && incoming > remain;

    if (isOverflow && mode === "ask") {
      setPending({ kind: "single", payload, lodging, incoming, remain });
      return;
    }

    // Decide slots
    let slots: number;
    if (!hasCap) slots = incoming;
    else if (mode === "over") slots = incoming; // 초과 허용 — 전원 배정
    else slots = Math.min(remain, incoming); // split (또는 초과 아님)

    if (slots === 0) {
      toast.error("남은 자리가 없습니다.");
      return;
    }
    const ids = group.persons.slice(0, slots).map((p) => p.id);
    const { error } = await sdb.from("people").update({ lodging_id: lodging.id, lodging: true }).in("id", ids);
    if (error) return toast.error(error.message);
    const leftover = incoming - slots;
    const overNote = mode === "over" && isOverflow ? ` · 초과 ${incoming - remain}명` : "";
    toast.success(`${churchMap.get(payload.churchId)} · ${payload.gender === "M" ? "남" : "여"} ${slots}명 배정${leftover ? ` (잔여 ${leftover}명)` : ""}${overNote}`);
    qc.invalidateQueries({ queryKey: ["lodgings-page"] });
  }, [unassignedGroups, peopleByLodging, churchMap, qc, simulationMode]);

  const performAssignMulti = useCallback(async (payloads: DragPayload[], lodging: any, mode: "ask" | "over" | "split" = "ask") => {
    if (simulationMode) return;
    // Dedupe payloads by key
    const seen = new Set<string>();
    const uniq = payloads.filter((p) => {
      const k = `${p.churchId}:${p.gender}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // 성별 방 정책: 성별 지정된 방이면 다른 성별 교회는 제외 (기존 단일 드래그의 정책과 정합)
    let effective = uniq;
    if (lodging.gender) {
      const before = effective.length;
      effective = effective.filter((p) => p.gender === lodging.gender);
      const excluded = before - effective.length;
      if (excluded > 0 && mode === "ask") {
        toast.warning(`${lodging.gender === "M" ? "남성" : "여성"} 방 — 다른 성별 ${excluded}개 교회 제외`);
      }
    }
    if (effective.length === 0) return;

    // Compute totals for overflow decision
    const current = peopleByLodging.get(lodging.id)?.length ?? 0;
    const hasCap = lodging.capacity > 0;
    const remain = hasCap ? Math.max(0, lodging.capacity - current) : Number.POSITIVE_INFINITY;
    let incomingTotal = 0;
    for (const p of effective) {
      const grp = unassignedGroups.find((g) => g.churchId === p.churchId && g.gender === p.gender);
      if (grp) incomingTotal += grp.persons.length;
    }
    const isOverflow = hasCap && incomingTotal > remain;

    if (isOverflow && mode === "ask") {
      setPending({ kind: "multi", payloads: effective, lodging, incoming: incomingTotal, remain: remain as number });
      return;
    }

    let remaining = mode === "over" ? Number.POSITIVE_INFINITY : remain;
    const ids: string[] = [];
    let assignedCount = 0;
    let leftover = 0;
    let assignedGroups = 0;
    for (const p of effective) {
      const grp = unassignedGroups.find((g) => g.churchId === p.churchId && g.gender === p.gender);
      if (!grp || grp.persons.length === 0) continue;
      const take = remaining === Number.POSITIVE_INFINITY ? grp.persons.length : Math.min(remaining, grp.persons.length);
      if (take > 0) {
        ids.push(...grp.persons.slice(0, take).map((x) => x.id));
        assignedCount += take;
        assignedGroups += 1;
        if (remaining !== Number.POSITIVE_INFINITY) remaining -= take;
      }
      leftover += grp.persons.length - take;
      if (remaining === 0 && mode !== "over") break;
    }
    if (ids.length === 0) {
      toast.error("남은 자리가 없습니다.");
      return;
    }
    const { error } = await sdb.from("people").update({ lodging_id: lodging.id, lodging: true }).in("id", ids);
    if (error) return toast.error(error.message);
    const overNote = mode === "over" && isOverflow ? ` · 초과 ${incomingTotal - (remain as number)}명` : "";
    toast.success(`${assignedGroups}개 교회 · ${assignedCount}명 배정${leftover ? ` (잔여 ${leftover}명)` : ""}${overNote}`);
    setSelectedKeys(new Set());
    lastClickRef.current = null;
    qc.invalidateQueries({ queryKey: ["lodgings-page"] });
  }, [unassignedGroups, peopleByLodging, churchMap, qc, simulationMode]);

  // 선택 요약 (선택된 교회 수 / 남·여 인원)
  const selectionSummary = useMemo(() => {
    if (selectedKeys.size === 0) return null;
    let m = 0, f = 0;
    for (const key of selectedKeys) {
      const g = unassignedGroups.find((x) => `${x.churchId}:${x.gender}` === key);
      if (!g) continue;
      if (g.gender === "M") m += g.persons.length;
      else f += g.persons.length;
    }
    return { count: selectedKeys.size, m, f, total: m + f };
  }, [selectedKeys, unassignedGroups]);

  // Prune stale selections when groups change (e.g., after assignment)
  const validKeys = useMemo(
    () => new Set(unassignedGroups.map((g) => `${g.churchId}:${g.gender}`)),
    [unassignedGroups],
  );
  if (selectedKeys.size > 0) {
    let stale = false;
    for (const k of selectedKeys) if (!validKeys.has(k)) { stale = true; break; }
    if (stale) {
      // Defer to avoid setState during render
      queueMicrotask(() => {
        setSelectedKeys((prev) => {
          const next = new Set<string>();
          for (const k of prev) if (validKeys.has(k)) next.add(k);
          return next;
        });
      });
    }
  }

  const handleCardSelect = useCallback((section: "M" | "F", sortedKeys: string[], key: string, e: React.MouseEvent) => {
    if (simulationMode) return;
    const isRange = e.shiftKey && lastClickRef.current && lastClickRef.current.section === section;
    const isMulti = e.ctrlKey || e.metaKey;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (isRange) {
        const anchor = lastClickRef.current!.key;
        const i1 = sortedKeys.indexOf(anchor);
        const i2 = sortedKeys.indexOf(key);
        if (i1 !== -1 && i2 !== -1) {
          const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
          for (let i = lo; i <= hi; i++) next.add(sortedKeys[i]);
        } else {
          next.has(key) ? next.delete(key) : next.add(key);
        }
      } else if (isMulti) {
        next.has(key) ? next.delete(key) : next.add(key);
      } else {
        // Plain click / touch tap → 토글
        next.has(key) ? next.delete(key) : next.add(key);
      }
      return next;
    });
    if (!isRange) lastClickRef.current = { section, key };
  }, [simulationMode]);


  // 숙소별 교회 그룹핑 → CSV/엑셀 출력용 행
  const exportRows = useMemo(() => {
    const rows: {
      숙소: string;
      건물: string;
      층: string;
      성별: string;
      교회: string;
      남: number;
      여: number;
      인원: number;
    }[] = [];
    const sortedLodgings = [...lodgings].sort((a: any, b: any) => {
      const ab = String(a.building ?? "");
      const bb = String(b.building ?? "");
      if (ab !== bb) return ab.localeCompare(bb, "ko");
      const af = String(a.floor ?? "");
      const bf = String(b.floor ?? "");
      if (af !== bf) return af.localeCompare(bf, "ko");
      return String(a.name ?? "").localeCompare(String(b.name ?? ""), "ko");
    });
    for (const l of sortedLodgings) {
      const ps = peopleByLodging.get(l.id) ?? [];
      if (ps.length === 0) continue;
      const byChurch = new Map<string, any[]>();
      for (const p of ps) {
        const arr = byChurch.get(p.church_id) ?? [];
        arr.push(p);
        byChurch.set(p.church_id, arr);
      }
      const entries = Array.from(byChurch.entries()).sort((a, b) =>
        (churchMap.get(a[0]) ?? "").localeCompare(churchMap.get(b[0]) ?? "", "ko"),
      );
      for (const [cid, arr] of entries) {
        const m = arr.filter((p: any) => p.gender === "M").length;
        const f = arr.filter((p: any) => p.gender === "F").length;
        rows.push({
          숙소: l.name ?? "",
          건물: l.building ?? "",
          층: String(l.floor ?? ""),
          성별: l.gender === "M" ? "남" : l.gender === "F" ? "여" : "",
          교회: churchMap.get(cid) ?? "",
          남: m,
          여: f,
          인원: arr.length,
        });
      }
    }
    return rows;
  }, [lodgings, peopleByLodging, churchMap]);

  const downloadExcel = () => {
    if (simulationMode) return;
    if (exportRows.length === 0) {
      toast.error("배치된 인원이 없습니다.");
      return;
    }
    downloadRowsAsXlsx(exportRows, "숙소별 배치", `${season?.name ?? "숙소"}_숙소배치.xlsx`);
  };

  const copyCsv = async () => {
    if (simulationMode) return;
    if (exportRows.length === 0) {
      toast.error("배치된 인원이 없습니다.");
      return;
    }
    const escape = (v: string | number) =>
      String(v ?? "").replace(/\t/g, " ").replace(/\r?\n/g, " ");
    const headers = ["숙소", "건물", "층", "성별", "교회", "남", "여", "인원"];
    const header = headers.join("\t");
    const body = exportRows
      .map((r) => [r.숙소, r.건물, r.층, r.성별, r.교회, r.남, r.여, r.인원].map(escape).join("\t"))
      .join("\n");
    const text = `${header}\n${body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("복사됨 — 구글 시트에 붙여넣으세요");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        toast.success("복사됨");
        setTimeout(() => setCopied(false), 1800);
      } catch {
        toast.error("복사 실패");
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const switchView = (next: "actual" | "simulation") => {
    viewRevision.current++;
    if (next === "simulation") setBasis(homepageAllowed ? "homepage" : "roster");
    setView(next); setScenario(null); setCalculationError(null); setCalculating(false);
    setSearch(""); setSelected(null); setDragOver(null); setFlipped(null); setPickMode(null); setPending(null);
    setSelectedKeys(new Set()); lastClickRef.current = null; setOrderEditMode(false); setOrderDraft(null);
    setHighlightId(null);
  };
  const clearResult = () => { setScenario(null); setCalculationError(null); setSelected(null); setSearch(""); };
  const changeBasis = (next: SimulationBasis) => { if (calculating) return; clearResult(); setBasis(next); };
  const setBuildingRate = (building: string, value: string) => { clearResult(); setBuildingDraft(prev => ({ ...prev, [building]: value })); };
  const setRoomRate = (id: string, value: string) => { clearResult(); setRoomDraft(prev => { const next = { ...prev }; if (value === "") delete next[id]; else next[id] = value; return next; }); };
  const applyAllRate = () => {
    if (parseRate(allRate) === null) return;
    clearResult(); setBuildingDraft(Object.fromEntries([...new Set((data?.lodgings ?? []).map(l => l.building ?? "기타"))].map(key => [key, allRate])));
    setRoomDraft({});
  };
  const calculate = async () => {
    if (!simulationMode || !season || calculating || !rateDraftValid(buildingDraft) || !rateDraftValid(roomDraft)) return;
    const revision = ++viewRevision.current;
    const seasonId = season.id;
    setCalculating(true); setCalculationError(null); setScenario(null); setSearch(""); setSelected(null);
    try {
      // Calculate only with a fresh successful read; never turn a failed/partial query into zero registrants.
      const [fresh, freshSettings, freshHomepage] = await Promise.all([refetch({ throwOnError: true }), refetchSettings({ throwOnError: true }), basis === "homepage" ? (homepageAllowed ? homepage.refetch({throwOnError:true}) : Promise.reject(new Error("활성 시즌 홈페이지 자료가 없습니다. 등록 명단 기준을 선택해 주세요."))) : Promise.resolve(null)]);
      if (!fresh.data || fresh.isError || freshSettings.isError) throw new Error("등록 명단 또는 숙소를 조회하지 못했습니다.");
      if (viewRevision.current !== revision) return;
      const source = fresh.data;
      const manual = !!freshSettings.data?.lodging_manual_order;
      const labels = new Map<string, string>(source.churches.map(c => [c.id, c.denomination ? `${c.name}(${c.denomination})` : c.name]));
      const registered = groupRegisteredLodging(source.people, labels);
      const home = freshHomepage?.data;
      if (basis === "homepage" && (!hasHomepageLodgingSource(home) || freshHomepage?.isError)) throw new Error("홈페이지 신청 자료를 확인할 수 없습니다. 등록 명단 기준으로 계산할 수 있습니다.");
      const estimate = basis === "homepage" && home ? calculateEstimatedLodgingGroups(home.lodging, homepageRatioBasis(home)) : null;
      const result = calculateLodgingSimulation(sortLodgings(source.lodgings, manual), estimate?.groups ?? registered.groups, parsedRates(buildingDraft), parsedRates(roomDraft));
      setScenario({ basis, homepage: home ?? null, estimate, seasonId, source, manualOrder: manual, result, nonLodging: registered.nonLodging, calculatedAt: Date.now() });
    } catch (err) {
      if (viewRevision.current === revision) setCalculationError(err instanceof Error ? err.message : "최신 명단을 조회하지 못했습니다. 다시 시도해 주세요.");
    } finally { if (viewRevision.current === revision) setCalculating(false); }
  };

  if (!season) return <AppShell><div className="text-sm text-muted-foreground">시즌이 없습니다.</div></AppShell>;

  const selectedLodging = selected ? lodgings.find((l: any) => l.id === selected) : null;
  const selectedPeople = selected ? (peopleByLodging.get(selected) ?? []) : [];

  const renderRoom = (l: any) => {
    const ps = peopleByLodging.get(l.id) ?? [];
    const occupied = roomOccupied(l.id);
    const pctRaw = l.capacity ? (occupied / l.capacity) * 100 : 0;
    const pct = Math.min(100, pctRaw);
    const over = l.capacity > 0 && occupied > l.capacity;
    const overBy = over ? occupied - l.capacity : 0;
    const gender = displayedGender(l);
    const projectedRoom = resultRooms.get(l.id);
    const toilor = !simulationMode && !orderEditMode ? toilorSummary?.knownById.get(l.id) : undefined;
    const cls = gender === "M" ? "lodging-male" : gender === "F" ? "lodging-female" : "lodging-none";
    const isDragOver = dragOver === l.id;
    const canPick = pickMode && (l.capacity ?? 0) - ps.length > 0;
    const blink = pickMode ? canPick ? "lodging-blink" : "" : "";
    const dim =
      (nameSearchHits && !nameSearchHits.roomIds.has(l.id)) ||
      (pickMode && !canPick);
    const highlight =
      highlightId === l.id ||
      (nameSearchHits && nameSearchHits.roomIds.has(l.id))
        ? "lodging-highlight"
        : "";
    return (
      <button
        key={l.id}
        ref={(el) => { if (el) roomRefs.current.set(l.id, el); else roomRefs.current.delete(l.id); }}
        onClick={() => {
          if (orderEditMode) return;
          if (simulationMode) { setSelected(l.id); return; }
          if (pickMode) {
            if (!canPick) return;
            performAssign(pickMode, l);
            setPickMode(null);
            setFlipped(null);
          } else {
            setSelected(l.id);
          }
        }}
        onDragOver={(e) => { if (simulationMode || orderEditMode) return; e.preventDefault(); setDragOver(l.id); }}
        onDragLeave={() => { if (simulationMode || orderEditMode) return; setDragOver((d) => (d === l.id ? null : d)); }}
        onDrop={(e) => {
          if (simulationMode || orderEditMode) return;
          e.preventDefault();
          setDragOver(null);
          try {
            const raw = e.dataTransfer.getData("application/json");
            if (!raw) return;
            const parsed = JSON.parse(raw) as DragPayload | MultiDragPayload;
            if ((parsed as MultiDragPayload).multi) {
              performAssignMulti((parsed as MultiDragPayload).items, l);
            } else {
              performAssign(parsed as DragPayload, l);
            }
          } catch { /* ignore */ }
        }}
        className={`group relative rounded-md border-2 p-3 text-left transition hover:shadow-md ${cls} ${!l.active ? "opacity-40" : ""} ${isDragOver ? "ring-2 ring-primary" : ""} ${blink} ${highlight} ${dim ? "opacity-40" : ""} ${orderEditMode ? "ring-2 ring-primary/40 cursor-default" : ""}`}
      >
        {orderEditMode && (
          <div className="absolute top-1 right-1 flex gap-0.5 z-10">
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); moveDraft(l.id, -1); }}
              className="inline-flex items-center justify-center h-6 w-6 rounded border bg-background hover:bg-accent"
              aria-label="위로"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </span>
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); moveDraft(l.id, 1); }}
              className="inline-flex items-center justify-center h-6 w-6 rounded border bg-background hover:bg-accent"
              aria-label="아래로"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <div className="font-semibold text-sm truncate">
            {orderEditMode && <span className="text-[10px] text-muted-foreground mr-1">[{l.building ?? "기타"}·{l.floor ?? "-"}]</span>}
            {l.name}
          </div>
          <span className="flex items-center gap-1"><GenderBadge gender={gender} />{simulationMode && !l.active && <span className="text-[10px] text-muted-foreground shrink-0">닫힘</span>}</span>
        </div>
        <div className="mt-1 flex items-baseline gap-1 tabular-nums">
          <span className={`text-lg font-bold ${over ? "text-destructive" : ""}`}>{occupied}</span>
          <span className="text-xs text-muted-foreground">/ {l.capacity}</span>
          {l.capacity > 0 ? (
            <span className={`text-xs font-semibold ${over ? "text-destructive" : pctRaw >= 100 ? "text-emerald-600" : "text-foreground"}`}>
              {pctRaw.toFixed(1)}%
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">-</span>
          )}
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-background/60">
          <div className={`h-full ${over ? "bg-destructive" : "bg-primary"}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 text-[10px] text-muted-foreground">
          {over ? (
            <span className="text-destructive font-semibold">초과 {overBy}명</span>
          ) : (
            <>남은 {Math.max(0, l.capacity - occupied)}</>
          )}
          {simulationMode && projectedRoom && <span className="ml-1 font-semibold">· {projectedRoom.reserve ? "예비실 (0%)" : `1차 목표 ${projectedRoom.targetBeds}명 (${projectedRoom.targetPct}%)`}{projectedRoom.overTarget>0 && <span className="ml-1 text-primary">+{projectedRoom.overTarget}명</span>}</span>}
          {l.note && <span className="ml-1">· {l.note}</span>}
          {!simulationMode && !orderEditMode && toilorSummary && <span className="block">{toilor ? `토이론 50m ${toilor.rolls50}개 · 60m ${toilor.rolls60}개` : "토이론 기준 미확인"}</span>}
        </div>
      </button>
    );
  };


  return (
    <AppShell>
      <style>{`
        @keyframes lodging-blink { 0%,100%{box-shadow:0 0 0 0 hsl(var(--primary)/0.6)} 50%{box-shadow:0 0 0 6px hsl(var(--primary)/0.15)} }
        .lodging-blink { animation: lodging-blink 0.9s ease-in-out infinite; }
        .lodging-highlight { box-shadow: 0 0 0 3px hsl(var(--primary)); }
        .flip-card { perspective: 600px; }
        .flip-inner { transition: transform 0.4s; transform-style: preserve-3d; position: relative; }
        .flip-inner.is-flipped { transform: rotateY(180deg); }
        .flip-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
        .flip-back { position: absolute; inset: 0; transform: rotateY(180deg); }
        .lodging-rate-slider { appearance:none; -webkit-appearance:none; height:40px; min-height:40px; padding:0; border:0; box-shadow:none; background:transparent; touch-action:pan-y; cursor:pointer; }
        .lodging-rate-slider::-webkit-slider-runnable-track { height:8px; border-radius:999px; background:var(--lodging-slider-track); }
        .lodging-rate-slider::-moz-range-track { height:8px; border-radius:999px; background:var(--lodging-slider-track); }
        .lodging-rate-slider::-webkit-slider-thumb { appearance:none; -webkit-appearance:none; width:25px; height:25px; margin-top:-8.5px; border-radius:50%; background:white; border:1px solid #d1d5db; box-shadow:0 2px 7px #0002; cursor:grab; }
        .lodging-rate-slider::-moz-range-thumb { width:25px; height:25px; border-radius:50%; background:white; border:1px solid #d1d5db; box-shadow:0 2px 7px #0002; cursor:grab; }
        .lodging-rate-slider:active::-webkit-slider-thumb { transform:scale(1.05); cursor:grabbing; }
        .lodging-rate-slider:focus-visible { outline:2px solid var(--primary); outline-offset:7px; }
        .lodging-rate-slider:disabled { opacity:.5; cursor:not-allowed; }
      `}</style>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="숙소배치 모드">
          <Button variant={simulationMode ? "outline" : "default"} size="sm" aria-pressed={!simulationMode} onClick={() => switchView("actual")}>실제 숙소배치</Button>
          <Button variant={simulationMode ? "default" : "outline"} size="sm" aria-pressed={simulationMode} disabled={orderEditMode || saveOrder.isPending || resetOrderAuto.isPending} onClick={() => switchView("simulation")}><Calculator className="h-4 w-4 mr-1" />가상 배치 계산</Button>
          {!simulationMode && season && homepageAllowed && <LodgingGenderPlanner key={season.id} seasonId={season.id} disabled={orderEditMode || saveOrder.isPending || resetOrderAuto.isPending} onApplied={()=>{void qc.invalidateQueries({queryKey:lodgingsKey}); void refetch();}}/>}
          {!simulationMode && !orderEditMode && <LodgingToilorReference seasonName={season.name} summary={toilorSummary} fetching={isFetching} />}
        </div>
        {simulationMode && (
          <Card className="p-4 space-y-4 border-primary/40">
            <div className="space-y-1">
              <h1 className="font-bold text-xl">가상 배치 계산</h1>
              <p className="text-sm font-semibold text-primary">실제 배정과 완전히 분리된 계산입니다. 기존 배치를 변경하거나 저장하지 않습니다.</p>
              <div role="group" aria-label="계산 인원 기준" className="flex flex-wrap gap-2 my-2">
                <Button size="sm" variant={basis==="homepage"?"default":"outline"} aria-pressed={basis==="homepage"} disabled={calculating || !homepageAllowed} onClick={()=>changeBasis("homepage")}>홈페이지 전체 숙박 신청 기준</Button>
                <Button size="sm" variant={basis==="roster"?"default":"outline"} aria-pressed={basis==="roster"} disabled={calculating} onClick={()=>changeBasis("roster")}>등록 명단 기준</Button>
              </div>
              <div className="rounded border p-3 bg-muted/20 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-semibold">홈페이지 숙박 신청 {homepageAvailable ? <b className="text-xl tabular-nums">{num(homepage.data!.lodging)}명</b> : "조회 불가"}</div><Button size="sm" variant="outline" disabled={calculating||homepage.isFetching||!homepageAllowed} onClick={()=>void homepage.refetch()}>최신 집계 조회</Button></div>
                {homepageAvailable && estimatePreview ? <>
                  <p className="text-sm">확정 명단 성별 비율 기준: 남 {estimatePreview.namedMale}명 · 여 {estimatePreview.namedFemale}명{estimatePreview.namedUnknown>0?" · 미확인 "+estimatePreview.namedUnknown+"명":""} (취소 제외 홈페이지 연결·확정 명단)</p>
                  <p className="text-sm font-semibold">예상 남 {num(estimatePreview.male)}명 ({estimatePreview.malePercent.toFixed(1)}%) · 여 {num(estimatePreview.female)}명 ({(100-estimatePreview.malePercent).toFixed(1)}%)</p>
                  <p className="text-xs text-muted-foreground">홈페이지 신청의 개인별 성별은 알 수 없어 확정 명단의 비율을 그대로 적용한 예상 인원입니다. {homepage.data!.unclassified>0 ? `숙박 여부 미분류 ${homepage.data!.unclassified}명은 제외됩니다.` : ""}</p>
                </> : homepageAvailable ? <p className="text-sm text-amber-700 dark:text-amber-300">확정 명단 남녀 비율 확인 후 계산 가능{homepage.data!.confirmedUnknown>0?` · 성별 미확인 ${homepage.data!.confirmedUnknown}명 제외`:""} · <Button variant="link" size="sm" disabled={calculating} onClick={()=>changeBasis("roster")}>등록 명단 기준 선택</Button></p> : <p className="text-xs text-muted-foreground">{homepage.isFetching?"최신 홈페이지 신청 조회 중…":homepage.isError?"홈페이지 조회 실패":!homepageAllowed?"활성 시즌 외에는 홈페이지 자료를 사용할 수 없습니다.":"현재 홈페이지 신청 자료 없음"} · 등록 명단 기준으로 별도 계산할 수 있습니다. <Button variant="link" size="sm" disabled={calculating} onClick={()=>changeBasis("roster")}>등록 명단 기준 선택</Button></p>}
              </div>
              <p className="text-xs text-muted-foreground">충원율은 상한이 아닌 1차 목표입니다. 각 방의 목표 인원(정원 × 충원율, 소수점 버림)을 먼저 채운 뒤 남은 인원은 실제 정원까지 방별 추가 충원율이 고르게 되도록 배치합니다. 0%는 예비실로, 다른 해당 성별 숙소가 모두 찬 경우 마지막에 사용합니다. 닫힌 방·정원 없는 방은 제외하고 성별 미지정 방은 한 성별만 사용합니다.</p>
              {data && !isError ? <p className="text-sm tabular-nums">실제 등록 숙박 명단 <b>남 {rosterCounts.groups.filter(g => g.gender === "M").reduce((n,g) => n + g.count,0)} · 여 {rosterCounts.groups.filter(g => g.gender === "F").reduce((n,g) => n + g.count,0)} · 성별 미확인 {rosterCounts.groups.filter(g => g.gender == null).reduce((n,g) => n + g.count,0)}</b>명 · 비숙박 등 제외 {rosterCounts.nonLodging}명</p> : <p className="text-sm text-muted-foreground">등록 명단 조회 중 또는 조회 실패</p>}
            </div>
            <div className="rounded border p-3 space-y-2">
              <RateControl label="전체 1차 목표 충원율" value={allRate} disabled={calculating} onChange={setAllRate} />
              <div className="flex flex-wrap items-center gap-2"><Button variant="outline" disabled={calculating || parseRate(allRate) === null} onClick={applyAllRate}>전체에 적용</Button><span className="text-xs text-muted-foreground">방별 설정도 초기화됩니다.</span></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[...new Set((data?.lodgings ?? []).map(l => l.building ?? "기타"))].map(building => {
                const items = (data?.lodgings ?? []).filter(l => (l.building ?? "기타") === building && l.active);
                const buildingValue = ownDraft(buildingDraft, building, String(DEFAULT_LODGING_SIMULATION_RATE));
                return <div key={building} className="rounded border p-3 space-y-2 bg-muted/20">
                  <div className="font-semibold">{building}<span className="ml-2 text-xs text-muted-foreground">열린 방 {items.length}개</span></div>
                  <RateControl label={`${building} 1차 목표 충원율`} value={buildingValue} disabled={calculating} onChange={value=>setBuildingRate(building,value)} />
                  <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">방별 1차 목표 충원율 조정</summary><div className="mt-2 space-y-2">
                    {items.map(room => <div key={room.id} className="rounded border bg-background p-2 space-y-1"><div>{room.name} · 정원 {room.capacity}명</div><RateControl label={`${building} ${room.name} 1차 목표 충원율`} value={ownDraft(roomDraft,room.id,"")} inherited={buildingValue} disabled={calculating} onChange={value=>setRoomRate(room.id,value)} reset={()=>setRoomRate(room.id,"")} /></div>)}
                    <p className="text-muted-foreground">빈 칸은 건물 기본 목표 충원율을 따릅니다. 0%는 예비실입니다.</p>
                  </div></details>
                </div>;
              })}
            </div>
            {(!rateDraftValid(buildingDraft) || !rateDraftValid(roomDraft)) && <p role="alert" className="text-sm text-destructive">충원율은 0~100 사이의 정수를 입력해 주세요.</p>}
            <Button onClick={calculate} disabled={calculating || isLoading || (basis==="homepage" && !estimateAvailable) || !rateDraftValid(buildingDraft) || !rateDraftValid(roomDraft)}><Calculator className="h-4 w-4 mr-1" />{calculating ? "최신 등록 명단 조회·계산 중…" : "계산"}</Button>
            {calculationError && <p role="alert" className="text-sm text-destructive">{calculationError}</p>}
            {activeScenario ? <div className="space-y-2 rounded-lg border bg-muted/20 p-3" aria-live="polite">
              <div className="text-sm text-muted-foreground">계산 기준 {new Date(activeScenario.calculatedAt).toLocaleString("ko-KR")} · {activeScenario.source !== data || activeScenario.manualOrder !== !!settingsRow?.lodging_manual_order || isError || settingsError || (activeScenario.basis==="homepage" && (homepage.isError || activeScenario.homepage !== homepage.data)) ? "최신 조건이 변경되었거나 조회 실패 — 다시 계산해 주세요." : "최신 명단 조회 성공"}</div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div>사용 숙소 <b className="block text-2xl">{activeScenario.result.usedRooms} / {activeScenario.result.openRooms}개</b></div>
                <div>1차 목표 도달 숙소 <b className="block text-2xl">{activeScenario.result.targetFilledRooms}개</b></div>
                <div>남자 <b className="block text-lg">{activeScenario.result.assigned.M} / {activeScenario.result.total.M}명</b><span>미배치 {activeScenario.result.unassigned.M}명 · 사용 방 {activeScenario.result.byGender.M.usedRooms}개</span></div>
                <div>여자 <b className="block text-lg">{activeScenario.result.assigned.F} / {activeScenario.result.total.F}명</b><span>미배치 {activeScenario.result.unassigned.F}명 · 사용 방 {activeScenario.result.byGender.F.usedRooms}개</span></div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded border bg-background p-3 text-sm">
                <div>1차 목표 인원 <b className="block text-lg">{num(activeScenario.result.targetBeds)}명</b></div>
                <div>배치 가능 실제 정원 <b className="block text-lg">{num(activeScenario.result.eligiblePhysicalCapacity)}명</b></div>
                <div>1차 목표 초과 배치 <b className="block text-lg text-primary">{num(activeScenario.result.overTargetPeople)}명</b><span>{activeScenario.result.overTargetRooms}개 방 · 실제 정원 이내</span></div>
                <div>예비실 사용 <b className="block text-lg">{activeScenario.result.reserveUsedRooms}개</b><span>{num(activeScenario.result.reservePeople)}명</span></div>
              </div>
              {activeScenario.result.unassigned.M+activeScenario.result.unassigned.F===0 ? <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">성별이 확인된 인원 전체 배치 가능 (실제 정원 이내)</p> : <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">실제 정원·성별 제한으로 남은 인원 {num(activeScenario.result.unassigned.M+activeScenario.result.unassigned.F)}명</p>}
              <p className="text-sm"> {activeScenario.estimate ? `홈페이지 예상 인원 ${activeScenario.estimate.male+activeScenario.estimate.female}명 (남 ${activeScenario.estimate.malePercent.toFixed(1)}%, 여 ${(100-activeScenario.estimate.malePercent).toFixed(1)}%)${activeScenario.homepage?.unclassified ? " · 미분류 제외 "+activeScenario.homepage.unclassified+"명" : ""}` : `성별 미확인 ${activeScenario.result.unassigned.unknown}명(배치 제외) · 비숙박 등 제외 ${activeScenario.nonLodging}명`}</p>
            </div> : <p className="text-sm text-muted-foreground">충원율을 정하고 계산을 누르면 아래에 실제 숙소배치와 같은 형태로 가상 결과가 표시됩니다.</p>}
          </Card>
        )}
      <div className="flex flex-col lg:flex-row gap-4">
        {/* LEFT 70% */}
        <div className="flex-1 min-w-0 space-y-4">
          {!estimateMode && notesByChurch.length > 0 && (
            <Card className="p-0 overflow-hidden border-amber-400/40 bg-amber-50/50 dark:bg-amber-900/10">
              <button
                type="button"
                onClick={() => setNotesOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-amber-100/40 dark:hover:bg-amber-900/20"
              >
                <span className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                  비고 있는 교회 {notesByChurch.length}곳 — 배치 전 확인
                </span>
                {notesOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {notesOpen && (
                <div className="border-t border-amber-400/30 divide-y divide-amber-400/20">
                  {notesByChurch.map(({ churchId, label, memo }) => (
                    <div key={churchId} className="px-4 py-2.5 text-sm">
                      <div className="font-semibold mb-1.5">{label}</div>
                      <div className="rounded bg-amber-200/80 dark:bg-amber-700/50 px-2.5 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-50 whitespace-pre-wrap break-words">
                        {memo}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold">{simulationMode ? "가상 배치 결과" : "숙소배치"} {orderEditMode && <span className="ml-2 text-sm font-semibold text-primary">· 순서 편집 모드</span>}</h1>
              <p className="text-sm text-muted-foreground">
                {simulationMode ? estimateMode ? "홈페이지 예상 배치 · 방을 눌러 남녀 인원 확인 (이름 없는 추정치)" : "읽기 전용 가상 결과 · 방을 눌러 명단을 확인" : orderEditMode
                  ? "층 경계 없이 전체 리스트에서 ▲▼ 로 자유롭게 순서를 조정한 뒤 저장하세요. 인원 이동은 이 모드에서 비활성입니다."
                  : `우측 카드 드래그 또는 더블클릭 → 방 선택 · 현재 정렬: ${manualOrder ? "수동" : "자동(층→방번호)"}`}

              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {simulationMode ? !estimateMode && <Input placeholder="이름/교회 검색…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" /> : <>
              <RefreshButton onRefresh={() => refetch()} busy={isFetching} />
              {!orderEditMode ? (
                <>
                  <Input placeholder="이름/교회 검색…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
                  <Button variant="outline" size="sm" onClick={copyCsv}>
                    {copied ? <Check className="h-4 w-4 mr-1" /> : <Copy className="h-4 w-4 mr-1" />}
                    {copied ? "복사됨" : "CSV 복사"}
                  </Button>
                  <Button size="sm" onClick={downloadExcel}>
                    <Download className="h-4 w-4 mr-1" />엑셀 다운로드
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setOrderEditMode(true)}>
                    <Pencil className="h-4 w-4 mr-1" />순서 편집
                  </Button>
                  {manualOrder && (
                    <Button variant="ghost" size="sm" onClick={() => resetOrderAuto.mutate()} disabled={resetOrderAuto.isPending}>
                      자동 정렬로
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button variant="outline" size="sm" onClick={() => { setOrderEditMode(false); setOrderDraft(null); }}>
                    취소
                  </Button>
                  <Button size="sm" onClick={() => saveOrder.mutate()} disabled={saveOrder.isPending}>
                    <Save className="h-4 w-4 mr-1" />순서 저장
                  </Button>
                </>
              )}
              </>}
            </div>
          </header>


          {(!simulationMode || activeScenario) && <Card className="p-4">
            <div className="flex gap-6 text-sm tabular-nums flex-wrap">
              <span>전체 정원 <b className="text-lg">{num(totalCap)}</b>명</span>
              <span>배정 <b className="text-lg">{num(totalAssigned)}</b>명</span>
              <span>남은 자리 <b className="text-lg text-emerald-600">{num(totalCap - totalAssigned)}</b>명</span>
            </div>

            {/* 방 배정률 프로그레스 — 목표 {TARGET_PCT}% */}
            <div className="mt-3 space-y-2">
              <ProgressGauge
                label="전체"
                assigned={totalAssigned}
                cap={totalCap}
                pct={pctAll}
                target={targetAll}
                softTarget={simulationMode}
                emphasize
              />
              {(totalCapM > 0 || totalCapF > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {totalCapM > 0 && (
                    <ProgressGauge label="남자" assigned={totalAssignedM} cap={totalCapM} pct={pctM} target={genderTarget("M", totalCapM)} softTarget={simulationMode} tone="male" />
                  )}
                  {totalCapF > 0 && (
                    <ProgressGauge label="여자" assigned={totalAssignedF} cap={totalCapF} pct={pctF} target={genderTarget("F", totalCapF)} softTarget={simulationMode} tone="female" />
                  )}
                </div>
              )}
              {!simulationMode && !reachedGoal && totalCap > 0 && (
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  목표 {TARGET_PCT}%까지 <b className="text-foreground">{Math.max(0, Math.ceil(totalCap * TARGET_PCT / 100) - totalAssigned)}</b>명 남음
                </div>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.keys(groups).map((building) => {
                const items = lodgings.filter((l: any) => (l.building ?? "기타") === building);
                const cap = items.filter((l: any) => l.active).reduce((s: number, l: any) => s + l.capacity, 0);
                const asg = items.reduce((s: number, l: any) => s + roomOccupied(l.id), 0);
                return (
                  <div key={building} className="rounded border bg-muted/30 px-3 py-2 text-sm tabular-nums">
                    <div className="font-semibold mb-0.5">{building}</div>
                    <div className="text-xs">정원 <b>{num(cap)}</b>명 / 배정 <b>{num(asg)}</b>명 / 남은 자리 <b className="text-emerald-600">{num(cap - asg)}</b>명</div>
                    {simulationMode && <div className="text-xs mt-1">사용 {items.filter(l => l.active && roomOccupied(l.id) > 0).length}/{items.filter(l => l.active).length}개 · 1차 목표 {items.reduce((n,l) => n + (resultRooms.get(l.id)?.targetBeds ?? 0),0)}명 · 목표 초과 {items.reduce((n,l)=>n+(resultRooms.get(l.id)?.overTarget??0),0)}명</div>}
                  </div>
                );
              })}
            </div>
          </Card>}

          {searchHits && (
            <Card className="p-3 space-y-2">
              <div className="text-sm font-semibold">
                "{search}" 검색 결과 — 배정 {searchHits.assigned.length}명 · 미배치 {searchHits.unassigned.length}명 · 방 {searchHits.roomIds.size}곳
              </div>
              {searchHits.matches.length === 0 && (
                <div className="text-xs text-muted-foreground">일치하는 인원/교회가 없습니다.</div>
              )}
              {searchHits.assigned.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-muted-foreground mb-1">배정됨</div>
                  <div className="flex flex-wrap gap-1.5">
                    {searchHits.assigned.map((p: any) => {
                      const l = lodgings.find((x: any) => x.id === p.lodging_id);
                      return (
                        <button
                          key={p.id}
                          onClick={() => focusRoom(p.lodging_id)}
                          className="rounded border bg-accent/40 px-2 py-1 text-xs hover:bg-accent"
                        >
                          <b>{p.name}</b> → {l?.name ?? "?"}{" "}
                          <span className="text-muted-foreground">
                            ({churchMap.get(p.church_id)}, {p.gender === "M" ? "남" : p.gender === "F" || !simulationMode ? "여" : "미확인"})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {searchHits.unassigned.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-muted-foreground mb-1">미배치</div>
                  <div className="flex flex-wrap gap-1.5">
                    {searchHits.unassigned.map((p: any) => (
                      <span
                        key={p.id}
                        className="rounded border border-amber-400/60 bg-amber-100/50 dark:bg-amber-900/20 px-2 py-1 text-xs"
                      >
                        <b>{p.name}</b>{" "}
                        <span className="text-amber-800 dark:text-amber-200">미배치</span>{" "}
                        <span className="text-muted-foreground">
                          ({churchMap.get(p.church_id)}, {p.gender === "M" ? "남" : p.gender === "F" || !simulationMode ? "여" : "미확인"})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {(!simulationMode || activeScenario) && (orderEditMode ? (
            <section>
              <h2 className="text-base font-semibold mb-2">전체 숙소 순서 편집 ({lodgings.length}개) — 층/건물 경계 없이 자유롭게 이동</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                {lodgings.map((l: any) => renderRoom(l))}
              </div>
            </section>
          ) : (
            Object.entries(groups).map(([building, floors]) => (
              <section key={building}>
                <h2 className="text-base font-semibold mb-2">{building}</h2>
                <div className="space-y-3">
                  {Object.entries(floors).map(([floor, items]) => (
                    <div key={floor}>
                      <div className="text-xs font-semibold text-muted-foreground mb-1.5">{floor}</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                        {items.map((l: any) => renderRoom(l))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          ))}

        </div>

        {/* RIGHT 30% — Unassigned panel */}
        {(!simulationMode || activeScenario) && <aside className="w-full lg:w-[340px] lg:sticky lg:top-4 lg:self-start">
          <Card className="p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold">{estimateMode ? "예상 미배치 인원" : simulationMode ? "가상 미배치 교회" : "미배치 교회"}</div>
              <div className="text-xs tabular-nums text-muted-foreground">
                남 <b className="text-foreground">{unMCount}</b> · 여 <b className="text-foreground">{unFCount}</b>
              </div>
            </div>
            {estimateMode ? <div className="space-y-2"><div className="lodging-male rounded-md border-2 p-3 font-semibold">남자 예상 미배치 {num(unMCount)}명</div><div className="lodging-female rounded-md border-2 p-3 font-semibold">여자 예상 미배치 {num(unFCount)}명</div><p className="text-xs text-muted-foreground">실제 개인 이름이나 교회별 명단을 추정하지 않습니다.</p>{unMCount+unFCount===0&&<p className="text-xs text-muted-foreground">예상 숙박 인원 전체 배치 완료</p>}</div> : <>
            <div className="mb-2 flex flex-wrap items-center gap-1 text-[11px]">
              <span className="text-muted-foreground mr-1">정렬:</span>
              {([
                ["count-desc", "미배치 많은 순"],
                ["count-asc", "미배치 적은 순"],
                ["name", "교회 가나다"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSortMode(mode)}
                  className={`rounded border px-2 py-0.5 ${sortMode === mode ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {pickMode && (
              <div className="mb-2 rounded border border-primary/40 bg-primary/10 px-2 py-1.5 text-xs">
                <b>{churchMap.get(pickMode.churchId)}</b> · {pickMode.gender === "M" ? "남" : "여"} 배치할 방을 클릭하세요.
                <button onClick={() => { setPickMode(null); setFlipped(null); }} className="float-right text-muted-foreground hover:text-foreground">취소</button>
              </div>
            )}
            {selectionSummary && (
              <div className="mb-2 rounded border border-primary/40 bg-primary/10 px-2 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    교회 <b>{selectionSummary.count}</b>곳 선택 · 남 <b>{selectionSummary.m}</b> / 여 <b>{selectionSummary.f}</b> · 총 <b>{selectionSummary.total}</b>명
                  </span>
                  <button
                    onClick={() => { setSelectedKeys(new Set()); lastClickRef.current = null; }}
                    className="text-muted-foreground hover:text-foreground shrink-0"
                  >
                    선택 해제
                  </button>
                </div>
                <div className="mt-1 text-[10px] text-muted-foreground">
                  선택된 카드 중 하나를 드래그하면 함께 이동합니다. (Ctrl/⌘·Shift 클릭 지원)
                </div>
              </div>
            )}

            <UnassignedSection
              title="남자"
              tone="male"
              groups={unassignedM}
              churchMap={churchMap}
              flipped={flipped}
              setFlipped={setFlipped}
              onPick={(g) => { setPickMode(g); setFlipped(null); }}
              section="M"
              selectedKeys={selectedKeys}
              onCardSelect={handleCardSelect}
              selectionSummary={selectionSummary}
              readOnly={simulationMode}
            />
            <div className="my-3 border-t" />
            <UnassignedSection
              title="여자"
              tone="female"
              groups={unassignedF}
              churchMap={churchMap}
              flipped={flipped}
              setFlipped={setFlipped}
              onPick={(g) => { setPickMode(g); setFlipped(null); }}
              section="F"
              selectedKeys={selectedKeys}
              onCardSelect={handleCardSelect}
              selectionSummary={selectionSummary}
              readOnly={simulationMode}
            />


            {simulationMode && !!activeScenario?.result.unassigned.unknown && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">성별 미확인 {activeScenario.result.unassigned.unknown}명은 가상 배치 제외</p>}
            {unassignedGroups.length === 0 && (!simulationMode || !activeScenario?.result.unassigned.unknown) && (
              <div className="text-xs text-muted-foreground py-4 text-center">전원 배정 완료 🎉</div>
            )}
            </>}
          </Card>
        </aside>}
      </div>
      </div>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
          {selectedLodging && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <GenderBadge gender={displayedGender(selectedLodging)} /> {selectedLodging.name}
                </SheetTitle>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {selectedLodging.building} · {selectedLodging.floor} · 정원 {selectedLodging.capacity} / {estimateMode ? "예상" : "현재"} {roomOccupied(selectedLodging.id)}
                  {roomOccupied(selectedLodging.id) > selectedLodging.capacity && selectedLodging.capacity > 0 && (
                    <span className="ml-2 text-destructive font-semibold">정원 초과!</span>
                  )}
                </div>
              </SheetHeader>
              {estimateMode ? <div className="space-y-3 mt-4">
                <p className="text-sm text-muted-foreground">홈페이지 전체 숙박 신청 기준 예상 인원입니다. 실제 성별·이름·교회별 배정은 확정되지 않았습니다.</p>
                <div className="rounded border p-2 text-xs">1차 목표 {resultRooms.get(selectedLodging.id)?.targetBeds??0}명 · 실제 정원 {selectedLodging.capacity}명 · 목표 초과 {resultRooms.get(selectedLodging.id)?.overTarget??0}명{resultRooms.get(selectedLodging.id)?.reserve?" · 예비실":""}</div>
                <div className="rounded border p-4"><div className="text-sm">예상 남자 <b>{num(resultRooms.get(selectedLodging.id)?.groups.filter(g=>g.gender==="M").reduce((n,g)=>n+g.count,0)??0)}명</b></div><div className="text-sm">예상 여자 <b>{num(resultRooms.get(selectedLodging.id)?.groups.filter(g=>g.gender==="F").reduce((n,g)=>n+g.count,0)??0)}명</b></div></div>
              </div> : <RoomDetail
                lodging={selectedLodging}
                people={selectedPeople}
                churchMap={churchMap}
                search={search}
                onChanged={() => qc.invalidateQueries({ queryKey: ["lodgings-page"] })}
                readOnly={simulationMode}
              />}
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={!simulationMode && !!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="sm:max-w-md">
          {pending && (() => {
            const l = pending.lodging;
            const overBy = pending.incoming - pending.remain;
            const label =
              pending.kind === "single"
                ? `${churchMap.get(pending.payload.churchId) ?? ""} · ${pending.payload.gender === "M" ? "남" : "여"}`
                : `${pending.payloads.length}개 교회 (합계 ${pending.incoming}명)`;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>정원 초과 배치 확인</DialogTitle>
                  <DialogDescription asChild>
                    <div className="space-y-1 text-sm">
                      <div><b>{l.name}</b> 남은 자리 <b>{pending.remain}</b>명 / 배치하려는 인원 <b>{pending.incoming}</b>명</div>
                      <div className="text-destructive font-semibold">정원을 {overBy}명 초과합니다.</div>
                      <div className="text-muted-foreground">{label}</div>
                    </div>
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-2 sm:gap-2 flex-col sm:flex-row">
                  <Button variant="outline" onClick={() => setPending(null)}>취소</Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const p = pending;
                      setPending(null);
                      if (p.kind === "single") performAssign(p.payload, p.lodging, "split");
                      else performAssignMulti(p.payloads, p.lodging, "split");
                    }}
                  >
                    나눠서 배치 (정원까지만)
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      const p = pending;
                      setPending(null);
                      if (p.kind === "single") performAssign(p.payload, p.lodging, "over");
                      else performAssignMulti(p.payloads, p.lodging, "over");
                    }}
                  >
                    초과해도 그대로 배치
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function RateControl({label,value,onChange,disabled,inherited,reset}:{
  label:string;value:string;onChange:(value:string)=>void;disabled:boolean;inherited?:string;reset?:()=>void;
}) {
  const touch = useRef(false), lastHaptic = useRef(0);
  const rate = parseRate(value) ?? parseRate(inherited??"") ?? DEFAULT_LODGING_SIMULATION_RATE;
  const inheritedMode = inherited!==undefined && value==="";
  return <div className="space-y-1">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold">{label}{inheritedMode&&<span className="font-normal text-muted-foreground ml-1">(건물 기본값)</span>}</span>
      <div className="flex items-center gap-1">
        {reset && !inheritedMode && <button type="button" disabled={disabled} onClick={reset} className="text-xs text-primary underline">기본값</button>}
        <Input type="number" inputMode="numeric" min={0} max={100} step={1} value={value} placeholder={inherited} disabled={disabled} aria-label={label} onChange={e=>onChange(e.target.value)} className="w-20 h-8 text-right tabular-nums"/>
        <span className="text-xs">%</span>
      </div>
    </div>
    <div className="h-10 flex items-center px-1">
      <input type="range" min={0} max={100} step={1} aria-label={label+" 슬라이더"} aria-valuetext={rate+"%"} disabled={disabled} value={rate} className="lodging-rate-slider w-full"
        style={{"--lodging-slider-track":`linear-gradient(to right, var(--primary) 0%, var(--primary) ${rate}%, #d1d5db ${rate}%, #d1d5db 100%)`} as React.CSSProperties}
        onPointerDown={e=>{touch.current=e.pointerType==="touch"||e.pointerType==="pen";}}
        onPointerUp={()=>{touch.current=false;}} onPointerCancel={()=>{touch.current=false;}} onBlur={()=>{touch.current=false;}}
        onChange={e=>{const next=e.target.value; if(next!==String(rate)&&touch.current&&typeof navigator.vibrate==="function"&&performance.now()-lastHaptic.current>=45){lastHaptic.current=performance.now();navigator.vibrate(6);}onChange(next);}}/>
    </div>
  </div>;
}

function UnassignedSection({
  title, tone, groups, churchMap, flipped, setFlipped, onPick,
  section, selectedKeys, onCardSelect, selectionSummary, readOnly = false,
}: {
  title: string;
  tone: "male" | "female";
  groups: { churchId: string; gender: "M" | "F"; persons: any[] }[];
  churchMap: Map<string, string>;
  flipped: string | null;
  setFlipped: (v: string | null) => void;
  onPick: (g: DragPayload) => void;
  section: "M" | "F";
  selectedKeys: Set<string>;
  onCardSelect: (section: "M" | "F", sortedKeys: string[], key: string, e: React.MouseEvent) => void;
  selectionSummary: { count: number; m: number; f: number; total: number } | null;
  readOnly?: boolean;
}) {
  const toneCls = tone === "male" ? "lodging-male" : "lodging-female";
  const sortedKeys = groups.map((g) => `${g.churchId}:${g.gender}`);
  return (
    <div>
      <div className="text-xs font-semibold mb-1.5 flex items-center justify-between">
        <span>{title}</span>
        <span className="text-muted-foreground tabular-nums">
          {groups.length} 교회 / {groups.reduce((s, g) => s + g.persons.length, 0)}명
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {groups.map((g) => {
          const key = `${g.churchId}:${g.gender}`;
          const isFlipped = flipped === key;
          const isSelected = selectedKeys.has(key);
          if (readOnly) return <div key={key} className={`h-20 rounded-md border-2 p-2 ${toneCls}`}>
            <div className="text-xs font-semibold truncate">{churchMap.get(g.churchId) ?? "?"}</div>
            <div className="mt-1 tabular-nums"><span className="text-lg font-bold">{g.persons.length}</span><span className="text-[10px] text-muted-foreground"> 명</span></div>
          </div>;
          return (
            <div key={key} className="flip-card h-20">
              <div className={`flip-inner h-full ${isFlipped ? "is-flipped" : ""}`}>
                <div
                  draggable
                  onDragStart={(e) => {
                    // 선택된 카드에서 드래그 시작 & 2개 이상 선택 → 다중 페이로드
                    if (isSelected && selectedKeys.size > 1) {
                      const items: DragPayload[] = [];
                      for (const k of selectedKeys) {
                        const [churchId, gender] = k.split(":");
                        items.push({ churchId, gender: gender as "M" | "F" });
                      }
                      e.dataTransfer.setData("application/json", JSON.stringify({ multi: true, items }));
                    } else {
                      e.dataTransfer.setData("application/json", JSON.stringify({ churchId: g.churchId, gender: g.gender }));
                    }
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onClick={(e) => {
                    // 좌클릭 → 선택 토글 (Ctrl/⌘/Shift 지원, 모바일 탭 포함)
                    onCardSelect(section, sortedKeys, key, e);
                  }}
                  onDoubleClick={() => setFlipped(isFlipped ? null : key)}
                  className={`flip-face h-full rounded-md border-2 p-2 cursor-grab active:cursor-grabbing select-none ${toneCls} ${isSelected ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : ""}`}
                  title="클릭 → 선택 · 드래그 → 방 배치 · 더블클릭 → 방 지정"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-xs font-semibold truncate">{churchMap.get(g.churchId) ?? "?"}</div>
                    {isSelected && (
                      <span className="shrink-0 rounded-full bg-primary text-primary-foreground text-[9px] leading-none px-1.5 py-0.5">✓</span>
                    )}
                  </div>
                  <div className="mt-1 tabular-nums flex items-baseline justify-between">
                    <span>
                      <span className="text-lg font-bold">{g.persons.length}</span>
                      <span className="text-[10px] text-muted-foreground"> 명</span>
                    </span>
                    {isSelected && selectionSummary && selectionSummary.count > 1 && (
                      <span className="text-[9px] text-primary font-semibold">
                        +{selectionSummary.count - 1} 함께
                      </span>
                    )}
                  </div>
                </div>
                <div className={`flip-face flip-back h-full rounded-md border-2 border-primary bg-background p-2 flex flex-col items-center justify-center gap-1`}>
                  <div className="text-[10px] truncate w-full text-center">{churchMap.get(g.churchId)}</div>
                  <Button size="sm" className="h-7 px-2 text-xs" onClick={() => onPick({ churchId: g.churchId, gender: g.gender })}>
                    방 지정
                  </Button>
                  <button className="text-[10px] text-muted-foreground" onClick={() => setFlipped(null)}>닫기</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


function RoomDetail({ lodging, people, churchMap, onChanged, search, readOnly = false }: any) {
  const [localQ, setLocalQ] = useState("");
  const effectiveQ = (localQ.trim() || (search ?? "").trim());
  const q = effectiveQ;
  const filteredPeople = useMemo(() => {
    if (!q) return people;
    return people.filter((p: any) => {
      const nameHit = p.name && String(p.name).trim().includes(q);
      const label = churchMap.get(p.church_id) ?? "";
      const churchHit = label.includes(q);
      return nameHit || churchHit;
    });
  }, [people, q, churchMap]);
  const displayPeople = q ? filteredPeople : people;
  const byChurch = useMemo(() => {
    const m = new Map<string, any[]>();
    for (const p of displayPeople) {
      const arr = m.get(p.church_id) ?? []; arr.push(p); m.set(p.church_id, arr);
    }
    return Array.from(m.entries());
  }, [displayPeople]);

  const unassignOne = async (id: string) => {
    if (readOnly) return;
    await sdb.from("people").update({ lodging_id: null }).eq("id", id);
    toast.success("배정 해제");
    onChanged();
  };
  const unassignGroup = async (churchId: string) => {
    if (readOnly) return;
    const ids = people.filter((p: any) => p.church_id === churchId).map((p: any) => p.id);
    if (ids.length === 0) return;
    if (!confirm(`${churchMap.get(churchId)} ${ids.length}명을 모두 해제하시겠습니까?`)) return;
    await sdb.from("people").update({ lodging_id: null }).in("id", ids);
    toast.success(`${ids.length}명 해제`);
    onChanged();
  };
  const unassignAll = async () => {
    if (readOnly) return;
    if (people.length === 0) return;
    if (!confirm(`방 전체 ${people.length}명을 해제하시겠습니까?`)) return;
    await sdb.from("people").update({ lodging_id: null }).eq("lodging_id", lodging.id);
    toast.success("전체 해제");
    onChanged();
  };

  return (
    <div className="space-y-3 mt-4">
      <div className="flex items-center gap-2">
        <Input
          value={localQ}
          onChange={(e) => setLocalQ(e.target.value)}
          placeholder="이 방에서 교회명·이름 검색"
          className="h-8 text-sm"
        />
        {localQ && (
          <Button size="sm" variant="ghost" onClick={() => setLocalQ("")}>지우기</Button>
        )}
      </div>
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-muted-foreground">
          교회별 배정 ({people.length}명)
          {q && (
            <span className="ml-2 text-primary">— "{q}" 필터: {displayPeople.length}명 / {byChurch.length}개 교회</span>
          )}
        </div>
        {!readOnly && people.length > 0 && (
          <Button size="sm" variant="outline" onClick={unassignAll}>전체 해제</Button>
        )}
      </div>
      {byChurch.length === 0 && (
        <div className="text-xs text-muted-foreground py-3 text-center">
          {q ? "필터 조건에 맞는 인원이 없습니다." : "아직 배정된 인원이 없습니다."}
        </div>
      )}

      {byChurch.map(([churchId, ps]) => (
        <div key={churchId} className="rounded border bg-background">
          <div className="flex items-center justify-between px-2 py-1.5 border-b bg-muted/30">
            <div className="text-sm font-semibold">{churchMap.get(churchId)} <span className="text-xs text-muted-foreground">({ps.length}명)</span></div>
            {!readOnly && <button onClick={() => unassignGroup(churchId)} className="text-xs text-muted-foreground hover:text-destructive">교회 전체 해제</button>}
          </div>
          <div className="p-2 space-y-1">
            {ps.map((p: any) => (
              <div key={p.id} className="flex items-center justify-between rounded px-2 py-1 text-sm hover:bg-accent/30">
                <span className="flex items-center gap-2">
                  <GenderBadge gender={p.gender} />
                  <b>{p.name}</b>
                  {p.note && <span className="text-xs text-muted-foreground">({p.note})</span>}
                </span>
                {!readOnly && <button onClick={() => unassignOne(p.id)} className="text-muted-foreground hover:text-destructive">
                  <X className="h-4 w-4" />
                </button>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ProgressGauge({
  label, assigned, cap, pct, target, emphasize, tone, softTarget,
}: {
  label: string;
  assigned: number;
  cap: number;
  pct: number;
  target: number;
  emphasize?: boolean;
  tone?: "male" | "female";
  softTarget?: boolean;
}) {
  const reached = target > 0 && pct >= target;
  const width = Math.min(100, Math.max(0, pct));
  const barColor = reached
    ? "bg-emerald-500"
    : tone === "male"
      ? "bg-sky-500"
      : tone === "female"
        ? "bg-pink-400"
        : "bg-primary";
  return (
    <div className="space-y-1">
      <div className={`flex items-baseline justify-between gap-2 tabular-nums ${emphasize ? "text-sm" : "text-xs"}`}>
        <span className="font-semibold">
          {label}
          {reached && <span className="ml-1.5 text-[10px] rounded bg-emerald-500 text-white px-1.5 py-0.5 align-middle">{softTarget?"1차 목표 도달":"목표 달성"}</span>}
        </span>
        <span className="text-muted-foreground">
          <b className="text-foreground">{num(assigned)}</b> / {num(cap)}명 · <b className={reached ? "text-emerald-600" : "text-foreground"}>{pct.toFixed(1)}%</b>
        </span>
      </div>
      <div className={`relative w-full overflow-hidden rounded bg-muted ${emphasize ? "h-3" : "h-2"}`}>
        <div className={`h-full transition-all duration-300 ${barColor}`} style={{ width: `${width}%` }} />
        {/* 목표선 마커 */}
        <div
          className="absolute top-0 bottom-0 w-px bg-foreground/50"
          style={{ left: `${target}%` }}
          title={`${softTarget?"1차 목표":"목표"} ${target.toFixed(1)}%`}
        />
      </div>
    </div>
  );
}
