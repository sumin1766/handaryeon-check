// The token getter the generated client (lib/api.gen.ts) registers.
// This project has no accounts: staff unlock the app with one of three shared passwords, and the backend
// re-checks it on every call (src/lib/supabase-auth-api.server.ts). The header value is URL-encoded so
// Korean or symbol characters survive the HTTP header.
import { currentPassword } from "./session-secret";

export function getAccessToken(): Promise<string | null> {
  const password = currentPassword();
  return Promise.resolve(password ? encodeURIComponent(password) : null);
}
