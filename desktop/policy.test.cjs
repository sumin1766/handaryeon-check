const test = require("node:test");
const assert = require("node:assert/strict");
const { HOME, trusted, permitted } = require("./policy.cjs");
test("only official HTTPS routes can open inside the app", () => {
  assert.ok(trusted(HOME+"homepage-orders"));
  for (const url of ["file:///tmp/test","http://www.handaryeoncamp.space","https://www.handaryeoncamp.space.invalid","https://www.handaryeoncamp.space@invalid.test", "javascript:void(0)", HOME.replace(".space/",".space:8080/")]) assert.equal(trusted(url),false);
});
test("deny microphone, external camera and clipboard reads", () => {
  assert.ok(permitted("media",HOME,["video"]));
  assert.ok(!permitted("media",HOME,["audio","video"]));
  assert.ok(!permitted("media","https://example.org",["video"]));
  assert.ok(!permitted("clipboard-read",HOME));
});
