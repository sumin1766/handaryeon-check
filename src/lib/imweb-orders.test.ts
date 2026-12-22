import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import {
  imwebAutoPaymentCandidates,
  readImwebWithRetry,
  imwebNeedsDetail,
  imwebRosterEnabled,
  collectOrderWindow,
} from "./imweb-orders.server";
import {
  matchOrder,
  feeTargets,
  feeVariables,
  feePaidTargets,
  orderLinkCandidates,
  sortOrderExportRows,
  rosterPreviewLists,
  rosterManagerName,
  paymentSummary,
  autoPaidCandidates,
  rosterTargets,
  applySendContacts,
  validSendPhone,
  filterOrderRows,
  filterExcelOrderRows,
  unpaidOrderSyncStatus,
  inOrderGroup,
  selectedRosterTargets,
  orderExportRow,
  orderClipboardRows,
  homepageCancellation,
  homepageCancellationOrderState,
  type OrderView,
  type OrderRegistration,
} from "./imweb-orders";
const reg: OrderRegistration = {
  id: "a",
  church_name: "가교회",
  manager_name: "김 담당",
  manager_phone: "010-1234-5678",
  expected_fee: 60000,
  paid: false,
};
const order: OrderView = {
  order_no: "1",
  season_id: "s",
  order_time: "2026-12-03",
  status: "STANDBY",
  pay_type: "card",
  payment_time: null,
  total_price: 40000,
  prod_no: [15],
  quantity: 2,
  church_name: "가교회",
  denomination: "",
  manager_name: "김담당",
  manager_phone: "01012345678",
  synced_at: "",
  registration_id: null,
  match_status: "missing",
  candidates: [],
  notice: null,
};
describe("주문 연결", () => {
  it("공백 없는 이름과 숫자 전화가 모두 같으면 연결", () =>
    assert.equal(matchOrder(order, [reg]).registration_id, "a"));
  it("이름만 같으면 확인 필요", () =>
    assert.equal(
      matchOrder({ ...order, manager_phone: "01099999999" }, [reg]).match_status,
      "review",
    ));
  it("번호만 같으면 확인 필요", () =>
    assert.equal(
      matchOrder({ ...order, manager_name: "다른 이름" }, [reg]).match_status,
      "review",
    ));
  it("동일 담당자 접수 두 건은 자동 연결하지 않음", () =>
    assert.equal(matchOrder(order, [reg, { ...reg, id: "b" }]).registration_id, null));
  it("직접 해제는 자동 연결을 막음", () =>
    assert.equal(
      matchOrder(order, [reg], { order_no: "1", pre_registration_id: null, manual: true })
        .registration_id,
      null,
    ));
});
describe("목록 표시 필터", () => {
  const rows: OrderView[] = [
    order,
    { ...order, order_no: "2", pay_type: "samsungpay", status: "CANCEL" },
    { ...order, order_no: "3", pay_type: "cash", status: "PAY_WAIT" },
    { ...order, order_no: "4", pay_type: "cash", match_status: "linked", registration_id: "a" },
  ];
  const filters = { query: "", missingOnly: false, payment: "all" as const, hideCancelled: false };
  it("기본 전체, 카드·삼성페이와 입금대기·입금완료를 방식별 구분", () => {
    assert.equal(filterOrderRows(rows, filters).length, 4);
    assert.deepEqual(filterOrderRows(rows, { ...filters, payment: "card" }).map((o) => o.order_no), ["1", "2"]);
    assert.deepEqual(filterOrderRows(rows, { ...filters, payment: "cash" }).map((o) => o.order_no), ["3", "4"]);
  });
  it("검색·명단 미제출·납부 방식·취소 숨김을 함께 적용", () => {
    assert.deepEqual(filterOrderRows(rows, {
      query: " 가교회 ", missingOnly: true, payment: "cash", hideCancelled: true,
    }).map((o) => o.order_no), ["3"]);
    assert.deepEqual(filterOrderRows(rows, { ...filters, payment: "card", hideCancelled: true }).map((o) => o.order_no), ["1"]);
  });
  it("일치하지 않으면 빈 목록이며 원본·요약·발송 대상은 불변", () => {
    const before = structuredClone(rows);
    const targets = rosterTargets(rows, false);
    assert.deepEqual(filterOrderRows(rows, { ...filters, query: "없는 교회" }), []);
    assert.deepEqual(rows, before);
    assert.deepEqual(rosterTargets(rows, false), targets);
  });
});
describe("납부 판정", () => {
  it("수동으로 미납 복귀해도 자동 납부 기록이 있으면 제외", () =>
    assert.deepEqual(imwebAutoPaymentCandidates(
      [{ ...order, total_price: 60000, registration_id: "a" }], [reg], ["a"],
    ), []));
  it("기록 없는 미납 접수만 한 번 선정", () =>
    assert.deepEqual(imwebAutoPaymentCandidates(
      [{ ...order, total_price: 60000, registration_id: "a" }], [reg], [],
    ).map((r) => r.id), ["a"]));
  it("카드·삼성페이 결제완료 합계 60000 이상만 대상", () =>
    assert.deepEqual(
      autoPaidCandidates(
        [
          { ...order, registration_id: "a" },
          {
            ...order,
            order_no: "2",
            pay_type: "samsungpay",
            total_price: 20000,
            registration_id: "a",
          },
        ],
        [reg],
      ).map((r) => r.id),
      ["a"],
    ));
  it("40000 결제와 60000 회비 차이 표시", () => {
    const s = paymentSummary([order], 60000);
    assert.equal(s.amount, 40000);
    assert.equal(s.difference, true);
    assert.equal(s.eligible, false);
  });
  it("입금확인 34만원은 17명 회비 자동 납부, 부분 납부는 보류", () => {
    const cash = { ...order, registration_id:"a", pay_type:"cash", total_price:340000 };
    assert.equal(paymentSummary([cash],340000).confirmedAmount,340000);
    assert.equal(autoPaidCandidates([cash],[{ ...reg,expected_fee:340000 }]).length,1);
    assert.equal(paymentSummary([cash],360000).eligible,false);
    assert.equal(paymentSummary([cash,{...order,order_no:"two"}],380000).eligible,true);
    assert.equal(paymentSummary([{...cash,status:"PAY_WAIT"},order],340000).eligible,false);
    assert.equal(paymentSummary([{...cash,status:"CANCEL"}],340000).eligible,false);
    assert.equal(paymentSummary([{...cash,status:"PARTIAL_CANCEL"}],340000).eligible,false);
  });
  it("무통장 입금대기·취소·카드 입금대기는 자동 납부 제외", () =>
    assert.equal(
      paymentSummary(
        [
          { ...order, pay_type: "cash", status: "PAY_WAIT" },
          { ...order, status: "CANCEL" },
          { ...order, status: "PAY_WAIT" },
        ],
        40000,
      ).eligible,
      false,
    ));
  it("이미 납부한 접수는 대상 제외", () =>
    assert.deepEqual(
      autoPaidCandidates(
        [{ ...order, total_price: 60000, registration_id: "a" }],
        [{ ...reg, paid: true }],
      ),
      [],
    ));
});
describe("동기화·발송 제한", () => {
  it("100건 잘림과 전체 수 응답 모두 이전 주문을 빠짐없이 조회", async () => {
    for (const count of [99,100,101,160,255]) for(const capped of [true,false]) {
      const rows=Array.from({length:count},(_,i)=>({order_no:String(count-i),time:count-i}));
      const found=await collectOrderWindow(1,count,async(from,to)=>{
        const matches=rows.filter(r=>r.time>=from&&r.time<=to);
        return {page:matches.slice(0,100),total:capped?Math.min(100,matches.length):matches.length};
      });
      assert.deepEqual(new Set(found.map(r=>r.order_no)),new Set(rows.map(r=>r.order_no)));
    }
  });
  it("잘린 페이지와 누락된 하위 구간은 성공 처리하지 않음",async()=>{
    const page=Array.from({length:100},(_,i)=>({order_no:String(i)}));
    await assert.rejects(collectOrderWindow(1,1,async()=>({page,total:100})));
    await assert.rejects(collectOrderWindow(1,2,async(a,b)=>a===b?{page:[],total:0}:{page,total:100}));
  });
  it("저장된 CANCEL은 상태·금액이 달라도 품목 재조회 제외", () => {
    assert.equal(imwebNeedsDetail({ ...order, status: "CANCEL" }, "STANDBY", 60000), false);
    assert.equal(imwebNeedsDetail(order, "", 40000), true);
    assert.equal(imwebNeedsDetail(undefined, "CANCEL", 40000), true);
  });
  it("발송 설정이 정확히 on인 경우만 허용", () => {
    assert.equal(imwebRosterEnabled("on"), true);
    for (const value of [undefined, "", "off", "ON", " on "])
      assert.equal(imwebRosterEnabled(value), false);
  });
});
describe("안내 대상 선정", () => {
  it("취소·연결·확인 필요 제외, 연락처 중복 합침", () =>
    assert.equal(
      rosterTargets(
        [
          order,
          { ...order, order_no: "2" },
          { ...order, order_no: "3", status: "CANCEL" },
          { ...order, order_no: "4", registration_id: "a" },
          { ...order, order_no: "5", match_status: "review" },
        ],
        false,
      ).valid.length,
      1,
    ));
  it("010 11자리 이외는 번호 오류", () =>
    assert.equal(
      rosterTargets([{ ...order, manager_phone: "01112345678" }], false).invalid.length,
      1,
    ));
  it("발송 이력 번호는 기본 제외, 포함 선택시 재발송 대상", () => {
    assert.equal(rosterTargets([order], false, ["01012345678"]).valid.length, 0);
    assert.equal(rosterTargets([order], true, ["01012345678"]).valid.length, 1);
  });
});
describe("큰 필터와 선택 내보내기", () => {
  it("숙박·비숙박 엑셀은 양쪽 주문에 검색·미제출·카드 조건을 적용하고 취소 제외", () => {
    const rows: OrderView[] = [
      order,
      { ...order, order_no: "2", prod_no: [16], pay_type: "samsungpay" },
      { ...order, order_no: "3", status: "CANCEL" },
      { ...order, order_no: "4", pay_type: "cash" },
      { ...order, order_no: "5", registration_id: "a", match_status: "linked" },
      { ...order, order_no: "6", church_name: "다른 교회" },
    ];
    for (const group of ["lodging", "nonlodging"] as const)
      assert.deepEqual(filterExcelOrderRows(rows, {
        query: "가교회", missingOnly: true, payment: "card", hideCancelled: false, group,
      }).map((o) => o.order_no), ["1", "2"]);
    assert.deepEqual(filterExcelOrderRows(rows, {
      query: "", missingOnly: false, payment: "cash", hideCancelled: false, group: "lodging",
    }).map((o) => o.order_no), ["4"]);
  });
  it("전체·취소·미납 엑셀은 기존 목록 필터와 동일", () => {
    const rows = [order, { ...order, order_no: "2", status: "CANCEL" },
      { ...order, order_no: "3", pay_type: "cash", status: "PAY_WAIT" }];
    for (const group of [null, "cancelled", "unpaid"] as const) {
      const filters = { query: "", missingOnly: false, payment: "all" as const,
        hideCancelled: false, group };
      assert.deepEqual(filterExcelOrderRows(rows, filters), filterOrderRows(rows, filters));
    }
  });
  it("미납 필터는 정확히 5분까지 재사용하고 초과·미기록·잘못된 시각이면 동기화", () => {
    const now = Date.parse("2026-12-07T15:00:00Z");
    assert.deepEqual(unpaidOrderSyncStatus("2026-12-07T14:55:00Z", now), {
      needsSync: false, minutesAgo: 5,
    });
    assert.equal(unpaidOrderSyncStatus("2026-12-07T14:54:59Z", now).needsSync, true);
    assert.equal(unpaidOrderSyncStatus("2026-12-07T14:59:00Z", now).needsSync, false);
    for (const value of [null, "invalid", "2026-12-07T15:01:00Z"])
      assert.equal(unpaidOrderSyncStatus(value, now).needsSync, true);
  });
  it("숙박15·비숙박16·취소·cash PAY_WAIT를 구분하고 취소 선택은 숨김만 무시", () => {
    const rows = [
      order,
      { ...order, order_no: "2", prod_no: [16], pay_type: "cash", status: "PAY_WAIT" },
      { ...order, order_no: "3", status: "CANCEL" },
    ];
    assert.deepEqual(
      rows.filter((o) => inOrderGroup(o, "lodging")).map((o) => o.order_no),
      ["1"],
    );
    assert.deepEqual(
      rows.filter((o) => inOrderGroup(o, "nonlodging")).map((o) => o.order_no),
      ["2"],
    );
    assert.deepEqual(
      rows.filter((o) => inOrderGroup(o, "unpaid")).map((o) => o.order_no),
      ["2"],
    );
    const filters = {
      query: "가교회",
      missingOnly: false,
      payment: "card" as const,
      hideCancelled: true,
      group: "cancelled" as const,
    };
    assert.deepEqual(
      filterOrderRows(rows, filters).map((o) => o.order_no),
      ["3"],
    );
    assert.deepEqual(filterOrderRows(rows, { ...filters, payment: "cash" }), []);
  });
  it("선택 발송은 확인 필요 허용, 취소·연결·오류·기발송 제외 및 번호 중복 합침", () => {
    const rows = [
      order,
      { ...order, order_no: "2", match_status: "review" as const },
      { ...order, order_no: "3", status: "CANCEL" },
      { ...order, order_no: "4", registration_id: "a" },
      { ...order, order_no: "5", manager_phone: "01112345678" },
      {
        ...order,
        order_no: "6",
        manager_phone: "01099999999",
        notice: { order_no: "6", attempted_at: "", status: "sent", reason: null, message_id: null },
      },
    ];
    const ids = rows.map((o) => o.order_no);
    const targets = selectedRosterTargets(rows, ids, false);
    assert.equal(targets.valid.length, 1);
    assert.equal(targets.valid[0]?.orders.length, 2);
    assert.equal(targets.reviewCount, 1);
    assert.deepEqual(targets.excluded, {
      cancelled: 1,
      linked: 1,
      invalid: 1,
      sent: 1,
      missing: 0,
    });
    assert.equal(selectedRosterTargets(rows, ids, true).valid.length, 2);
    assert.equal(
      selectedRosterTargets(rows, ["2"], false).valid[0]?.orders[0]?.match_status,
      "review",
    );
    assert.equal(selectedRosterTargets(rows, ["1"], false, [order.manager_phone]).valid.length, 0);
  });
  it("내보내기는 입력 순서·지역·전화·금액을 보존하고 탭과 수식을 안전하게 복사", () => {
    const second = {
      ...order,
      order_no: "2",
      prod_no: [16],
      region: "서울",
      church_name: "=1+1\t교회",
      status: "CANCEL",
    };
    const cells = orderExportRow(second, 1, (v) => v);
    assert.equal(cells[3], "서울");
    assert.equal(cells[5], "010-1234-5678");
    assert.equal(cells[8], 40000);
    const lines = orderClipboardRows([second, order], (v) => v).split("\n");
    assert.equal(lines.length, 3);
    assert.equal(lines[1]?.split("\t")[1], "'=1+1 교회");
    assert.equal(lines[1]?.split("\t")[14], "2");
    assert.equal(lines[2]?.split("\t")[14], "1");
    assert.equal(lines[1]?.split("\t").length, 17);
  });
});

