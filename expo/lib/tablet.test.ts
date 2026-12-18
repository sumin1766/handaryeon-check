import { test } from "node:test";
import { strict as assert } from "node:assert";
import { usesWebsite, campPage, CAMP_URL } from "./tablet";
test("tablet shell stays independent of screen width and phone tabs", () => {
  assert.equal(usesWebsite("ios", true, false), true);
  assert.equal(usesWebsite("ios", false, false), false);
  assert.equal(usesWebsite("android", false, true), true);
  assert.equal(usesWebsite("android", false, false), false);
  assert.equal(usesWebsite("web", true, true), false);
});
test("only the official HTTPS site loads in the tablet", () => {
  assert.ok(campPage(CAMP_URL + "pre-registration-admin"));
  for (const url of [
    "https://www.handaryeoncamp.space.invalid",
    "https://www.handaryeoncamp.space@invalid.test",
    "file:///tmp/a",
    "javascript:alert(1)",
    "http://www.handaryeoncamp.space/",
  ])
    assert.ok(!campPage(url));
});
