import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  authorizeImweb,
  readHomepageStats,
  readHomepageLodgingSummary,
  imwebDashboard,
  syncImweb,
  linkImwebOrder,
  rosterPreview,
  sendRosterNotices,
  saveSendContacts,
  feePreview,
  sendFeeNotices,
  feePaidPreview,
  sendFeePaidNotices,
} from "./imweb-orders.server";
const auth = z.object({ password: z.string().default("") });
const rosterInput = auth.extend({
  includeSent: z.boolean(),
  orderNos: z.array(z.string().min(1).max(80)).max(5000).optional(),
});
export const getImwebOrders = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => auth.strict().parse(v))
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password);
    return imwebDashboard(db, seasonId);
  });
export const syncImwebOrders = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => auth.extend({ onlyIfStale: z.boolean() }).strict().parse(v))
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password);
    return syncImweb(db, seasonId, data.onlyIfStale);
  });
export const setImwebOrderLink = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    auth
      .extend({ orderNo: z.string().min(1).max(80), registrationId: z.string().uuid().nullable() })
      .strict()
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password);
    return linkImwebOrder(db, seasonId, data.orderNo, data.registrationId);
  });
export const previewRosterNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => rosterInput.strict().parse(v))
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    const p = await rosterPreview(db, seasonId, data.includeSent, data.orderNos);
    return {
      recipients: p.recipients,
      excludedRows: p.excludedRows,
      resendCount: p.resendCount,
      version: p.version,
      count: p.count,
      orderCount: p.orderCount,
      invalid: p.invalid,
      templateReady: p.templateReady,
      excluded: p.excluded,
      reviewCount: p.reviewCount,
    };
  });
export const sendImwebRosterNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    rosterInput
      .extend({ version: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    return sendRosterNotices(db, seasonId, data.includeSent, data.version, data.orderNos);
  });
export const saveImwebSendContacts = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    auth
      .extend({
        contacts: z
          .array(z.object({ order_no: z.string().min(1).max(80), phone: z.string().max(20), manager_name: z.string().max(40) }).strict())
          .max(500),
      })
      .strict()
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    return saveSendContacts(db, seasonId, data.contacts);
  });
export const previewFeeNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => rosterInput.strict().parse(v))
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    const p = await feePreview(db, seasonId, data.includeSent, data.orderNos);
    return {
      recipients: p.recipients,
      excludedRows: p.excludedRows,
      resendCount: p.resendCount,
      version: p.version,
      count: p.count,
      orderCount: p.count,
      invalid: [] as { order_no: string; church_name: string; reason: string }[],
      templateReady: p.templateReady,
    };
  });
export const sendImwebFeeNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    rosterInput
      .extend({ version: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    return sendFeeNotices(db, seasonId, data.includeSent, data.version, data.orderNos);
  });
const feePaidInput = auth.extend({
  includeSent: z.boolean(),
  orderNos: z.array(z.string().min(1).max(80)).min(1).max(5000),
});
export const previewFeePaidNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => feePaidInput.strict().parse(v))
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    const p = await feePaidPreview(db, seasonId, data.includeSent, data.orderNos);
    return {
      recipients: p.recipients,
      excludedRows: p.excludedRows,
      resendCount: p.resendCount,
      version: p.version,
      count: p.count,
      orderCount: p.count,
      invalid: [] as { order_no: string; church_name: string; reason: string }[],
      templateReady: p.templateReady,
    };
  });
export const sendImwebFeePaidNotices = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    feePaidInput
      .extend({ version: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .parse(v),
  )
  .handler(async ({ data }) => {
    const { db, seasonId } = await authorizeImweb(data.password, true);
    return sendFeePaidNotices(db, seasonId, data.includeSent, data.version, data.orderNos);
  });

export const getHomepageStats = createServerFn({method:"POST"})
  .inputValidator((v:unknown)=>auth.extend({seasonId:z.string().uuid()}).strict().parse(v))
  .handler(async ({data})=>{
    const {db,seasonId}=await authorizeImweb(data.password);
    if(seasonId!==data.seasonId)throw new Error("시즌이 변경되었습니다.");
    return readHomepageStats(db,seasonId);
  });

// Fresh read-only homepage lodging summary, using the active season checked by existing authorization.
export const getHomepageLodgingSummary = createServerFn({method:"POST"})
  .inputValidator((v:unknown)=>auth.extend({seasonId:z.string().uuid()}).strict().parse(v))
  .handler(async ({data})=>{
    const {db,seasonId}=await authorizeImweb(data.password);
    if(seasonId!==data.seasonId)throw new Error("시즌이 변경되었습니다.");
    return readHomepageLodgingSummary(db,seasonId);
  });
