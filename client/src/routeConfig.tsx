import type { ScreenKey } from "./api/types";

export interface RouteDef {
  screen: ScreenKey;
  path: string;
  label: string;
  icon: string; // inline glyph, kept simple/dependency-free
}

export const ROUTE_DEFS: RouteDef[] = [
  { screen: "overview", path: "/", label: "Home", icon: "⌂" },
  { screen: "orders", path: "/orders", label: "DMA Orders", icon: "☰" },
  { screen: "orders", path: "/force-cancel", label: "Force-cancel preparation", icon: "⇄" },
  { screen: "codes", path: "/codes", label: "Clients & Account Codes", icon: "#" },
  { screen: "tasks", path: "/tasks", label: "Team Tasks", icon: "✓" },
  { screen: "investigation", path: "/investigation", label: "Investigation", icon: "⌕" },
  { screen: "analysis", path: "/analysis", label: "DMA Trade Analysis", icon: "◔" },
  { screen: "broker-client-analysis", path: "/broker-client-analysis/historical", label: "Broker & Client History", icon: "◔" },
  { screen: "broker-client-analysis", path: "/broker-client-analysis", label: "Broker & Client Analysis", icon: "◔" },
  { screen: "atdl-analysis", path: "/atdl-analysis", label: "ATDL Trade Analysis", icon: "◔" },
  { screen: "performance", path: "/performance", label: "DMA Performance", icon: "↗" },
  { screen: "monitoring", path: "/monitoring", label: "Card Monitor", icon: "◉" },
  { screen: "service-monitoring", path: "/service-monitoring", label: "Service Monitoring", icon: "◉" },
  { screen: "service-management", path: "/service-management", label: "Manage Services", icon: "⚙" },
  { screen: "fix-parser", path: "/fix-parser", label: "FIX Parser", icon: "≡" },
  { screen: "router", path: "/router", label: "Inbound Router", icon: "⇄" },
  { screen: "b2broker", path: "/b2broker", label: "B2Broker Workspace", icon: "⬡" },
  { screen: "local-brokers", path: "/local-brokers", label: "Local Brokers", icon: "⌂" },
  { screen: "securities", path: "/securities", label: "DMA Securities", icon: "◉" },
  { screen: "access-control", path: "/access-control", label: "Access Control", icon: "⚿" },
];