describe("서버 연결 후보와 확인 목록", () => {
  it("참석자 후보는 자동 연결 없이 확인 근거만 반환하며 전화번호는 숨김", () => {
    const studentOrder = {...order, manager_name:"김 학생",manager_phone:"01099998888"};
    const members = [{pre_registration_id:"a",name:"김학생",phone:"010-9999-8888"}];
    const candidates = orderLinkCandidates(studentOrder,[reg],members);
    assert.equal(matchOrder(studentOrder,[reg]).registration_id,null);
    assert.equal(candidates[0]?.match_reason,"명단 참석자 이름+연락처 일치");
    assert.equal(candidates[0]?.matched_member_name,"김학생");
    assert.equal(candidates[0]?.manager_phone,"010-****-5678");
    assert.equal("members" in (candidates[0] ?? {}),false);
  });
  it("후보는 7가지 순위와 이름 일치 내 교회 유사도 순서를 지킴", () => {
    const regs = [reg, {...reg,id:"b",manager_name:"다른이름"},
      {...reg,id:"c",manager_name:"목사",manager_phone:"01088888888"},
      {...reg,id:"d",manager_name:"목사",manager_phone:"01077777777"},
      {...reg,id:"e",church_name:"다른교회",manager_phone:"01066666666"},
      {...reg,id:"f",manager_name:"목사",manager_phone:"01055555555"},
      {...reg,id:"g",manager_name:"목사",manager_phone:"01044444444"},
      {...reg,id:"h",manager_phone:"01033333333"}];
    const members = [{pre_registration_id:"c",name:"김담당",phone:order.manager_phone},
      {pre_registration_id:"d",name:"학생",phone:order.manager_phone},
      {pre_registration_id:"f",name:"김담당",phone:""}];
    assert.deepEqual(orderLinkCandidates(order,regs,members).map((r)=>r.id),["a","b","c","d","h","e","f","g"]);
  });
  it("실제 대상 그룹으로 전체 목록·사유·기발송시각을 만들고 숫자 이름은 대체", () => {
    const rows = [order,{...order,order_no:"2",church_name:"합친교회"},
      {...order,order_no:"3",status:"CANCEL"},
      {...order,order_no:"4",registration_id:"a"},
      {...order,order_no:"5",manager_name:"010-1234-5678",manager_phone:"123"},
      {...order,order_no:"6",manager_phone:"01099999999"}];
    const groups = selectedRosterTargets(rows,rows.map((o)=>o.order_no),false,["01099999999"]);
    const preview = rosterPreviewLists(rows,groups.valid,false,{"01099999999":"2026-12-07T00:35:00Z"},rows.map((o)=>o.order_no));
    assert.equal(preview.recipients.length,1);
    assert.equal(preview.recipients[0]?.phone,"010-****-5678");
    assert.deepEqual(preview.excludedRows.map((r)=>r.reason),["duplicate","cancelled","linked","invalid","sent"]);
    assert.equal(preview.excludedRows[0]?.merged_church,"가교회");
    assert.equal(preview.excludedRows[3]?.manager_name,"(이름 없음)");
    assert.equal(preview.excludedRows[4]?.sent_at,"2026-12-07T00:35:00Z");
    assert.equal(rosterManagerName("010-1234-5678"),"담당자");
    assert.equal(rosterManagerName(" "),"담당자");
    assert.equal(rosterManagerName("김담당"),"김담당");
  });
});
describe("내보내기 과거 등록순", () => {
  const rows = [{...order,order_no:"3",order_time:"2026-12-04"},
    {...order,order_no:"2"}, order];
  it("전체·숙박·비숙박은 시각 오름차순과 동일 시각 주문번호순, 원본 불변", () => {
    for (const group of [null,"lodging","nonlodging"] as const)
      assert.deepEqual(sortOrderExportRows(rows,group).map((o)=>o.order_no),["1","2","3"]);
    assert.deepEqual(rows.map((o)=>o.order_no),["3","2","1"]);
  });
  it("취소·미납 필터는 기존 순서 유지", () => {
    for (const group of ["cancelled","unpaid"] as const)
      assert.deepEqual(sortOrderExportRows(rows,group).map((o)=>o.order_no),["3","2","1"]);
  });
});
describe("홈페이지 취소 판정", () => {
  it("연결 주문이 모두 취소일 때만 전체 취소이고 일부 취소와 부분취소는 구분", () => {
    assert.equal(homepageCancellation(["CANCEL", "CANCEL"]), "all");
    assert.equal(homepageCancellation(["STANDBY", "CANCEL"]), "partial");
    assert.equal(homepageCancellation(["STANDBY", "PARTIAL_CANCEL"]), null);
    assert.equal(homepageCancellation([]), null);
  });
  it("복원 후 주문 상태 비교는 주문번호 순서에 관계없이 동일", () => {
    const a = [{ order_no: "2", status: "CANCEL" }, { order_no: "1", status: "STANDBY" }];
    const b = [{ order_no: "1", status: "STANDBY" }, { order_no: "2", status: "CANCEL" }];
    assert.equal(homepageCancellationOrderState(a), homepageCancellationOrderState(b));
    assert.notEqual(homepageCancellationOrderState(a), homepageCancellationOrderState([{ order_no: "1", status: "CANCEL" }, a[1]!]));
  });
});

