import type { GetChurchOutput } from "./api.gen";

export type LodgingType = "church" | "external" | "none";
export type EditRow = {
  key: string;
  id: string | null;
  name: string;
  phone: string;
  category: string;
  lodgingType: LodgingType;
  memo: string;
  removed: boolean;
};

export const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: "male_student", label: "남학생(중고청)" },
  { value: "female_student", label: "여학생(중고청)" },
  { value: "male_adult", label: "남자 어른" },
  { value: "female_adult", label: "여자 어른" },
  { value: "male_elementary", label: "남학생(초등)" },
  { value: "female_elementary", label: "여학생(초등)" },
  { value: "male_infant", label: "남아(유아유치)" },
  { value: "female_infant", label: "여아(유아유치)" },
];
export const LODGING_OPTIONS: { value: LodgingType; label: string }[] = [
  { value: "church", label: "교회숙박" },
  { value: "external", label: "외부숙박" },
  { value: "none", label: "비숙박" },
];

export function toEditRows(people: GetChurchOutput["people"]): EditRow[] {
  return people.map((p) => ({
    key: p.id, id: p.id, name: p.name, phone: p.phone, category: p.category,
    // A form newer than this build knows is treated as not staying; only rows the person changes are ever sent.
    lodgingType: p.lodgingType === "church" || p.lodgingType === "external" ? p.lodgingType : "none",
    memo: p.memo, removed: false,
  }));
}

let seq = 0;
export function newEditRow(): EditRow {
  return { key: `new-${++seq}`, id: null, name: "", phone: "", category: "male_adult", lodgingType: "church", memo: "", removed: false };
}

const same = (a: EditRow, b: EditRow) =>
  a.name.trim() === b.name.trim() && a.phone === b.phone && a.category === b.category && a.lodgingType === b.lodgingType && a.memo.trim() === b.memo.trim();

/** What a save would send: changed existing rows, removed ids and named new rows. Unnamed new rows are dropped. */
export function rosterChanges(original: EditRow[], rows: EditRow[]) {
  const before = new Map(original.map((r) => [r.key, r]));
  const body = (r: EditRow) => ({ name: r.name.trim(), phone: r.phone, category: r.category as never, lodgingType: r.lodgingType, note: r.memo.trim() });
  const updates = rows
    .filter((r) => r.id && !r.removed && !same(before.get(r.key) ?? r, r))
    .map((r) => ({ id: r.id as string, ...body(r) }));
  const removes = rows.filter((r) => r.id && r.removed).map((r) => r.id as string);
  const adds = rows.filter((r) => !r.id && !r.removed && r.name.trim()).map(body);
  const unnamed = rows.find((r) => r.id && !r.removed && !r.name.trim());
  return { updates, removes, adds, unnamed: !!unnamed, count: updates.length + removes.length + adds.length };
}
