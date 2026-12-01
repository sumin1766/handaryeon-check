export const DENOMINATIONS: readonly string[] = [
  "예장합동",
  "예장통합",
  "예장고신",
  "예장백석",
  "예장합신",
  "예장대신",
  "예장개혁",
  "예장호헌",
  "예장합동보수",
  "기장 (한국기독교장로회)",
  "기감 (기독교대한감리회)",
  "예감 (예수교대한감리회)",
  "기성 (기독교대한성결교회)",
  "예성 (예수교대한성결교회)",
  "나성 (대한기독교나사렛성결회)",
  "기침 (기독교한국침례회)",
  "기하성 (기독교대한하나님의성회)",
  "예하성 (예수교대한하나님의성회)",
  "복음교회 (기독교대한복음교회)",
  "KAICAM (한국독립교회선교단체연합회)",
  "WAIC (국제독립교회연합회)",
  "독립교회·초교파",
  "기타 교단",
];

// Existing submissions and browser drafts retain their original free-text value.
export function denominationOptions(current: string): readonly string[] {
  return current && !DENOMINATIONS.includes(current)
    ? [current, ...DENOMINATIONS]
    : DENOMINATIONS;
}