describe("send-only contacts", () => {
  it("lets a saved send phone move an invalid order into roster targets with its name", () => {
    const bad = { ...order, order_no: "9", manager_phone: "123", manager_name: "1234", match_status: "missing" as const, registration_id: null };
    assert.equal(rosterTargets([bad], false).invalid.length, 1);
    const [row] = applySendContacts([bad], [{ order_no: "9", phone: "01012345678", manager_name: "김담당" }]);
    const t = rosterTargets([row!], false);
    assert.equal(t.valid[0]?.phone, "01012345678");
    assert.equal(rosterManagerName(t.valid[0]!.orders[0]!.manager_name), "김담당");
  });
  it("accepts only 010 11-digit send phones", () => {
    assert.equal(validSendPhone("010-1234-5678"), true);
    assert.equal(validSendPhone("011-1234-5678"), false);
    assert.equal(validSendPhone("0101234567"), false);
  });
});

describe("orderGroupTotals", () => {
  const o = (x: Partial<import("./imweb-orders").ImwebOrder>) => ({ order_no: "1", season_id: "s", order_time: "", status: "PAY_COMPLETE", pay_type: "card", payment_time: null, total_price: 0, prod_no: [15], quantity: 0, church_name: "", denomination: "", manager_name: "", manager_phone: "", synced_at: "", ...x });
  it("sums people with the same condition as the count", async () => {
    const { orderGroupTotals } = await import("./imweb-orders");
    const rows = [o({ quantity: 3 }), o({ quantity: 2, status: "CANCEL" }), o({ quantity: 4, prod_no: [16] })];
    assert.deepEqual(orderGroupTotals(rows, "lodging"), { count: 1, people: 3, amount: 0, missingPeople: 0 });
    assert.equal(orderGroupTotals(rows, "cancelled").people, 2);
  });
  it("adds unpaid amount and counts missing people as 0", async () => {
    const { orderGroupTotals } = await import("./imweb-orders");
    const rows = [o({ pay_type: "cash", status: "PAY_WAIT", quantity: 5, total_price: 100000 }), o({ pay_type: "cash", status: "PAY_WAIT", quantity: null as unknown as number, total_price: 20000 })];
    assert.deepEqual(orderGroupTotals(rows, "unpaid"), { count: 2, people: 5, amount: 120000, missingPeople: 1 });
  });
});

