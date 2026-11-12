const PREVIEW_ROUTES: Record<string, string> = {
  "/orders": "/preview/orders",
  "/force-cancel": "/preview/force-cancel",
  "/monitoring": "/preview/monitoring",
};

/** Keep migrated workflows inside the controlled V2 route tree. */
export function toV2PreviewPath(path: string): string {
  const match = path.match(/^([^?#]*)([?#].*)?$/);
  const pathname = match?.[1] ?? path;
  const suffix = match?.[2] ?? "";
  if (pathname.startsWith("/monitoring/")) return `/preview${pathname}${suffix}`;
  return `${PREVIEW_ROUTES[pathname] ?? pathname}${suffix}`;
}
