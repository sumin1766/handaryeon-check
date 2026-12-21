import {expect,test} from "bun:test";
import {reviewPreview} from "../src/lib/review-preview";
const one={name:"예시",person_id:"a",category:"male_student",lodging_type:"church"};
const two={...one,person_id:null};
const changes=[{before_count:1,fee_delta:20000,details:["참석자 '예시' 추가"]}];
test("one of two namesakes is new; only the outstanding amount remains",()=>{
 const p=reviewPreview([one,two],[one],changes,40000,40000,20000);
 expect(p.rows.map(m=>m.tag)).toEqual(["","추가"]);
 expect(p.fees.map(f=>f.value)).toEqual(["20,000원","20,000원","40,000원","20,000원","20,000원"]);
});
test("manual payment without amount is not assumed",()=>{
 expect(reviewPreview([one],[one],[],20000,20000,null).fees.at(-1)?.value).toBe("납부 내역 확인");
});
test("reverse a removal followed by a new name and partial refund",()=>{
 const p=reviewPreview([one,two],[one],[{before_count:2,fee_delta:-20000,details:["참석자 '이전' 삭제"]},...changes],40000,40000,60000);
 expect(p.rows.at(-1)).toEqual({before:"이전",after:"",tag:"제외"});
 expect(p.fees.at(-1)?.title).toBe("초과 납부 확인");
 expect([p.oldCount,p.newCount]).toEqual([2,2]);
});
test("operating additions survive and renamed people stay aligned",()=>{
 const p=reviewPreview([{...one,name:"변경"}],[one,{...one,person_id:"b"}],[],20000,20000,0);
 expect(p.rows.map(r=>r.tag)).toEqual(["변경","운영 유지"]);
 expect(p.newCount).toBe(2);
});
