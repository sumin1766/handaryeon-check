import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { adminDb, requireAdmin, friendly } from "@/lib/mobile-api.server";
import { GenderPlanApplySchema } from "@/lib/lodging-gender-plan-schema";
import { applyGenderPlan } from "@/lib/lodging-gender-plan.server";
export const Route=createFileRoute("/api/public/mobile-lodging-gender-plan")({
  server:{handlers:apiHandlers(apiPost({
    name:"applyLodgingGenderPlan",
    input:GenderPlanApplySchema,
    output:z.object({changed:z.number().int().nonnegative()}),
    handler:async({userId,input})=>{
      requireAdmin(userId);
      const db=await adminDb();
      return friendly(()=>applyGenderPlan(db,input));
    },
  }))},
});
