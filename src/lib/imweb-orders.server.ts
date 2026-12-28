import {campProducts,homepageStats,splitCampOrder} from "./homepage-stats";
import { setResponseStatus } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  ORDER_SYNC_INTERVAL,
  matchOrder,
  orderLinkCandidates,
  indexMembers,
  maskedOrderPhone,
  rosterManagerName,
  feeTargets,
  feeVariables,
  feePaidTargets,
  feePaidVariables,
  unpaidOrderSyncStatus,
  rosterPreviewLists,
  type MatchingMember,
  rosterTargets,
  applySendContacts,
  validSendPhone,
  selectedRosterTargets,
  autoPaidCandidates,
  paymentSummary,
  digitsOnly,
  type ImwebOrder,
  type OrderRegistration,
  type OrderView,
  type OrderLink,
  type RosterAttempt,
} from "./imweb-orders";
import { parseCategoryFees, sumCategoryFees } from "./member-categories";
import { personToMember } from "./change-diff";
import { readSolapiConfig, solapiAuthorization } from "./solapi-notification.server";
import { runHomepageCancellationArchive } from "./pre-registration-cancellation.server";

type DB = SupabaseClient<Database>;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const timestamp = (v: unknown): string | null =>
  num(v) > 0 ? new Date(num(v) * 1000).toISOString() : null;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function checked<T>(result: { data: T; error: unknown }, message: string): T {
  if (result.error) throw new Error(message);
  return result.data;
}

export function imwebAutoPaymentCandidates(
  orders: OrderView[],
  registrations: OrderRegistration[],
  recordedIds: string[],
) {
  return autoPaidCandidates(orders, registrations).filter((r) => !recordedIds.includes(r.id));
}
export const imwebRosterEnabled = (value: string | undefined) => value === "on";
export const imwebFeeEnabled = (value: string | undefined) => value === "on";
export function imwebNeedsDetail(existing: ImwebOrder | undefined, status: string, total: number) {
  return existing?.status !== "CANCEL" &&
    (!existing || !splitCampOrder(existing) || existing.status === "PAY_WAIT" || !status || status !== existing.status || total !== existing.total_price);
}
async function readAutoPaymentIds(db: DB, seasonId: string) {
  const ids: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = checked(
      await db.from("imweb_auto_payment_log").select("pre_registration_id")
        .eq("season_id", seasonId).order("pre_registration_id").range(offset, offset + 999),
      "자동 납부 기록 조회 실패",
    ) ?? [];
    ids.push(...page.map((r) => r.pre_registration_id));
    if (page.length < 1000) return ids;
  }
}

