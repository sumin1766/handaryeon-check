import { ApiError } from "./api.gen";

// The API sends { error: string }. Error.message only contains the HTTP status.
export function apiMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError) || ![400, 403, 404, 409].includes(error.status)) return fallback;
  const body = error.body;
  if (!body || typeof body !== "object" || !("error" in body)) return fallback;
  const message = body.error;
  if (message === "Invalid input") return "입력 형식과 글자 수를 확인해 주세요.";
  if (message === "Already exists") return "이미 등록된 항목입니다. 새로고침해 주세요.";
  return typeof message === "string" && /[가-힣]/.test(message) && message.length <= 300 ? message : fallback;
}
