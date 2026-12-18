type Address = {
  road_address: string | null;
  region_sido: string | null;
  region_sigungu: string | null;
};
const compact = (s: string) => s.normalize("NFC").replace(/\s+/g, "");
const display = (a: Address) =>
  [a.region_sido, a.region_sigungu, a.road_address].filter(Boolean).join(" ").trim();
export function compareChurchAddresses(current: Address, previous: Address[]) {
  const addresses = [...new Set(previous.map(display).filter(Boolean))];
  const known = previous.filter((a) => a.road_address?.trim());
  const same = known.filter(
    (a) =>
      compact(a.road_address!) === compact(current.road_address ?? "") &&
      (["region_sido", "region_sigungu"] as const).every(
        (k) => !a[k] || !current[k] || compact(a[k]) === compact(current[k]),
      ),
  );
  const verdict =
    !current.road_address?.trim() || !known.length
      ? "주소 확인 불가"
      : !same.length
        ? "주소 다름"
        : same.length === known.length
          ? "주소 일치"
          : "주소 일부 일치";
  return {
    incoming: display(current) || "미입력",
    existing: addresses.join(" / ") || "미입력",
    verdict,
  };
}
export function compareNames(left: string[], right: string[]) {
  const remaining = new Map<string, number[]>();
  const existing = right.map((name, i) => {
    const key = compact(name);
    if (key) remaining.set(key, [...(remaining.get(key) ?? []), i]);
    return { name, overlap: false };
  });
  const incoming = left.map((name) => {
    const i = remaining.get(compact(name))?.shift();
    if (i !== undefined) existing[i]!.overlap = true;
    return { name, overlap: i !== undefined };
  });
  return { incoming, existing, count: incoming.filter((m) => m.overlap).length };
}
