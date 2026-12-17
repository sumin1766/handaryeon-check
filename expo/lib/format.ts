export function won(amount: number): string {
  return `₩${Math.round(amount).toLocaleString("ko-KR")}`;
}

/** 01012345678 → 010-1234-5678; anything else is shown as typed. */
export function phone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw ?? "";
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// The same words the web admin uses for a pre-registration's state.
export function statusLabel(status: string): string {
  if (status === "submitted") return "검토대기";
  if (status === "applied") return "확정";
  if (status === "needs_review") return "재검토";
  if (status === "homepage_cancelled") return "홈페이지 취소";
  return "기타";
}

const CATEGORY_LABELS: Record<string, string> = {
  male_student: "남학생(중고청)",
  male_adult: "남자 어른",
  female_student: "여학생(중고청)",
  female_adult: "여자 어른",
  male_infant: "남아(유아유치)",
  male_elementary: "남학생(초등)",
  female_infant: "여아(유아유치)",
  female_elementary: "여학생(초등)",
  male_child: "남자 유아~초등",
  female_child: "여자 유아~초등",
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? "기타";
}

export function personGroupLabel(gender: string, ageGroup: string): string {
  return `${gender === "M" ? "남" : "여"}${ageGroup === "adult" ? "어른" : "학생"}`;
}

export function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => (f ?? "").toLowerCase().includes(q));
}
