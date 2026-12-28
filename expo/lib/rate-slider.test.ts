import { expect, test } from "bun:test";
import { incrementRate, makeRateStepFeedback, rateFromTrackPosition } from "./rate-slider";

test("horizontal drag maps both endpoints and 1% integer steps, including zero reserve", () => {
  expect(rateFromTrackPosition(14,228)).toBe(0);
  expect(rateFromTrackPosition(16,228)).toBe(1);
  expect(rateFromTrackPosition(114,228)).toBe(50);
  expect(rateFromTrackPosition(116,228)).toBe(51);
  expect(rateFromTrackPosition(214,228)).toBe(100);
  expect(rateFromTrackPosition(-500,228)).toBe(0);
  expect(rateFromTrackPosition(1000,228)).toBe(100);
  expect(rateFromTrackPosition(1,20)).toBeNull();
  expect(rateFromTrackPosition(NaN,228)).toBeNull();
  expect(incrementRate(100,1)).toBe(100);
  expect(incrementRate(0,-1)).toBe(0);
  expect(incrementRate(73,1)).toBe(74);
});
test("haptic mock receives genuine step only, coalesced to avoid excessive buzz", () => {
  let now=0, ticks=0;
  const feedback=makeRateStepFeedback(()=>{ticks++},()=>now);
  expect(ticks).toBe(0);
  expect(feedback(30,30)).toBe(false);
  expect(feedback(30,31)).toBe(true);
  now=2;
  expect(feedback(31,32)).toBe(false);
  now=44;
  expect(feedback(32,33)).toBe(false);
  now=45;
  expect(feedback(33,34)).toBe(true);
  now=90;
  expect(feedback(34,34)).toBe(false);
  expect(feedback(34,35)).toBe(true);
  expect(ticks).toBe(3);
});
