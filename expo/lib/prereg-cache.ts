import type { ListPreRegistrationsOutput } from "./api.gen";

export type PreReg = ListPreRegistrationsOutput["rows"][number];

// The list screen's last load, so a detail screen opens at once with what the row showed.
let rows: PreReg[] = [];

export function rememberPreRegs(next: PreReg[]) {
  rows = next;
}

export function recallPreReg(id: string): PreReg | undefined {
  return rows.find((r) => r.id === id);
}
