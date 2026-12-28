import { z } from "zod/v4";
const count = z.number().int().nonnegative();
export const GenderPlanRoomSchema = z.object({
  id:z.string(),name:z.string(),building:z.string().nullable(),floor:z.string().nullable(),
  capacity:count,active:z.boolean(),gender:z.string().nullable(),
  occupiedMale:count,occupiedFemale:count,occupiedUnknown:count,
}).strict();
export const GenderPlanSnapshotSchema = z.object({
  rooms:z.array(GenderPlanRoomSchema),applyAvailable:z.boolean(),
});
export const GenderPlanApplySchema = z.object({
  seasonId:z.uuid(),rooms:z.array(GenderPlanRoomSchema).max(3000),
  changes:z.array(z.object({roomId:z.uuid(),gender:z.enum(["M","F"])}).strict()).min(1).max(3000),
  demand:z.object({M:count,F:count,unknown:count}).strict(),
  targetPct:count.max(100),
}).strict();
export type GenderPlanApplyInput=z.infer<typeof GenderPlanApplySchema>;
