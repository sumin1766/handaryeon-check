type Member = { name: string; category: string; lodging_type: string; person_id: string | null };
type Change = { before_count: number; fee_delta: number; details: unknown };
import { categoryLabel } from "./member-categories";
function label(m: Member) {
  return (
    m.name +
    " · " +
    categoryLabel(m.category) +
    " · " +
    (m.lodging_type === "church" ? "숙박" : m.lodging_type === "external" ? "외부" : "비숙박")
  );
}
export function reviewPreview(
  members: Member[],
  old: Member[],
  changes: Change[],
  expected: number,
  finalFee: number,
  received: number | null,
) {
  const oldFee = expected - changes.reduce((s, c) => s + c.fee_delta, 0);
  const remaining = new Map(old.map((p) => [p.person_id, p]));
  const rows = members.map((m) => {
    const prior = m.person_id ? remaining.get(m.person_id) : undefined;
    if (prior) remaining.delete(prior.person_id);
    const before = prior ? label(prior) : "",
      after = label(m);
    return { before, after, tag: !prior ? "추가" : before !== after ? "변경" : "" };
  });
  // A self-edit removes dropped people immediately. Undo each submission's name changes in reverse order.
  let names = members.map((m) => m.name.trim());
  for (const change of [...changes].reverse()) {
    const lines = Array.isArray(change.details) ? change.details.map(String) : [];
    for (const line of lines) {
      const match = /^참석자 '(.+)' 추가$/.exec(line);
      if (match) {
        const i = names.lastIndexOf(match[1]!);
        if (i >= 0) names.splice(i, 1);
      }
    }
    const pool = [...names];
    const renamed: string[] = [];
    for (const line of lines) {
      const match = /^참석자 '(.+)' → '(.+)' 이름 변경$/.exec(line);
      if (match) {
        const i = pool.indexOf(match[2]!);
        if (i >= 0) {
          pool.splice(i, 1);
          renamed.push(match[1]!);
        }
      }
    }
    names = [...pool, ...renamed];
    for (const line of lines) {
      const match = /^참석자 '(.+)' 삭제$/.exec(line);
      if (match) names.push(match[1]!);
    }
  }
  for (const p of old) {
    const i = names.indexOf(p.name.trim());
    if (i >= 0) names.splice(i, 1);
  }
  for (const p of remaining.values())
    rows.push({ before: label(p), after: label(p), tag: "운영 유지" });
  const missing = Math.max(0, (changes[0]?.before_count ?? old.length) - old.length);
  for (let i = 0; i < missing; i++)
    rows.push({
      before: names.length === missing ? names[i]! : "이전 이름 확인 필요",
      after: "",
      tag: "제외",
    });
  const delta = finalFee - oldFee;
  const balance = received === null ? null : finalFee - received;
  const money = (n: number) => Math.abs(n).toLocaleString("ko-KR") + "원";
  const fees = [
    { title: "기존 회비", value: money(oldFee) },
    { title: delta < 0 ? "감액" : "추가 회비", value: money(delta) },
    { title: "최종 회비", value: money(finalFee) },
    { title: "아임웹 납부 확인액", value: received === null ? "금액 확인 필요" : money(received) },
    {
      title: balance !== null && balance < 0 ? "초과 납부 확인" : "추가 납부 회비",
      value: balance === null ? "납부 내역 확인" : money(balance),
    },
  ];
  return { fees, rows, oldCount: old.length + missing, newCount: members.length + remaining.size };
}