describe("회비 납부 안내 대상", () => {
  const fo = (p: Partial<OrderView>): OrderView => ({
    order_no: "1", season_id: "s", order_time: "2026-11-01T00:00:00Z", status: "PAY_WAIT", pay_type: "cash",
    payment_time: null, total_price: 100000, prod_no: [15], quantity: 5, church_name: "가교회", denomination: "",
    manager_name: "홍길동", manager_phone: "01012345678", synced_at: "", registration_id: null,
    match_status: "missing", candidates: [], notice: null, ...p });
  it("미납(무통장 입금대기)만 대상", () => {
    const r = feeTargets([fo({}), fo({ order_no: "2", pay_type: "card", status: "STANDBY" }),
      fo({ order_no: "3", status: "STANDBY" }), fo({ order_no: "4", status: "CANCEL" })], false, {});
    assert.deepEqual(r.targets.map((o) => o.order_no), ["1"]);
    assert.equal(r.excludedRows.length, 0);
  });
  it("선택 발송: 취소·입금 확인·번호 오류·주문 정보 없음 제외", () => {
    const r = feeTargets([fo({ order_no: "1", status: "CANCEL" }), fo({ order_no: "2", status: "STANDBY" }),
      fo({ order_no: "3", manager_phone: "0212345678" }), fo({ order_no: "4", total_price: 0 }), fo({ order_no: "5" })],
      false, {}, ["1", "2", "3", "4", "5", "9"]);
    assert.deepEqual(r.targets.map((o) => o.order_no), ["5"]);
    assert.deepEqual(r.excludedRows.map((o) => o.reason), ["cancelled", "paid", "invalid", "noinfo", "missing"]);
  });
  it("변수: 금액은 쉼표 포함·원 제외, 이름이 숫자면 담당자", () => {
    assert.deepEqual(feeVariables(fo({ manager_name: "01012345678", total_price: 1200000 })),
      { "#{교회명}": "가교회", "#{담당자명}": "담당자", "#{인원}": "5", "#{금액}": "1,200,000" });
    assert.equal(feeVariables(fo({}))["#{금액}"], "100,000");
  });
  it("같은 주문은 한 번만, 포함 체크 시에만 재발송", () => {
    const rows = [fo({}), fo({}), fo({ order_no: "2" })], sent = { "1": "2026-12-16T00:00:00Z" };
    assert.deepEqual(feeTargets(rows, false, {}).targets.map((o) => o.order_no), ["1", "2"]);
    const r = feeTargets(rows, false, sent);
    assert.deepEqual(r.targets.map((o) => o.order_no), ["2"]);
    assert.equal(r.excludedRows[0]?.reason, "sent");
    assert.equal(feeTargets(rows, true, sent).resendCount, 1);
  });
});

