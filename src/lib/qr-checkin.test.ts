import { test } from "node:test";
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";

// Keep framework/client mocks in a separate process, away from existing suites.
test("QR 조회: 단일 접수 유지, 병합 토큰별 동일 합계, 다른 시즌 제외", () => {
  const result = spawnSync("bun", ["-e", `
    import { mock } from "bun:test";
    import { strict as assert } from "node:assert";
    mock.module("@tanstack/react-start", () => ({ createServerFn: () => ({
      inputValidator() { return this; }, handler(fn) { return fn; }
    }) }));
    let registrations = [];
    let members = [];
    let fail = false;
    const db = {
      rpc: async () => ({ data: "staff", error: null }),
      from(table) {
        let rows = table === "seasons" ? [{ id: "S", is_active: true }] :
          table === "pre_registrations" ? [...registrations] :
          table === "pre_registration_members" ? [...members] : [];
        const q = {
          select() { return q; },
          eq(k, v) { rows = rows.filter(r => r[k] === v); return q; },
          in(k, ids) { rows = rows.filter(r => ids.includes(r[k])); return q; },
          not() { return q; }, order() { return q; }, limit() { return q; },
          range(a, b) { rows = rows.slice(a, b + 1); return q; },
          maybeSingle: async () => ({ data: rows[0] ?? null }),
          then(resolve) { return Promise.resolve({ data: rows, error: fail && table === "pre_registration_members" ? {} : null }).then(resolve); }
        };
        return q;
      }
    };
    mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db }));
    const { getCheckinByToken } = await import("./src/lib/qr-checkin.functions.ts");
    const lookup = token => getCheckinByToken({ data: { password: "mock", token } });
    const A = { id: "A", access_token: "tokenA", season_id: "S", church_id: "C", head_count: 2, expected_fee: 40000, church_name: "모의교회", manager_name: "모의담당", manager_phone: "", status: "applied", paid: true };
    const B = { ...A, id: "B", access_token: "tokenB", head_count: 1, expected_fee: 30000 };
    members = [
      { id: "1", pre_registration_id: "A", category: "male_student", lodging_type: "church" },
      { id: "2", pre_registration_id: "A", category: "female_adult", lodging_type: "none" },
      { id: "3", pre_registration_id: "B", category: "male_adult", lodging_type: "external" },
      { id: "4", pre_registration_id: "OLD", category: "male_student", lodging_type: "church" }
    ];
    const emptyCounts = { ms_l: 0, ms_n: 0, fs_l: 0, fs_n: 0, ma_l: 0, ma_n: 0, fa_l: 0, fa_n: 0 };
    registrations = [A];
    const single = await lookup("tokenA");
    assert.equal(single.headCount, 2); assert.equal(single.expectedFee, 40000);
    assert.equal(single.linkedRegistrationCount, 1);
    assert.deepEqual(single.counts, { ...emptyCounts, ms_l: 1, fa_n: 1 });
    registrations = [{ ...A, church_id: null }];
    assert.deepEqual(await lookup("tokenA"), { ...single, churchId: null });
    registrations = [A, B];
    for (const token of ["tokenA", "tokenB"]) {
      const merged = await lookup(token);
      assert.equal(merged.headCount, 3); assert.equal(merged.expectedFee, 70000);
      assert.equal(merged.linkedRegistrationCount, 2);
      assert.deepEqual(merged.counts, { ...emptyCounts, ms_l: 1, fa_n: 1, ma_n: 1 });
    }
    registrations.push({ ...B, id: "OLD", access_token: "oldToken", season_id: "OLD", head_count: 99, expected_fee: 999999 });
    const active = await lookup("tokenA");
    assert.equal(active.headCount, 3); assert.equal(active.expectedFee, 70000);
    assert.equal(active.linkedRegistrationCount, 2); assert.equal(active.counts.ms_l, 1);
    await assert.rejects(lookup("oldToken"));
    fail = true;
    await assert.rejects(lookup("tokenA"), /병합 인원 조회/);
  `], { encoding: "utf8", cwd: process.cwd() });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});