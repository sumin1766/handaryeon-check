import { useSyncExternalStore } from "react";

import { ApiError, getSession, setIntakeDefault, type GetSessionOutput } from "./api.gen";
import { BackendUnavailableError } from "./lovable-api";
import { readStoredPassword, setCurrentPassword, storePassword } from "./session-secret";

export type Role = "admin" | "staff" | "user";
export type IntakeMode = "pre" | "onsite";

export type Session =
  | { status: "loading" }
  | { status: "locked" }
  | { status: "unreachable" }
  | {
      status: "ready";
      role: Role;
      season: { id: string; name: string } | null;
      intakeDefault: IntakeMode;
      webUrl: string | null;
    };

export const ROLE_LABELS: Record<Role, string> = { admin: "전체관리자", staff: "접수담당자", user: "일반사용자" };

let changingMode = false;
let state: Session = { status: "loading" };
const listeners = new Set<() => void>();

function set(next: Session) {
  state = next;
  listeners.forEach((l) => l());
}

function fromServer(s: GetSessionOutput): Session {
  // A role or mode this build does not know falls back to the most restricted one.
  const role: Role = s.role === "admin" || s.role === "staff" ? s.role : "user";
  return {
    status: "ready",
    role,
    season: s.season,
    intakeDefault: s.intakeDefault === "onsite" ? "onsite" : "pre",
    webUrl: s.webUrl,
  };
}

export function isAuthError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** Restores the saved password at launch and checks it with the backend. */
export async function bootSession(): Promise<void> {
  set({ status: "loading" });
  const stored = await readStoredPassword();
  if (!stored) return set({ status: "locked" });
  setCurrentPassword(stored);
  try {
    set(fromServer(await getSession()));
  } catch (error) {
    if (isAuthError(error)) await signOut();
    else set({ status: "unreachable" });
  }
}

/** Returns a message for the person when sign-in fails, or null on success. */
export async function signIn(password: string): Promise<string | null> {
  setCurrentPassword(password);
  try {
    const next = fromServer(await getSession());
    await storePassword(password);
    set(next);
    return null;
  } catch (error) {
    setCurrentPassword(null);
    if (isAuthError(error)) return "비밀번호가 올바르지 않습니다.";
    if (error instanceof BackendUnavailableError) return "이 미리보기에서는 서버에 연결할 수 없습니다.";
    return "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }
}

export async function signOut(): Promise<void> {
  setCurrentPassword(null);
  set({ status: "locked" });
  await storePassword(null);
}

/** Re-reads role, season and the tab mode; called when the app or a tab comes forward. */
export async function refreshSession(): Promise<void> {
  if (state.status !== "ready" || changingMode) return;
  const before = state;
  try {
    const next = fromServer(await getSession());
    if (state === before) set(next);
  } catch (error) {
    if (state === before && isAuthError(error)) await signOut();
  }
}

export async function changeIntakeDefault(value: IntakeMode): Promise<boolean> {
  if (state.status !== "ready" || state.role !== "admin" || !state.season || changingMode) return false;
  const seasonId = state.season.id;
  changingMode = true;
  const before = state;
  const pending = { ...before, intakeDefault: value };
  set(pending);
  try {
    await setIntakeDefault({ value, seasonId });
    return true;
  } catch (error) {
    if (state !== pending) return false;
    if (isAuthError(error)) await signOut();
    else set(before);
    return false;
  } finally {
    changingMode = false;
  }
}

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** For screens under the tabs, which render only once the session is ready. */
export function useReadySession() {
  const s = useSession();
  return s.status === "ready" ? s : null;
}
