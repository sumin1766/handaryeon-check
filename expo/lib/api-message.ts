import { ApiError } from "./api.gen";

/** The server's own wording when it refused the request for a reason the person can act on; otherwise the fallback. */
export function apiMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && [403, 404, 409].includes(error.status) && error.message) return error.message;
  return fallback;
}
