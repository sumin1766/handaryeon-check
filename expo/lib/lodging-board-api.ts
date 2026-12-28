import { listLodgings } from "./api.gen";
import { normalizeLodgingBoardData, type LodgingBoardData } from "./lodging-board-data";

/** One read-only authenticated request. Old servers retain original data and omit simulation. */
export async function listLodgingBoard(): Promise<LodgingBoardData> {
  // Generated API preserves additional response properties and handles auth/version gate.
  return normalizeLodgingBoardData(await listLodgings() as LodgingBoardData);
}