it("temporary Imweb GET failures retry once and honor Retry-After", async () => {
  for (const status of [0, 429, 502, 503, 504]) {
    let calls = 0;
    const delays: number[] = [];
    const response = await readImwebWithRetry(async () => {
      if (++calls === 1) {
        if (!status) throw new Error("offline");
        return new Response("", { status, headers: { "Retry-After": "2" } });
      }
      return new Response("");
    }, async ms => { delays.push(ms); });
    assert.equal(response.status, 200);
    assert.equal(calls, 2);
    assert.deepEqual(delays, [status ? 2000 : 1100]);
  }
});
it("failed credentials and long Retry-After do not trigger repeated requests", async () => {
  for (const status of [401, 403, 429]) {
    let calls = 0;
    await readImwebWithRetry(async () => {
      calls++;
      return new Response("", {status, headers: {"Retry-After":"120"}});
    }, async () => assert.fail());
    assert.equal(calls, 1);
  }
});
describe("입금확인(회비 납부 완료 안내) 대상", () => {
  const po = (p: Partial<OrderView>): OrderView => ({
    order_no: "1", season_id: "s", order_time: "2026-11-01T00:00:00Z", status: "STANDBY", pay_type: "cash",
    payment_time: "2026-11-02T00:00:00Z", total_price: 100000, prod_no: [15], quantity: 5, church_name: "가교회",
    denomination: "", manager_name: "홍길동", manager_phone: "01012345678", synced_at: "", registration_id: null,
    match_status: "missing", candidates: [], notice: null, ...p });
  it("납부 확인된 주문만 대상(카드·삼성페이 결제 완료, 무통장 입금 확인)", () => {
    const r = feePaidTargets([po({}), po({ order_no: "2", pay_type: "card" }), po({ order_no: "3", pay_type: "samsungpay" }),
      po({ order_no: "4" })], false, {}, ["1", "2", "3"]);
    assert.deepEqual(r.targets.map((o) => o.order_no), ["1", "2", "3"]);
    assert.equal(r.excludedRows.length, 0);
  });
  it("취소·입금대기·주문 정보 없음·번호 오류 제외", () => {
    const r = feePaidTargets([po({ order_no: "1", status: "CANCEL" }), po({ order_no: "2", status: "PAY_WAIT" }),
      po({ order_no: "3", quantity: 0 }), po({ order_no: "4", manager_phone: "0212345678" }), po({ order_no: "5" })],
      false, {}, ["1", "2", "3", "4", "5", "9"]);
    assert.deepEqual(r.targets.map((o) => o.order_no), ["5"]);
    assert.deepEqual(r.excludedRows.map((o) => o.reason), ["cancelled", "unpaid", "noinfo", "invalid", "missing"]);
  });
  it("같은 주문은 한 번만, 포함 체크 시에만 재발송", () => {
    const rows = [po({}), po({}), po({ order_no: "2" })], sent = { "1": "2026-12-16T00:00:00Z" };
    assert.deepEqual(feePaidTargets(rows, false, {}, ["1", "1", "2"]).targets.map((o) => o.order_no), ["1", "2"]);
    const r = feePaidTargets(rows, false, sent, ["1", "2"]);
    assert.deepEqual(r.targets.map((o) => o.order_no), ["2"]);
    assert.equal(r.excludedRows[0]?.reason, "sent");
    assert.equal(feePaidTargets(rows, true, sent, ["1", "2"]).resendCount, 1);
  });
});
