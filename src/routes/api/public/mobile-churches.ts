import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { activeSeason, adminDb, readAll, readPeopleOfChurches, roleOf } from "@/lib/mobile-api.server";

const ChurchRow = z.object({
  id: z.string(),
  name: z.string(),
  denomination: z.string().nullable(),
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  source: z.string(),
  isCheckedIn: z.boolean(),
  actualCount: z.number().nullable(),
  total: z.number(),
  lodging: z.number(),
  paid: z.boolean(),
  amount: z.number().nullable(),
  createdAt: z.string(),
});

export const Route = createFileRoute("/api/public/mobile-churches")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "searchAttendees",
        input: z.object({ query: z.string().trim().min(2).max(60) }),
        output: z.object({ churchIds: z.array(z.string()) }),
        handler: async ({ userId, input }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await activeSeason(db);
          if (!season) return { churchIds: [] };
          // Use a POST body to keep participant names out of URLs and return only matching groups.
          const churches = await readAll<{ id: string }>((from, to) =>
            db.from("churches").select("id").eq("season_id", season.id).order("id").range(from, to),
          );
          const ids = new Set<string>();
          const pattern = "%" + input.query.replace(/[\\%_]/g, "\\$&") + "%";
          for (let i = 0; i < churches.length; i += 100) {
            const chunk = churches.slice(i, i + 100).map(c => c.id);
            const rows = await readAll<{ church_id: string }>((from, to) =>
              db.from("people").select("church_id").in("church_id", chunk).ilike("name", pattern)
                .order("id").range(from, to),
            );
            for (const row of rows) ids.add(row.church_id);
          }
          return { churchIds: [...ids] };
        },
      }),
      apiGet({
        name: "listChurches",
        output: z.object({ churches: z.array(ChurchRow) }),
        handler: async ({ userId }) => {
          roleOf(userId);
          const db = await adminDb();
          const season = await activeSeason(db);
          if (!season) return { churches: [] };
          const churches = await readAll<{
            id: string; name: string; denomination: string | null; contact_name: string | null; phone: string | null;
            source: string; is_checked_in: boolean; actual_count: number | null; created_at: string;
          }>((from, to) =>
            db.from("churches")
              .select("id, name, denomination, contact_name, phone, source, is_checked_in, actual_count, created_at")
              .eq("season_id", season.id).order("name").order("id").range(from, to),
          );
          const people = await readPeopleOfChurches<{ church_id: string; lodging: boolean }>(
            db, churches.map((c) => c.id), "church_id, lodging",
          );
          const payments = await readAll<{ church_id: string; amount: number; paid_cash: boolean; paid_transfer: boolean }>((from, to) =>
            db.from("church_payments").select("church_id, amount, paid_cash, paid_transfer")
              .eq("season_id", season.id).order("id").range(from, to),
          );
          const counts = new Map<string, { total: number; lodging: number }>();
          for (const p of people) {
            const c = counts.get(p.church_id) ?? { total: 0, lodging: 0 };
            c.total += 1;
            if (p.lodging) c.lodging += 1;
            counts.set(p.church_id, c);
          }
          const payByChurch = new Map(payments.map((p) => [p.church_id, p]));
          return {
            churches: churches.map((c) => {
              const pay = payByChurch.get(c.id);
              return {
                id: c.id,
                name: c.name,
                denomination: c.denomination,
                contactName: c.contact_name,
                phone: c.phone,
                source: c.source,
                isCheckedIn: c.is_checked_in,
                actualCount: c.actual_count,
                total: counts.get(c.id)?.total ?? 0,
                lodging: counts.get(c.id)?.lodging ?? 0,
                paid: !!pay && (pay.paid_cash || pay.paid_transfer),
                amount: pay?.amount ?? null,
                createdAt: c.created_at,
              };
            }),
          };
        },
      }),
    ),
  },
});
