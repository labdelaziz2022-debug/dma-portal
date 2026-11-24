import { apiRequest } from "./client";
import type { DevLoginResponse } from "./types";

/** Dev-only demo-user switcher. Calls the mock login endpoint per SPEC.md; the
 * server is the source of truth for what the returned token may see — the
 * client only ever uses this to re-render nav, never as an authorization
 * decision in itself.
 *
 * Deviation note: SPEC.md's prose says dev-login is called "with a role", but
 * two of the four seeded demo users (brokerage.support@dma.local and
 * saudi.desk@dma.local) share the brokerage_support role and differ only in
 * entitlement profile (desks) — the Saudi-desk vs. non-Saudi-desk IB12 wall
 * demo the spec calls for is otherwise unreachable. We key the request by the
 * seeded user's email instead so all four demo users are individually
 * selectable; the server should accept `{ email }` (or `{ role }` as a
 * fallback selecting that role's first seeded user) on this endpoint. */
export function devLogin(email: string): Promise<DevLoginResponse> {
  return apiRequest<DevLoginResponse>("/api/auth/dev-login", {
    method: "POST",
    body: { email },
  });
}
