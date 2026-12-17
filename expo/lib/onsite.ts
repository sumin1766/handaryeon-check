// The same eight groups and name parsing as the web admin's on-site registration.
export type OnsiteGroup = {
  key: string;
  label: string;
  gender: "M" | "F";
  ageGroup: "student" | "adult";
  lodging: boolean;
};

export const ONSITE_GROUPS: OnsiteGroup[] = [
  { key: "ms_l", label: "남학생", gender: "M", ageGroup: "student", lodging: true },
  { key: "fs_l", label: "여학생", gender: "F", ageGroup: "student", lodging: true },
  { key: "ma_l", label: "남자어른", gender: "M", ageGroup: "adult", lodging: true },
  { key: "fa_l", label: "여자어른", gender: "F", ageGroup: "adult", lodging: true },
  { key: "ms_n", label: "남학생", gender: "M", ageGroup: "student", lodging: false },
  { key: "fs_n", label: "여학생", gender: "F", ageGroup: "student", lodging: false },
  { key: "ma_n", label: "남자어른", gender: "M", ageGroup: "adult", lodging: false },
  { key: "fa_n", label: "여자어른", gender: "F", ageGroup: "adult", lodging: false },
];

/** Names split by spaces, commas or new lines; "홍길동(인솔)" keeps the part in brackets as a note. */
export function parseNames(text: string): { name: string; note?: string }[] {
  if (!text) return [];
  const tokens: string[] = [];
  let buf = "";
  let depth = 0;
  for (const ch of text) {
    if (ch === "(") {
      depth++;
      buf += ch;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
      buf += ch;
    } else if (depth === 0 && /[\s,]/.test(ch)) {
      if (buf) tokens.push(buf);
      buf = "";
    } else buf += ch;
  }
  if (buf) tokens.push(buf);
  return tokens
    .map((t) => {
      const m = t.match(/^(.+?)\(([^)]*)\)$/);
      return m?.[1] ? { name: m[1].trim(), note: (m[2] ?? "").trim() } : { name: t.trim() };
    })
    .filter((p) => p.name);
}
