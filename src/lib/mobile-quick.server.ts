import { apiError } from "@/lib/api-route";
import { readPeopleOfChurches, type Db } from "@/lib/mobile-api.server";

type SourceChurch = {
  id: string;
  name: string;
  source: string;
  denomination: string | null;
  contact_name: string | null;
  phone: string | null;
};

// Mirror /onsite: each person gets a checked-in church row for later manual merging.
// Do not offer generated "부서(이름)" rows as fresh department templates.
export async function quickSources(db: Db, rows: Pick<SourceChurch, "id" | "name" | "denomination" | "source">[]) {
  const candidates = rows.filter((c) => c.source === "onsite" && c.name.endsWith(")"));
  const people = await readPeopleOfChurches<{ church_id: string; name: string }>(
    db,
    candidates.map((c) => c.id),
    "church_id, name",
  );
  const generated = new Set(
    candidates
      .filter((c) => {
        const members = people.filter((p) => p.church_id === c.id);
        return members.length === 1 && c.name.endsWith("(" + members[0].name + ")");
      })
      .map((c) => c.id),
  );
  return {
    adultAvailable: rows.some((c) => c.name === "세계로교회" && c.denomination === null),
    departments: rows
      .filter((c) => c.name.includes("세계로") && !generated.has(c.id))
      .map(({ id, name, denomination }) => ({ id, name, denomination })),
  };
}

export async function quickChurch(db: Db, seasonId: string, departmentId: string | undefined, name: string) {
  const query = db
    .from("churches")
    .select("id, name, denomination, source, contact_name, phone")
    .eq("season_id", seasonId);
  const { data, error } = await (
    departmentId
      ? query.eq("id", departmentId)
      : query.eq("name", "세계로교회").is("denomination", null).order("created_at").limit(1)
  ).maybeSingle();
  if (error) throw error;
  if (!data || (departmentId && !(await quickSources(db, [data])).departments.length)) {
    throw apiError(409, "현재 시즌의 세계로 부서 정보를 다시 확인해 주세요.");
  }
  return {
    name: data.name + "(" + name + ")",
    denomination: departmentId ? data.denomination : null,
    contact_name: departmentId ? data.contact_name : null,
    phone: departmentId ? data.phone : null,
  };
}
