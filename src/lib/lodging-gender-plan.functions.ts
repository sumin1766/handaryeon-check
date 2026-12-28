import { createServerFn } from "@tanstack/react-start";
import { z } from "zod/v4";
import { authorizeImweb } from "./imweb-orders.server";
import { readGenderPlanSnapshot, readGenderPlanHome, applyGenderPlan } from "./lodging-gender-plan.server";
import { GenderPlanApplySchema } from "./lodging-gender-plan-schema";
export const getLodgingGenderPlan=createServerFn({method:"POST"})
  .inputValidator((v:unknown)=>z.object({password:z.string(),seasonId:z.uuid()}).strict().parse(v))
  .handler(async({data})=>{
    const {db,seasonId}=await authorizeImweb(data.password);
    if(seasonId!==data.seasonId)throw new Error("시즌이 변경되었습니다.");
    const [snapshot,home]=await Promise.all([readGenderPlanSnapshot(db,seasonId),readGenderPlanHome(db,seasonId)]);
    return {...snapshot,...home};
  });
export const saveLodgingGenderPlan=createServerFn({method:"POST"})
  .inputValidator((v:unknown)=>z.object({password:z.string(),plan:GenderPlanApplySchema}).strict().parse(v))
  .handler(async({data})=>{
    const {db,seasonId}=await authorizeImweb(data.password,true);
    if(seasonId!==data.plan.seasonId)throw new Error("시즌이 변경되었습니다.");
    return applyGenderPlan(db,data.plan);
  });
