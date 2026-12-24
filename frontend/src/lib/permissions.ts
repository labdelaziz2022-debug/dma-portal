import type { Role, ScreenKey } from "../api/types";

// Cosmetic client-side mirror of SPEC.md's role table, used ONLY to drive nav
// visibility and route redirects. The server enforces the real boundary in
// Express middleware before any query executes — this constant must never be
// treated as an authorization decision.
export const DEFAULT_SCREEN_ACCESS: Record<Role, ScreenKey[]> = {
  admin: [
    "overview",
    "orders",
    "codes",
    "tasks",
    "investigation",
    "analysis",
    "broker-client-analysis",
    "atdl-analysis",
    "performance",
    "monitoring",
    "service-monitoring",
    "service-management",
    "fix-parser",
    "router",
    "b2broker",
    "local-brokers",
    "securities",
    "business-logic",
    "access-control",
  ],
  et_member: [
    "overview",
    "orders",
    "tasks",
    "investigation",
    "analysis",
    "broker-client-analysis",
    "atdl-analysis",
    "performance",
    "monitoring",
    "service-monitoring",
    "fix-parser",
    "router",
    "local-brokers",
    "securities",
    "business-logic",
  ],
  brokerage_support: [
    "overview",
    "tasks",
    "investigation",
    "analysis",
    "broker-client-analysis",
    "atdl-analysis",
    "performance",
    "monitoring",
    "service-monitoring",
    "fix-parser",
    "router",
    "b2broker",
    "local-brokers",
    "securities",
    "business-logic",
  ],
};

export function canAccessScreen(role: Role | import("../api/types").SessionUser | null, screen: ScreenKey,path?:string): boolean {
  if (!role) return false;
  if(typeof role==='object'){
    if(path==='/force-cancel'&&!canCancel(role))return false;
    if(role.access)return role.access.screens.includes(screen);
    role=role.role;
  }
  return DEFAULT_SCREEN_ACCESS[role].includes(screen);
}

export function canCancel(user?:import('../api/types').SessionUser|null,market?:number){
 return !!user&&(user.role==='admin'||!!(market==null?user.access?.cancelMarkets.length:user.access?.cancelMarkets.includes(market)));
}
