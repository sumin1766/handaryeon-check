import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { sdb } from "@/lib/secure-db";
import { getSessionPassword } from "@/lib/session-password";
import { saveNavMenuConfigServer } from "@/lib/nav-menu.functions";

/**
 * Nav menu (top tab) order + hidden config, persisted in
 * app_settings.nav_menu_order / nav_menu_hidden.
 *
 * Paths here are TanStack Router paths — same strings used in
 * app-shell.tsx TABS[i].to.
 */

/** Default full order — matches the original TABS[] declaration order. */
export const DEFAULT_NAV_ORDER: string[] = [
  "/",
  "/pre-registration",
  "/pre-registration-admin",
  "/homepage-orders",
  "/intake-sheet",
  "/registry",
  "/onsite",
  "/qr-checkin",
  "/lodgings",
  "/places",
  "/nametags",
  "/rosters",
  "/bath-coupons",
  "/receipt",
  "/apply-form",
  "/settings",
];

/**
 * Paths that must never be hidden, otherwise the admin would lose access
 * to the very screen that manages this setting. Dashboard is kept because
 * the header logo/link and default landing route point there.
 */
export const NAV_PROTECTED_PATHS: ReadonlySet<string> = new Set(["/", "/settings"]);

export function sanitizeNavOrder(raw: unknown, known: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === "string" && known.includes(v) && !seen.has(v)) {
        seen.add(v);
        out.push(v);
      }
    }
  }
  for (const p of known) if (!seen.has(p)) out.push(p);
  return out;
}

export function sanitizeNavHidden(raw: unknown, known: string[]): string[] {
  const seen = new Set<string>();
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === "string" && known.includes(v) && !NAV_PROTECTED_PATHS.has(v)) {
        seen.add(v);
      }
    }
  }
  return Array.from(seen);
}

export interface NavMenuConfig {
  order: string[];
  hidden: string[];
}

const NAV_COPY_PREFIX = "handaryeon:nav-menu:";

export function readNavMenuCopy(seasonId: string): NavMenuConfig | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(`${NAV_COPY_PREFIX}${seasonId}`);
    if (!raw) return undefined;
    const cfg = JSON.parse(raw);
    if (!Array.isArray(cfg?.order) || !Array.isArray(cfg?.hidden)) return undefined;
    return { order: sanitizeNavOrder(cfg.order, DEFAULT_NAV_ORDER), hidden: sanitizeNavHidden(cfg.hidden, DEFAULT_NAV_ORDER) };
  } catch { return undefined; }
}

export function writeNavMenuCopy(seasonId: string, cfg: NavMenuConfig) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(`${NAV_COPY_PREFIX}${seasonId}`, JSON.stringify(cfg)); } catch { /* Storage may be blocked. */ }
}

export function useNavMenuConfig(seasonId?: string) {
  const query = useQuery({
    queryKey: ["nav_menu_config", seasonId],
    enabled: !!seasonId,
    staleTime: 60_000,
    retry: 2,
    placeholderData: undefined,
    refetchOnMount: "always",
    queryFn: async (): Promise<NavMenuConfig> => {
      if (!seasonId) throw new Error("시즌이 없습니다");
      const { data, error } = await sdb
        .from("app_settings")
        .select("nav_menu_order, nav_menu_hidden")
        .eq("season_id", seasonId)
        .maybeSingle();
      if (error) throw error;
      const order = sanitizeNavOrder((data as any)?.nav_menu_order, DEFAULT_NAV_ORDER);
      const hidden = sanitizeNavHidden((data as any)?.nav_menu_hidden, DEFAULT_NAV_ORDER);
      const cfg = { order, hidden };
      writeNavMenuCopy(seasonId, cfg);
      return cfg;
    },
  });
  // Navigation configuration is display-only, not authorization. Retain the
  // latest successful configuration for this exact season while revalidating.
  // Never use previous-season placeholder data or default to showing hidden tabs.
  const data = seasonId ? query.data ?? readNavMenuCopy(seasonId) : undefined;
  const loading = !data && (!seasonId || !query.isError);
  const serverReady = !!seasonId && query.isSuccess && query.fetchStatus === "idle" && !!query.data;
  return { ...query, data, loading, serverReady };
}

export function useSaveNavMenuConfig(seasonId?: string) {
  const qc = useQueryClient();
  const saveServer = useServerFn(saveNavMenuConfigServer);
  return useMutation({
    mutationFn: async (cfg: NavMenuConfig) => {
      if (!seasonId) throw new Error("시즌이 없습니다");
      const order = sanitizeNavOrder(cfg.order, DEFAULT_NAV_ORDER);
      const hidden = sanitizeNavHidden(cfg.hidden, DEFAULT_NAV_ORDER);
      // 전체관리자 권한을 서버에서 재확인한 뒤 저장한다.
      const password = getSessionPassword();
      if (password) {
        await saveServer({ data: { password, seasonId, order, hidden } });
        return;
      }
      const { error } = await sdb
        .from("app_settings")
        .upsert({
          season_id: seasonId,
          nav_menu_order: order,
          nav_menu_hidden: hidden,
        } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nav_menu_config"] });
    },
  });
}

/** Apply saved order + hidden to a role-filtered tab list. */
export function applyNavConfig<T extends { to: string }>(
  tabs: readonly T[],
  cfg: NavMenuConfig | undefined,
): T[] {
  const order = cfg?.order ?? DEFAULT_NAV_ORDER;
  const hidden = new Set(cfg?.hidden ?? []);
  const byPath = new Map(tabs.map((t) => [t.to, t]));
  const out: T[] = [];
  for (const p of order) {
    const t = byPath.get(p);
    if (t && !hidden.has(p)) out.push(t);
  }
  // Any role-visible tabs not present in order (e.g. new tab added after
  // save) get appended at the end so nothing disappears silently.
  for (const t of tabs) {
    if (!order.includes(t.to) && !hidden.has(t.to)) out.push(t);
  }
  return out;
}

/** With no known configuration, show only the always-visible, role-filtered tabs. */
export function applyKnownNavConfig<T extends { to: string }>(
  tabs: readonly T[],
  cfg: NavMenuConfig | undefined,
): T[] {
  return cfg ? applyNavConfig(tabs, cfg) : tabs.filter((tab) => NAV_PROTECTED_PATHS.has(tab.to));
}