export async function authorizeImweb(password: string | undefined, adminOnly = false) {
  if (!password) {
    setResponseStatus(401);
    throw new Error("접근 권한이 없습니다.");
  }
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: role, error } = await db.rpc("verify_password", { p: password });
  if (error) {
    setResponseStatus(500);
    throw new Error("권한 확인에 실패했습니다.");
  }
  if (role !== "admin" && (adminOnly || role !== "staff")) {
    setResponseStatus(401);
    throw new Error("접근 권한이 없습니다.");
  }
  const season = checked(
    await db
      .from("seasons")
      .select("id")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    "활성 시즌 조회 실패",
  );
  if (!season) throw new Error("활성 시즌이 없습니다.");
  return { db, seasonId: season.id };
}
async function readHomepageOrderRows(db:DB,seasonId:string){
  const {readAll}=await import("./mobile-api.server");
  return readAll<Pick<ImwebOrder,"order_no"|"church_name"|"quantity"|"prod_no"|"status">>((from,to)=>
    db.from("imweb_orders").select("order_no,church_name,quantity,prod_no,status").eq("season_id",seasonId).order("order_no").range(from,to));
}
export async function readHomepageStats(db:DB,seasonId:string){
  return homepageStats(await readHomepageOrderRows(db, seasonId));
}
// SELECT-only estimate basis. No Imweb synchronization, payment mutations or notifications.
// Only currently non-cancelled orders linked to completed pre-registration may establish
// the confirmed sex ratio. Needs-review, unrelated onsite and unlinked records are excluded.
export async function readHomepageLodgingSummary(db:DB,seasonId:string) {
  const {readAll}=await import("./mobile-api.server");
  const rows=await readHomepageOrderRows(db,seasonId);
  const stats=homepageStats(rows);
  const active=rows.filter(o=>o.status!=="CANCEL");
  if(active.some(o=>!Number.isSafeInteger(o.quantity)||o.quantity<0) ||
    !Number.isSafeInteger(stats.lodging)||stats.lodging<0 ||
    !Number.isSafeInteger(stats.unclassified)||stats.unclassified<0) {
    throw new Error("홈페이지 신청 인원 수를 확인할 수 없습니다.");
  }
  const orderNos=[...new Set(active.map(o=>o.order_no))];
  const linked=new Set<string>();
  for(let i=0;i<orderNos.length;i+=100) {
    const links=await readAll<{order_no:string;pre_registration_id:string|null}>((from,to)=>
      db.from("imweb_order_links").select("order_no,pre_registration_id").in("order_no",orderNos.slice(i,i+100)).order("order_no").range(from,to));
    for(const link of links) if(link.pre_registration_id) linked.add(link.pre_registration_id);
  }
  const linkedIds=[...linked], confirmed=new Set<string>();
  const seasonChurches=new Set((await readAll<{id:string}>((from,to)=>
    db.from("churches").select("id").eq("season_id",seasonId).order("id").range(from,to))).map(c=>c.id));
  for(let i=0;i<linkedIds.length;i+=100) {
    const registrations=await readAll<{id:string;church_id:string|null}>((from,to)=>
      db.from("pre_registrations").select("id,church_id").eq("season_id",seasonId).eq("status","applied").in("id",linkedIds.slice(i,i+100)).order("id").range(from,to));
    for(const reg of registrations) if(reg.church_id&&seasonChurches.has(reg.church_id)) confirmed.add(reg.id);
  }
  const ids=[...confirmed],seen=new Set<string>();let confirmedMale=0,confirmedFemale=0,confirmedUnknown=0;
  for(let i=0;i<ids.length;i+=100) {
    const people=await readAll<{id:string;church_id:string;gender:string;pre_registration_id:string|null}>((from,to)=>
      db.from("people").select("id,church_id,gender,pre_registration_id").in("pre_registration_id",ids.slice(i,i+100)).eq("lodging",true).order("id").range(from,to));
    for(const p of people) {
      if(seen.has(p.id)||!seasonChurches.has(p.church_id)||!p.pre_registration_id||!confirmed.has(p.pre_registration_id))continue;
      seen.add(p.id);
      if(p.gender==="M")confirmedMale++;else if(p.gender==="F")confirmedFemale++;else confirmedUnknown++;
    }
  }
  return {orderCount:orderNos.length,lodging:stats.lodging,unclassified:stats.unclassified,confirmedMale,confirmedFemale,confirmedUnknown};
}
async function readOrders(db: DB, seasonId: string): Promise<ImwebOrder[]> {
  const rows: ImwebOrder[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page =
      checked(
        await db
          .from("imweb_orders")
          .select("*")
          .eq("season_id", seasonId)
          .order("order_time", { ascending: false })
          .order("order_no")
          .range(offset, offset + 999),
        "주문 사본 조회 실패",
      ) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
async function readRegistrations(db: DB, seasonId: string): Promise<OrderRegistration[]> {
  const raw: {
    id: string;
    manager_name: string;
    manager_phone: string;
    church_name: string;
    expected_fee: number;
    paid: boolean;
    status: string;
    church_id: string | null;
  }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page =
      checked(
        await db
          .from("pre_registrations")
          .select("id,manager_name,manager_phone,church_name,expected_fee,paid,status,church_id")
          .eq("season_id", seasonId)
          .order("id")
          .range(offset, offset + 999),
        "접수 조회 실패",
      ) ?? [];
    raw.push(...page);
    if (page.length < 1000) break;
  }
  const settings = checked(
    await db
      .from("app_settings")
      .select("pre_reg_fee,category_fees")
      .eq("season_id", seasonId)
      .maybeSingle(),
    "회비 기준 조회 실패",
  );
  const fees = parseCategoryFees(settings?.category_fees),
    categories = new Map<string, string[]>();
  const applied = raw.filter((r) => r.status === "applied" && r.church_id).map((r) => r.id);
  for (let i = 0; i < applied.length; i += 100)
    for (let offset = 0; ; offset += 1000) {
      const ps =
        checked(
          await db
            .from("people")
            .select("pre_registration_id,name,gender,age_group,lodging,note")
            .in("pre_registration_id", applied.slice(i, i + 100))
            .order("id")
            .range(offset, offset + 999),
          "운영 회비 조회 실패",
        ) ?? [];
      for (const p of ps)
        if (p.pre_registration_id) {
          const cs = categories.get(p.pre_registration_id) ?? [];
          cs.push(personToMember(p).category);
          categories.set(p.pre_registration_id, cs);
        }
      if (ps.length < 1000) break;
    }
  return raw.map((r) => ({
    status: r.status,
    id: r.id,
    manager_name: r.manager_name,
    manager_phone: r.manager_phone,
    church_name: r.church_name,
    paid: r.paid,
    expected_fee:
      r.status === "applied" && r.church_id
        ? sumCategoryFees(categories.get(r.id) ?? [], fees, settings?.pre_reg_fee ?? 0)
        : r.expected_fee,
  }));
}
async function readLinks(db: DB, orderNos: string[]): Promise<OrderLink[]> {
  const links: OrderLink[] = [];
  for (let i = 0; i < orderNos.length; i += 100)
    links.push(
      ...(checked(
        await db
          .from("imweb_order_links")
          .select("order_no,pre_registration_id,manual")
          .in("order_no", orderNos.slice(i, i + 100)),
        "연결 조회 실패",
      ) ?? []),
    );
  return links;
}
async function readSendContacts(db: DB, seasonId: string) {
  return checked(
    await db.from("imweb_send_contacts").select("order_no, phone, manager_name").eq("season_id", seasonId),
    "발송용 연락처 조회 실패",
  ) ?? [];
}
export async function saveSendContacts(
  db: DB,
  seasonId: string,
  contacts: { order_no: string; phone: string; manager_name: string }[],
) {
  for (const c of contacts) {
    const phone = c.phone.replace(/[^0-9]/g, "");
    if (!phone) {
      checked(await db.from("imweb_send_contacts").delete().eq("order_no", c.order_no).eq("season_id", seasonId),
        "발송용 연락처 삭제 실패");
      continue;
    }
    if (!validSendPhone(phone)) throw new Error("발송용 연락처는 010으로 시작하는 11자리만 입력할 수 있습니다.");
    const order = checked(await db.from("imweb_orders").select("order_no").eq("order_no", c.order_no)
      .eq("season_id", seasonId).maybeSingle(), "주문 확인 실패");
    if (!order) throw new Error("현재 시즌 주문이 아닙니다.");
    checked(await db.from("imweb_send_contacts").upsert({ order_no: c.order_no, season_id: seasonId, phone,
      manager_name: c.manager_name.trim() || null, updated_at: new Date().toISOString() }, { onConflict: "order_no" }),
      "발송용 연락처 저장 실패");
  }
  return { saved: contacts.length };
}
async function readAttempts(db: DB, seasonId: string) {
  const rows: (RosterAttempt & { recipient_hash: string })[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page =
      checked(
        await db
          .from("imweb_roster_attempts")
          .select("order_no,attempted_at,status,reason,message_id,recipient_hash")
          .eq("season_id", seasonId)
          .order("attempted_at", { ascending: false })
          .order("id")
          .range(offset, offset + 999),
        "발송 기록 조회 실패",
      ) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
async function readFeeAttempts(db: DB, seasonId: string) {
  const rows: { order_no: string; attempted_at: string; status: string; reason: string | null }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = checked(
      await db.from("imweb_fee_attempts").select("order_no,attempted_at,status,reason")
        .eq("season_id", seasonId).order("attempted_at", { ascending: false }).order("id").range(offset, offset + 999),
      "회비 안내 발송 기록 조회 실패",
    ) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
async function readFeePaidAttempts(db: DB, seasonId: string) {
  const rows: { order_no: string; attempted_at: string; status: string; reason: string | null }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = checked(
      await db.from("imweb_fee_paid_attempts").select("order_no,attempted_at,status,reason")
        .eq("season_id", seasonId).order("attempted_at", { ascending: false }).order("id").range(offset, offset + 999),
      "입금확인 발송 기록 조회 실패",
    ) ?? [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
async function readMatchingMembers(db: DB, registrationIds: string[]): Promise<MatchingMember[]> {
  const members: MatchingMember[] = [];
  for (let i=0; i<registrationIds.length; i+=100) for (let offset=0;;offset+=1000) {
    const page = checked(await db.from("pre_registration_members").select("pre_registration_id,name,phone")
      .in("pre_registration_id", registrationIds.slice(i,i+100)).order("id").range(offset,offset+999), "연결 후보 명단 조회 실패") ?? [];
    members.push(...page);
    if (page.length < 1000) break;
  }
  return members;
}
export async function imwebDashboard(db: DB, seasonId: string, displayCandidates = true) {
  const [{ orders, links }, { registrations, members }, attempts, state, autoIds, sendContacts, feeAttempts, feePaidAttempts] = await Promise.all([
    readOrders(db, seasonId).then(async orders => ({
      orders, links: await readLinks(db, orders.map(o => o.order_no)),
    })),
    readRegistrations(db, seasonId).then(async registrations => ({
      registrations,
      members: indexMembers(displayCandidates ? await readMatchingMembers(db, registrations.map(r => r.id)) : []),
    })),
    readAttempts(db, seasonId),
    db.from("imweb_sync_state").select("synced_at").eq("season_id", seasonId).maybeSingle(),
    readAutoPaymentIds(db, seasonId),
    readSendContacts(db, seasonId),
    readFeeAttempts(db, seasonId),
    readFeePaidAttempts(db, seasonId),
  ]);
  const counted = registrations.map(r => ({ ...r, head_count: members.get(r.id)?.length ?? 0 }));
  const displayRegs = counted.map(r => ({ ...r, manager_phone: maskedOrderPhone(r.manager_phone) }));
  const linksByNumber = new Map(links.map(l => [l.order_no, l]));
  const registered = new Map(registrations.map(r => [r.id, r]));
  const rows: OrderView[] = orders.map((o) => {
    const attempt = attempts.find((a) => a.order_no === o.order_no);
    const link = linksByNumber.get(o.order_no);
    const match = matchOrder(o, registrations, link);
    // Preserve existing saved links; attendee matches are display-only and never automatic.
    const savedId = link?.pre_registration_id && registered.has(link.pre_registration_id)
      ? link.pre_registration_id : match.registration_id;
    const registrationId = displayCandidates ? savedId : match.registration_id;
    const candidates = displayCandidates ? orderLinkCandidates(o, counted, members) : match.candidates;
    const attendeeMatch = candidates.some((c) => c.matched_member_name);
    return {
      ...o,
      ...match,
      registrationPaid: registered.get(savedId ?? "")?.paid ?? false,
      registration_id: registrationId,
      match_status: registrationId ? "linked" : attendeeMatch ? "review" : match.match_status,
      candidates,
      send_phone_set: sendContacts.some((c) => c.order_no === o.order_no),
      fee_notice: feeAttempts.find((a) => a.order_no === o.order_no) ?? null,
      fee_paid_notice: feePaidAttempts.find((a) => a.order_no === o.order_no) ?? null,
      notice: attempt
        ? {
            order_no: attempt.order_no,
            attempted_at: attempt.attempted_at,
            status: attempt.status,
            reason: attempt.reason,
            message_id: attempt.message_id,
          }
        : null,
    };
  });
  const cfg = readSolapiConfig();
  const templateReady =
    !!process.env["SOLAPI_TEMPLATE_ID_ROSTER"]?.trim() &&
    imwebRosterEnabled(process.env["SOLAPI_ROSTER_ENABLED"]) &&
    !!cfg.apiKey &&
    !!cfg.apiSecret &&
    !!cfg.pfId;
  const feeTemplateReady =
    !!process.env["SOLAPI_TEMPLATE_ID_FEE"]?.trim() &&
    imwebFeeEnabled(process.env["SOLAPI_FEE_ENABLED"]) &&
    !!cfg.apiKey &&
    !!cfg.apiSecret &&
    !!cfg.pfId;
  const feePaidTemplateReady =
    !!process.env["SOLAPI_TEMPLATE_ID_FEE_PAID"]?.trim() &&
    imwebFeeEnabled(process.env["SOLAPI_FEE_PAID_ENABLED"]) &&
    !!cfg.apiKey &&
    !!cfg.apiSecret &&
    !!cfg.pfId;
  return {
    seasonId,
    rows,
    feeTemplateReady,
    feePaidTemplateReady,
    feePaidSentAt: Object.fromEntries(
      [...feePaidAttempts].reverse().filter((a) => a.status === "sent").map((a) => [a.order_no, a.attempted_at]),
    ) as Record<string, string>,
    feeSentAt: Object.fromEntries(
      [...feeAttempts].reverse().filter((a) => a.status === "sent").map((a) => [a.order_no, a.attempted_at]),
    ) as Record<string, string>,
    registrations: displayRegs,
    syncedAt: checked(state, "동기화 시각 조회 실패")?.synced_at ?? null,
    templateReady,
    autoPaymentRegistrationIds: autoIds,
    autoPaidExpected: imwebAutoPaymentCandidates(rows, registrations, autoIds).length,
    reviewCount: rows.filter((o) => o.status !== "CANCEL" && o.match_status === "review").length,
  };
}
// 2027 겨울캠프 신청 시작일 (2026-10-15 00:00:00 KST)
const IMWEB_ORDER_START_SEC = Math.floor(Date.parse("2026-10-15T00:00:00+09:00") / 1000);
// 기간 제한 대비 90일 단위로 나눠 조회
const IMWEB_ORDER_WINDOW_SEC = 90 * 24 * 60 * 60;

// GET only. Never retry payment, message or database writes.
export async function readImwebWithRetry(request: () => Promise<Response>, wait = sleep) {
  let response: Response;
  try { response = await request(); }
  catch {
    await wait(1100);
    return request();
  }
  if (![429, 502, 503, 504].includes(response.status)) return response;
  const retry = response.headers.get("retry-after");
  const delay = retry === null ? 1100 :
    /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
  if (!Number.isFinite(delay) || delay > 5000) return response;
  await wait(Math.max(delay, 1100));
  return request();
}

async function requestImweb(path: string, token = "", params: Record<string, string> = {}, orderNos:string[]=[]) {
  const url = new URL(`https://api.imweb.me/v2/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  for (const no of orderNos) url.searchParams.append("order_no[]", no);
  const request = () => fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
      headers: token ? { "ACCESS-TOKEN": token } : {},
    });
  let response: Response;
  try {
    response = await readImwebWithRetry(request);
  } catch {
    throw new Error("아임웹 응답이 지연되거나 연결에 실패했습니다. 기존 사본은 유지됩니다.");
  }
  if (!response.ok)
    throw new Error(`아임웹 조회 실패 (${response.status}). 기존 사본은 유지됩니다.`);
  let body: Obj;
  try {
    body = obj(await response.json());
  } catch {
    throw new Error("아임웹 응답을 확인하지 못했습니다. 기존 사본은 유지됩니다.");
  }
  if (num(body["code"]) !== 200)
    throw new Error("아임웹 조회가 거절되었습니다. 기존 사본은 유지됩니다.");
  return body;
}
function formValue(raw: Obj, title: string) {
  const field = array(raw["form"])
    .map(obj)
    .find((f) => str(f["title"]).replace(/\s/g, "") === title.replace(/\s/g, ""));
  return field ? str(field["value"]).trim() : "";
}
function productGroups(body: Obj) {
  const data = body["data"];
  return (Array.isArray(data) ? data : Object.values(obj(data))).map(obj);
}

async function imwebToken() {
    const apiKey = process.env["IMWEB_API_KEY"]?.trim(),
      secret = process.env["IMWEB_API_SECRET"]?.trim();
    if (!apiKey || !secret) throw new Error("아임웹 인증값이 설정되지 않았습니다.");
    const auth = await requestImweb("auth", "", { key: apiKey, secret });
    const token = str(auth["access_token"]);
    if (!token) throw new Error("아임웹 인증에 실패했습니다.");
    return token;
}

// The provider can report the current page size as data_count. Split full
// windows by order time instead of assuming that 100 means end of list.
export async function collectOrderWindow(
  from: number, to: number,
  read: (from: number, to: number) => Promise<{page: Obj[]; total: number}>,
): Promise<Obj[]> {
  const {page, total} = await read(from, to);
  if (!Number.isSafeInteger(total) || total < page.length || (total > 0 && !page.length))
    throw new Error("아임웹 주문 건수 확인 실패. 기존 사본을 유지합니다.");
  if (page.length < 100 && page.length === total) return page;
  if (from >= to) throw new Error("같은 시각의 주문이 조회 한도를 초과했습니다.");
  const mid = Math.floor((from + to) / 2);
  const left = await collectOrderWindow(from, mid, read);
  const right = await collectOrderWindow(mid + 1, to, read);
  const rows = [...left, ...right];
  const ids = new Set(rows.map(r => str(r["order_no"])));
  if (ids.size < total || page.some(r => !ids.has(str(r["order_no"]))))
    throw new Error("아임웹 주문이 조회 중 변경되거나 누락됐습니다. 다시 동기화해 주세요.");
  return rows;
}

export async function syncImweb(db: DB, seasonId: string, onlyIfStale: boolean, scheduled?: "recent"|"status"|"full") {
  const deadline = Date.now() + 125_000; // leave headroom before the 3-minute sync lock expires
  const owner = crypto.randomUUID(),
    key = "imweb-sync";
  const claimed = checked(
    await db.rpc("claim_imweb_operation", { p_key: key, p_owner: owner }),
    "동기화 잠금 실패",
  );
  if (!claimed) return { busy: true, message: "동기화가 진행 중입니다. 잠시 후 다시 눌러 주세요." };
  try {
    const state = checked(
      await db.from("imweb_sync_state").select("synced_at").eq("season_id", seasonId).maybeSingle(),
      "동기화 상태 조회 실패",
    );
    const age = state?.synced_at ? Date.now() - Date.parse(state.synced_at) : NaN;
    if (onlyIfStale && age >= 0 && age < (scheduled? 15_000:ORDER_SYNC_INTERVAL))
      return { busy: false, cached: true, message: "최근 동기화 사본을 사용합니다." };
    const token = await imwebToken();
    const rawOrders: Obj[] = [];
    const seen = new Set<string>();
    let nextPageAt = 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const checkDeadline = () => {
      if (Date.now() > deadline) throw new Error("주문 확인 시간이 초과되었습니다. 기존 사본을 유지합니다.");
    };
    const recent=scheduled==="recent" && !!state?.synced_at;
    const start=recent?Math.max(IMWEB_ORDER_START_SEC,nowSec-86400):IMWEB_ORDER_START_SEC;
    for (let from = start; from <= nowSec; from += IMWEB_ORDER_WINDOW_SEC) {
      const to = Math.min(from + IMWEB_ORDER_WINDOW_SEC - 1, nowSec);
      const orders = await collectOrderWindow(from, to, async (begin, end) => {
        checkDeadline();
        if (nextPageAt > Date.now()) await sleep(nextPageAt - Date.now());
        nextPageAt = Date.now() + 1050;
        const body = await requestImweb("shop/orders", token, {
          offset: "0", limit: "100",
          order_date_from: String(begin), order_date_to: String(end),
        });
        const data = obj(body["data"]), pagination = obj(data["pagenation"] ?? data["pagination"]);
        if (!Array.isArray(data["list"]) || !/^\d+$/.test(str(pagination["data_count"])))
          throw new Error("주문 페이지 확인 실패. 기존 사본은 유지됩니다.");
        return {page: data["list"].map(obj), total: Number(pagination["data_count"])};
      });
      for (const entry of orders) {
        const id = str(entry["order_no"]);
        if (!id || seen.has(id)) throw new Error("주문번호가 없거나 중복되었습니다. 기존 사본은 유지됩니다.");
        seen.add(id);
        rawOrders.push(entry);
      }
    }
    const [old, regs] = await Promise.all([
      readOrders(db, seasonId),
      readRegistrations(db, seasonId),
    ]);
    const saved = new Map(old.map((o) => [o.order_no, o])),
      pending: ImwebOrder[] = [];
    const now = new Date().toISOString();
    if (!recent && old.some(o => !seen.has(o.order_no)))
      throw new Error("기존 주문 일부가 조회되지 않았습니다. 동기화를 중단하고 이전 내역을 유지합니다.");
    // Group by the provider's outer order number, never by response position.
    const grouped=new Map<string,Obj[]>();
    const ids=rawOrders.filter(raw=>{
      const prior=saved.get(str(raw["order_no"]));
      return scheduled==="full"||!prior?.region_fetched_at||imwebNeedsDetail(prior,str(raw["status"]),num(obj(raw["payment"])["total_price"]));
    }).map(o=>str(o["order_no"]));
    for(let i=0;i+1<ids.length;i+=25){
      checkDeadline();
      if (i) await sleep(1050);
      const batch=ids.slice(i,i+25);
      try {
        const body=await requestImweb("shop/prod-orders",token,{},batch);
        const index=obj(body["data"]);
        for(const id of batch){
          const groups=productGroups({data:index[id]});
          if(groups.length&&groups.every(g=>array(g["items"]).length&&str(g["status"])))grouped.set(id,groups);
        }
        if(!grouped.size) break;
      }catch(e){
        if(e instanceof Error && /429|503|지연/.test(e.message))throw e;
        break; // Unsupported batch format: fall back to the original detail endpoint.
      }
    }
    let lastDetail = 0;
    for (const raw of rawOrders) {
      checkDeadline();
      const orderNo = str(raw["order_no"]);
      if (!orderNo) throw new Error("주문번호가 없는 응답입니다.");
      const payment = obj(raw["payment"]),
        existing = saved.get(orderNo),
        total = num(payment["total_price"]);
      // The actual v2 list currently omits status. Never skip a status read in that case.
      const needsDetail =
        scheduled==="full" || !existing?.region_fetched_at || imwebNeedsDetail(existing, str(raw["status"]), total);
      let order = existing;
      if (needsDetail) {
        if(!grouped.has(orderNo)){
          await sleep(Math.max(0, 260 - (Date.now() - lastDetail)));
          lastDetail = Date.now();
        }
        const groups = grouped.get(orderNo) ?? productGroups(
          await requestImweb(`shop/orders/${encodeURIComponent(orderNo)}/prod-orders`, token),
        );
        const allItems = groups.flatMap((g) => array(g["items"]).map(obj));
        const items = allItems.filter((i) => [15, 16].includes(num(i["prod_no"])));
        if (!groups.length || !allItems.length || (!items.length && existing))
          throw new Error("품목 내역이 불완전합니다. 기존 사본을 유지합니다.");
        if (!items.length) continue;
        const statuses = [
          ...new Set(
            groups
              .filter((g) =>
                array(g["items"])
                  .map(obj)
                  .some((i) => [15, 16].includes(num(i["prod_no"]))),
              )
              .map((g) => str(g["status"])),
          ),
        ];
        const status =
          str(raw["status"]) ||
          (statuses.length === 1
            ? (statuses[0] ?? "")
            : statuses.includes("CANCEL")
              ? "PARTIAL_CANCEL"
              : "REVIEW");
        const orderTime = timestamp(raw["order_time"]);
        if (!orderTime || !status || !Number.isSafeInteger(total) || total < 0)
          throw new Error("주문 금액·상태·시각 확인이 필요합니다.");
        order = {
          order_no: orderNo,
          season_id: seasonId,
          order_time: orderTime,
          status: allItems.length !== items.length ? "MIXED_PRODUCTS" : status,
          pay_type: str(payment["pay_type"]),
          payment_time: timestamp(payment["payment_time"]),
          total_price: total,
          prod_no: campProducts(items.map(i=>({code:num(i["prod_no"]),count:num(obj(i["payment"])["count"])}))),
          quantity: items.reduce((n, i) => n + num(obj(i["payment"])["count"]), 0),
          church_name: formValue(raw, "교회이름"),
          denomination: formValue(raw, "교단") || formValue(raw, "교단명"),
          manager_name: formValue(raw, "신청자(담당자)이름"),
          manager_phone: digitsOnly(formValue(raw, "신청자(담당자) 연락처")),
          region: formValue(raw, "지역"),
          region_fetched_at: now,
          synced_at: now,
        };
      }
      if (order)
        pending.push({
          ...order,
          region: formValue(raw, "지역"),
          region_fetched_at: now,
          synced_at: now,
        });
    }
    if(scheduled && scheduled!=="full"){
      // Only upsert changed orders. The RPC does not delete orders absent from its input.
      for(let i=pending.length-1;i>=0;i--){
        const next=pending[i]!,prior=saved.get(next.order_no);
        if(prior && (Object.keys(next) as (keyof ImwebOrder)[]).every(k=>k==="synced_at"||k==="region_fetched_at"||k==="order_time"|| (k==="payment_time"?Date.parse(String(next[k]))===Date.parse(String(prior[k])):false)||JSON.stringify(next[k])===JSON.stringify(prior[k])))pending.splice(i,1);
      }
    }
    const links = await readLinks(
      db,
      pending.map((o) => o.order_no),
    );
    checkDeadline();
    const automatic = pending
      .filter((o) => !links.find((l) => l.order_no === o.order_no)?.manual)
      .map((o) => ({
        order_no: o.order_no,
        pre_registration_id: matchOrder(o, regs).registration_id,
      }));
    checked(
      await db.rpc("commit_imweb_sync_with_region", {
        p_season: seasonId,
        p_orders: pending as unknown as Json,
        p_links: automatic as unknown as Json,
        p_time: new Date().toISOString(),
      }),
      "주문 사본 저장 실패. 기존 사본은 유지됩니다.",
    );
    // A partial view must not trigger financial or cancellation decisions.
    if(recent)return {busy:false,cached:!pending.length,message:"변경분 확인 완료"};
    // Candidate display must never change the existing automatic-payment inputs.
    const dashboard = await imwebDashboard(db, seasonId, false);
    const candidates = imwebAutoPaymentCandidates(
      dashboard.rows, dashboard.registrations, dashboard.autoPaymentRegistrationIds,
    );
    let paidCount = 0;
    for (const reg of candidates) {
      const active = checked(
        await db.from("seasons").select("is_active").eq("id", seasonId).maybeSingle(),
        "자동 납부 시즌 확인 실패",
      );
      if (!active?.is_active) throw new Error("활성 시즌이 변경되어 자동 납부를 중단했습니다.");
      const paidAt = new Date().toISOString();
      const amount = paymentSummary(
        dashboard.rows.filter((o) => o.registration_id === reg.id), reg.expected_fee,
      ).confirmedAmount;
      // Reserve once before the write: an uncertain update must never be retried automatically.
      const reservation = await db.from("imweb_auto_payment_log").insert({
        pre_registration_id: reg.id, season_id: seasonId, paid_at: paidAt, amount,
      }).select("id").single();
      if (reservation.error?.code === "23505") continue;
      const log = checked(reservation, "주문 저장 완료. 자동 납부 기록 생성에 실패했습니다.");
      if (!log) throw new Error("주문 저장 완료. 자동 납부 기록 확인이 필요합니다.");
      const updated = checked(
        await db.from("pre_registrations").update({ paid: true, paid_at: paidAt })
          .eq("id", reg.id).eq("season_id", seasonId).eq("paid", false).select("id"),
        "주문 저장 완료. 자동 납부 결과를 확인하지 못했습니다. 기록을 유지하며 자동 재처리하지 않습니다. 관리자 확인이 필요합니다.",
      );
      if (updated?.length) paidCount++;
      else checked(
        await db.from("imweb_auto_payment_log").delete().eq("id", log.id),
        "주문 저장 완료. 납부 변경은 없으며 자동 납부 기록 확인이 필요합니다.",
      );
    }
    let message = `${pending.length}건 동기화 완료 · 자동 납부 ${paidCount}건`;
    let cancellation;
    try {
      cancellation = await runHomepageCancellationArchive(db, seasonId);
    } catch (error) {
      message += ` · 취소 보관 오류: ${error instanceof Error ? error.message : "알 수 없는 오류"}`;
    }
    if (cancellation?.archived.length) {
      const people = cancellation.archived.reduce((sum, row) => sum + row.people, 0);
      const names = cancellation.archived.slice(0, 5).map((row) => row.churchName).join(", ");
      const rest = cancellation.archived.length > 5 ? ` 외 ${cancellation.archived.length - 5}곳` : "";
      message += ` · 홈페이지 취소로 ${cancellation.archived.length}곳(${people}명)이 인원에서 제외되었습니다: ${names}${rest}`;
    }
    if (cancellation?.errors.length)
      message += ` · 취소 보관 오류: ${cancellation.errors.join(" · ")}`;
    return { busy: false, message };
  } finally {
    checked(
      await db.rpc("release_imweb_operation", { p_key: key, p_owner: owner }),
      "동기화 잠금 해제 실패. 관리자 확인이 필요합니다.",
    );
  }
}
export async function linkImwebOrder(
  db: DB,
  seasonId: string,
  orderNo: string,
  registrationId: string | null,
) {
  const owner = crypto.randomUUID(),
    key = "imweb-sync";
  if (
    !checked(
      await db.rpc("claim_imweb_operation", { p_key: key, p_owner: owner }),
      "연결 잠금 실패",
    )
  )
    throw new Error("동기화가 진행 중입니다. 잠시 후 다시 눌러 주세요.");
  try {
    const order = checked(
      await db
        .from("imweb_orders")
        .select("order_no")
        .eq("season_id", seasonId)
        .eq("order_no", orderNo)
        .maybeSingle(),
      "주문 조회 실패",
    );
    if (!order) throw new Error("활성 시즌 주문이 아닙니다.");
    if (
      registrationId &&
      !checked(
        await db
          .from("pre_registrations")
          .select("id")
          .eq("id", registrationId)
          .eq("season_id", seasonId)
          .maybeSingle(),
        "접수 조회 실패",
      )
    )
      throw new Error("활성 시즌 접수가 아닙니다.");
    const active = checked(
      await db.from("seasons").select("is_active").eq("id", seasonId).maybeSingle(),
      "시즌 확인 실패",
    );
    if (!active?.is_active) throw new Error("활성 시즌이 변경되었습니다.");
    checked(
      await db
        .from("imweb_order_links")
        .upsert({
          order_no: orderNo,
          pre_registration_id: registrationId,
          manual: true,
          updated_at: new Date().toISOString(),
        }),
      "연결 저장 실패",
    );
    return { ok: true };
  } finally {
    checked(
      await db.rpc("release_imweb_operation", { p_key: key, p_owner: owner }),
      "연결 잠금 해제 실패",
    );
  }
}
async function hash(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  )
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}
export async function rosterPreview(
  db: DB,
  seasonId: string,
  includeSent: boolean,
  orderNos?: string[],
) {
  const dashboard = await imwebDashboard(db, seasonId),
    attempts = await readAttempts(db, seasonId);
  // Preview and send share these rows, so saved send-only contacts are judged identically.
  const rows = applySendContacts(dashboard.rows, await readSendContacts(db, seasonId));
  const groups = orderNos
      ? selectedRosterTargets(rows, orderNos, true)
      : rosterTargets(rows, true),
    sentPhones: string[] = [],
    sentTimes: Record<string,string> = {};
  for (const g of groups.valid)
    if (attempts.some((a) => a.status === "sent" && a.recipient_hash)) {
      const h = await hash(g.phone);
      const sentAttempt = attempts.find((a) => a.status === "sent" && a.recipient_hash === h);
      if (sentAttempt) { sentPhones.push(g.phone); sentTimes[g.phone] = sentAttempt.attempted_at; }
    }
  const targets = orderNos
    ? selectedRosterTargets(rows, orderNos, includeSent, sentPhones)
    : rosterTargets(rows, includeSent, sentPhones);
  const exclusions = orderNos
    ? selectedRosterTargets(rows, orderNos, includeSent, sentPhones)
    : selectedRosterTargets(
        rows.filter((o) => o.match_status === "missing"),
        rows
          .filter((o) => o.match_status === "missing" && o.status !== "CANCEL")
          .map((o) => o.order_no),
        includeSent,
        sentPhones,
      );
  const lists = rosterPreviewLists(rows, targets.valid, includeSent, sentTimes, orderNos);
  const version = await hash(
    JSON.stringify([
      orderNos ? [...new Set(orderNos)].sort() : null,
      includeSent,
      lists,
      exclusions.excluded,
      exclusions.reviewCount,
      targets.valid.map((g) => [
        g.phone,
        g.orders.map((o) => [
          o.order_no,
          o.church_name,
          o.manager_name,
          o.status,
          o.notice?.attempted_at,
          o.registration_id,
          o.match_status,
        ]),
      ]),
    ]),
  );
  return {
    targets,
    ...lists,
    version,
    templateReady: dashboard.templateReady,
    count: targets.valid.length,
    orderCount: targets.valid.reduce((n, g) => n + g.orders.length, 0),
    excluded: exclusions.excluded,
    reviewCount: exclusions.reviewCount,
    invalid: targets.invalid.map((o) => ({
      order_no: o.order_no,
      church_name: o.church_name,
      reason: "번호 오류",
    })),
  };
}
export async function sendRosterNotices(
  db: DB,
  seasonId: string,
  includeSent: boolean,
  version: string,
  orderNos?: string[],
) {
  const owner = crypto.randomUUID(),
    key = "imweb-sync";
  if (
    !checked(
      await db.rpc("claim_imweb_operation", { p_key: key, p_owner: owner }),
      "발송 잠금 실패",
    )
  )
    throw new Error("처리 중입니다.");
  try {
    const preview = await rosterPreview(db, seasonId, includeSent, orderNos);
    if (!preview.templateReady) throw new Error("템플릿 승인 대기");
    if (preview.version !== version) throw new Error("대상이 변경되었습니다. 다시 확인해 주세요.");
    const config = {
      ...readSolapiConfig(),
      templateId: process.env["SOLAPI_TEMPLATE_ID_ROSTER"]?.trim() ?? "",
      fallbackSms: false,
    };
    let sent = 0,
      failed = 0;
    for (const group of preview.targets.valid) {
      const first = group.orders[0];
      if (!first) continue;
      const recipientHash = await hash(group.phone),
        phoneKey = `imweb-roster:${seasonId}:${recipientHash}`;
      if (
        !checked(
          await db.rpc("claim_imweb_operation", { p_key: phoneKey, p_owner: owner }),
          "연락처 발송 잠금 실패",
        )
      ) {
        failed++;
        continue;
      }
      const attemptedAt = new Date().toISOString();
      const records = checked(
        await db
          .from("imweb_roster_attempts")
          .insert(
            group.orders.map((o) => ({
              order_no: o.order_no,
              season_id: seasonId,
              recipient_hash: recipientHash,
              attempted_at: attemptedAt,
              status: "sending",
            })),
          )
          .select("id"),
        "발송 기록 생성 실패",
      );
      let status = "failed",
        reason: string | null = "응답을 확인하지 못했습니다. 솔라피 접수 여부를 확인해 주세요.",
        messageId: string | null = null,
        definitive = false;
      try {
        const response = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(12000),
          headers: {
            "Content-Type": "application/json",
            Authorization: await solapiAuthorization(config),
          },
          body: JSON.stringify({
            messages: [
              {
                to: group.phone,
                type: "ATA",
                kakaoOptions: {
                  pfId: config.pfId,
                  templateId: config.templateId,
                  disableSms: true,
                  variables: { "#{교회명}": first.church_name, "#{담당자명}": rosterManagerName(first.manager_name) },
                },
              },
            ],
            showMessageList: true,
            strict: true,
            allowDuplicates: false,
          }),
        });
        const body = obj(await response.json()),
          rejected = array(body["failedMessageList"]).map(obj)[0];
        const accepted = array(body["messageList"])
          .map(obj)
          .find((m) => str(m["statusCode"]) === "2000" && str(m["messageId"]));
        if (response.ok && accepted && !rejected) {
          status = "sent";
          reason = null;
          messageId = str(accepted["messageId"]);
          definitive = true;
          sent++;
        } else if (rejected || (response.status >= 400 && response.status < 500)) {
          reason = `솔라피 발송 거절 (${rejected ? str(rejected["statusCode"]) : response.status}). 템플릿·채널·잔액을 확인해 주세요.`;
          definitive = true;
          failed++;
        } else failed++;
      } catch {
        failed++;
      }
      const ids = (records ?? []).map((r) => r.id);
      checked(
        await db
          .from("imweb_roster_attempts")
          .update({ status, reason, message_id: messageId })
          .in("id", ids),
        "발송 결과 저장 실패. 재발송 전 접수 여부를 확인해 주세요.",
      );
      // Keep the per-phone lock after an ambiguous timeout: an accepted message must not be sent twice.
      if (definitive)
        checked(
          await db.rpc("release_imweb_operation", { p_key: phoneKey, p_owner: owner }),
          "발송 잠금 해제 실패",
        );
    }
    return { sent, failed };
  } finally {
    checked(
      await db.rpc("release_imweb_operation", { p_key: key, p_owner: owner }),
      "발송 잠금 해제 실패",
    );
  }
}

// 회비 납부 안내: 주문 건별 발송. 대상은 항상 DB 사본에서 다시 판정한다.
export async function feePreview(db: DB, seasonId: string, includeSent: boolean, orderNos?: string[]) {
  const dashboard = await imwebDashboard(db, seasonId, false);
  const rows = applySendContacts(dashboard.rows, await readSendContacts(db, seasonId));
  const lists = feeTargets(rows, includeSent, dashboard.feeSentAt, orderNos);
  const version = await hash(
    JSON.stringify([
      "fee",
      orderNos ? [...new Set(orderNos)].sort() : null,
      includeSent,
      lists.recipients,
      lists.excludedRows,
      lists.targets.map((o) => [o.order_no, digitsOnly(o.manager_phone), o.manager_name, o.status, o.pay_type]),
    ]),
  );
  return { ...lists, version, templateReady: dashboard.feeTemplateReady, count: lists.targets.length };
}
export async function sendFeeNotices(
  db: DB,
  seasonId: string,
  includeSent: boolean,
  version: string,
  orderNos?: string[],
) {
  const cfg = readSolapiConfig();
  const templateId = process.env["SOLAPI_TEMPLATE_ID_FEE"]?.trim() ?? "";
  if (!templateId || !imwebFeeEnabled(process.env["SOLAPI_FEE_ENABLED"]) || !cfg.apiKey || !cfg.apiSecret || !cfg.pfId)
    throw new Error("템플릿 승인 대기");
  const syncedAt = async () =>
    checked(
      await db.from("imweb_sync_state").select("synced_at").eq("season_id", seasonId).maybeSingle(),
      "동기화 상태 조회 실패",
    )?.synced_at ?? null;
  // 5분 넘은 사본으로는 보내지 않는다. 동기화가 실패하면 여기서 중단된다.
  if (unpaidOrderSyncStatus(await syncedAt(), Date.now()).needsSync) {
    const synced = await syncImweb(db, seasonId, false);
    if (synced.busy) throw new Error(synced.message);
    if (unpaidOrderSyncStatus(await syncedAt(), Date.now()).needsSync)
      throw new Error("동기화를 확인하지 못해 발송하지 않았습니다.");
  }
  const owner = crypto.randomUUID(),
    key = "imweb-sync";
  if (!checked(await db.rpc("claim_imweb_operation", { p_key: key, p_owner: owner }), "발송 잠금 실패"))
    throw new Error("동기화가 진행 중입니다. 잠시 후 다시 눌러 주세요.");
  try {
    const preview = await feePreview(db, seasonId, includeSent, orderNos);
    if (!preview.templateReady) throw new Error("템플릿 승인 대기");
    if (preview.version !== version) throw new Error("대상이 변경되었습니다. 다시 확인해 주세요.");
    // Check the provider again before recording or sending any fee request.
    // A recent global sync does not prove that an individual order is still unpaid.
    if (preview.targets.length) {
      const token = await imwebToken();
      const start = Date.now();
      for (const [index, order] of preview.targets.entries()) {
        if (Date.now() - start > 60000) throw new Error("발송 전 입금 확인 시간이 초과됐습니다. 대상을 나눠 주세요.");
        if (index) await sleep(260);
        const groups = productGroups(await requestImweb(
          `shop/orders/${encodeURIComponent(order.order_no)}/prod-orders`, token,
        ));
        if (!groups.length || groups.some(g => g["status"] !== "PAY_WAIT" || !array(g["items"]).length))
          throw new Error("입금대기가 아닌 주문이 있거나 상태를 확인하지 못했습니다. 발송을 중단했습니다. 동기화 후 다시 확인해 주세요.");
      }
    }
    const config = { ...cfg, templateId, fallbackSms: false };
    let sent = 0,
      failed = 0;
    for (const order of preview.targets) {
      const phone = digitsOnly(order.manager_phone),
        orderKey = `imweb-fee:${seasonId}:${order.order_no}`;
      if (!checked(await db.rpc("claim_imweb_operation", { p_key: orderKey, p_owner: owner }), "주문 발송 잠금 실패")) {
        failed++;
        continue;
      }
      const record = checked(
        await db.from("imweb_fee_attempts").insert({ order_no: order.order_no, season_id: seasonId,
          recipient_hash: await hash(phone), attempted_at: new Date().toISOString(), status: "sending" })
          .select("id").single(),
        "발송 기록 생성 실패",
      );
      let status = "failed",
        reason: string | null = "응답을 확인하지 못했습니다. 솔라피 접수 여부를 확인해 주세요.",
        messageId: string | null = null,
        definitive = false;
      try {
        const response = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(12000),
          headers: { "Content-Type": "application/json", Authorization: await solapiAuthorization(config) },
          body: JSON.stringify({
            messages: [
              {
                to: phone,
                type: "ATA",
                kakaoOptions: { pfId: config.pfId, templateId: config.templateId, disableSms: true, variables: feeVariables(order) },
              },
            ],
            showMessageList: true,
            strict: true,
            allowDuplicates: false,
          }),
        });
        const body = obj(await response.json()),
          rejected = array(body["failedMessageList"]).map(obj)[0];
        const accepted = array(body["messageList"])
          .map(obj)
          .find((m) => str(m["statusCode"]) === "2000" && str(m["messageId"]));
        if (response.ok && accepted && !rejected) {
          status = "sent";
          reason = null;
          messageId = str(accepted["messageId"]);
          definitive = true;
          sent++;
        } else if (rejected || (response.status >= 400 && response.status < 500)) {
          reason = `솔라피 발송 거절 (${rejected ? str(rejected["statusCode"]) : response.status}). 템플릿·채널·잔액을 확인해 주세요.`;
          definitive = true;
          failed++;
        } else failed++;
      } catch {
        failed++;
      }
      checked(
        await db.from("imweb_fee_attempts").update({ status, reason, message_id: messageId }).eq("id", record?.id ?? ""),
        "발송 결과 저장 실패. 재발송 전 접수 여부를 확인해 주세요.",
      );
      // 응답이 불확실하면 주문 잠금을 남겨 같은 주문에 두 번 보내지 않는다.
      if (definitive)
        checked(await db.rpc("release_imweb_operation", { p_key: orderKey, p_owner: owner }), "발송 잠금 해제 실패");
    }
    return { sent, failed };
  } finally {
    checked(await db.rpc("release_imweb_operation", { p_key: key, p_owner: owner }), "발송 잠금 해제 실패");
  }
}

// 회비 납부 완료 안내(입금확인): 선택한 주문만, 주문 건별 발송. 대상은 항상 DB 사본에서 다시 판정한다.
export async function feePaidPreview(db: DB, seasonId: string, includeSent: boolean, orderNos: string[]) {
  const dashboard = await imwebDashboard(db, seasonId, false);
  const rows = applySendContacts(dashboard.rows, await readSendContacts(db, seasonId));
  const lists = feePaidTargets(rows, includeSent, dashboard.feePaidSentAt, orderNos);
  const version = await hash(
    JSON.stringify([
      "fee-paid",
      [...new Set(orderNos)].sort(),
      includeSent,
      lists.recipients,
      lists.excludedRows,
      lists.targets.map((o) => [o.order_no, digitsOnly(o.manager_phone), o.manager_name, o.status, o.pay_type]),
    ]),
  );
  return { ...lists, version, templateReady: dashboard.feePaidTemplateReady, count: lists.targets.length };
}
export async function sendFeePaidNotices(
  db: DB,
  seasonId: string,
  includeSent: boolean,
  version: string,
  orderNos: string[],
) {
  const cfg = readSolapiConfig();
  const templateId = process.env["SOLAPI_TEMPLATE_ID_FEE_PAID"]?.trim() ?? "";
  if (!templateId || !imwebFeeEnabled(process.env["SOLAPI_FEE_PAID_ENABLED"]) || !cfg.apiKey || !cfg.apiSecret || !cfg.pfId)
    throw new Error("템플릿 승인 대기");
  const syncedAt = async () =>
    checked(
      await db.from("imweb_sync_state").select("synced_at").eq("season_id", seasonId).maybeSingle(),
      "동기화 상태 조회 실패",
    )?.synced_at ?? null;
  // 5분 넘은 사본으로는 보내지 않는다. 동기화가 실패하면 여기서 중단된다.
  if (unpaidOrderSyncStatus(await syncedAt(), Date.now()).needsSync) {
    const synced = await syncImweb(db, seasonId, false);
    if (synced.busy) throw new Error(synced.message);
    if (unpaidOrderSyncStatus(await syncedAt(), Date.now()).needsSync)
      throw new Error("동기화를 확인하지 못해 발송하지 않았습니다.");
  }
  const owner = crypto.randomUUID(),
    key = "imweb-sync";
  if (!checked(await db.rpc("claim_imweb_operation", { p_key: key, p_owner: owner }), "발송 잠금 실패"))
    throw new Error("동기화가 진행 중입니다. 잠시 후 다시 눌러 주세요.");
  try {
    const preview = await feePaidPreview(db, seasonId, includeSent, orderNos);
    if (!preview.templateReady) throw new Error("템플릿 승인 대기");
    if (preview.version !== version) throw new Error("대상이 변경되었습니다. 다시 확인해 주세요.");
    const config = { ...cfg, templateId, fallbackSms: false };
    let sent = 0,
      failed = 0;
    for (const order of preview.targets) {
      const phone = digitsOnly(order.manager_phone),
        orderKey = `imweb-fee-paid:${seasonId}:${order.order_no}`;
      if (!checked(await db.rpc("claim_imweb_operation", { p_key: orderKey, p_owner: owner }), "주문 발송 잠금 실패")) {
        failed++;
        continue;
      }
      const record = checked(
        await db.from("imweb_fee_paid_attempts").insert({ order_no: order.order_no, season_id: seasonId,
          recipient_hash: await hash(phone), attempted_at: new Date().toISOString(), status: "sending" })
          .select("id").single(),
        "발송 기록 생성 실패",
      );
      let status = "failed",
        reason: string | null = "응답을 확인하지 못했습니다. 솔라피 접수 여부를 확인해 주세요.",
        messageId: string | null = null,
        definitive = false;
      try {
        const response = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(12000),
          headers: { "Content-Type": "application/json", Authorization: await solapiAuthorization(config) },
          body: JSON.stringify({
            messages: [
              {
                to: phone,
                type: "ATA",
                kakaoOptions: { pfId: config.pfId, templateId: config.templateId, disableSms: true, variables: feePaidVariables(order) },
              },
            ],
            showMessageList: true,
            strict: true,
            allowDuplicates: false,
          }),
        });
        const body = obj(await response.json()),
          rejected = array(body["failedMessageList"]).map(obj)[0];
        const accepted = array(body["messageList"])
          .map(obj)
          .find((m) => str(m["statusCode"]) === "2000" && str(m["messageId"]));
        if (response.ok && accepted && !rejected) {
          status = "sent";
          reason = null;
          messageId = str(accepted["messageId"]);
          definitive = true;
          sent++;
        } else if (rejected || (response.status >= 400 && response.status < 500)) {
          reason = `솔라피 발송 거절 (${rejected ? str(rejected["statusCode"]) : response.status}). 템플릿·채널·잔액을 확인해 주세요.`;
          definitive = true;
          failed++;
        } else failed++;
      } catch {
        failed++;
      }
      checked(
        await db.from("imweb_fee_paid_attempts").update({ status, reason, message_id: messageId }).eq("id", record?.id ?? ""),
        "발송 결과 저장 실패. 재발송 전 접수 여부를 확인해 주세요.",
      );
      // 응답이 불확실하면 주문 잠금을 남겨 같은 주문에 두 번 보내지 않는다.
      if (definitive)
        checked(await db.rpc("release_imweb_operation", { p_key: orderKey, p_owner: owner }), "발송 잠금 해제 실패");
    }
    return { sent, failed };
  } finally {
    checked(await db.rpc("release_imweb_operation", { p_key: key, p_owner: owner }), "발송 잠금 해제 실패");
  }
}
