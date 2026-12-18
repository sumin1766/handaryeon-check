import { expect, mock, test } from "bun:test";

const admin = { role: "admin", season: { id: "test", name: "테스트" }, intakeDefault: "pre", webUrl: null };
let load = async () => admin;
mock.module("../expo/lib/api.gen", () => ({
  ApiError: class extends Error {},
  getSession: () => load(),
  setIntakeDefault: async () => {},
}));
mock.module("../expo/lib/lovable-api", () => ({ BackendUnavailableError: class extends Error {} }));
mock.module("../expo/lib/session-secret", () => ({
  readStoredPassword: async () => null,
  storePassword: async () => {},
  setCurrentPassword: () => {},
}));

test("로그아웃 후 도착한 응답으로 관리자 권한이 복구되지 않는다", async () => {
  const session = await import("../expo/lib/session");
  expect(await session.signIn("test")).toBeNull();
  expect(await session.changeIntakeDefault("onsite")).toBe(true);
  let finish!: (value: typeof admin) => void;
  load = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = session.refreshSession();
  await session.signOut();
  finish(admin);
  await pending;
  expect(await session.changeIntakeDefault("pre")).toBe(false);
});
