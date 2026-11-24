# DMA Control — Operations Workspace (client)

Vite + React + TypeScript frontend for the DMA Control internal operations portal. Built
strictly against the API contract in `../../SPEC.md` — every screen calls a typed module under
`src/api/screens/*` that mirrors one documented endpoint.

## Running it

```bash
npm install
npm run dev
```

The dev server runs on `http://localhost:5173` and expects the API at
the Vite development proxy by default. To point at a different API base URL, copy `.env.example` to
`.env.local` and set:

```
VITE_API_BASE_URL=http://your-api-host:port
```

The repository-level `npm run dev` command automatically shares the complete portal on the same trusted network. Use `npm run dev:local` for loopback-only operation. Do not set `VITE_API_BASE_URL` for this mode: browser API calls must continue through the Vite proxy. See [LAN sharing](../../other/docs/LAN_SHARING.md).

Other scripts:

```bash
npm run typecheck   # tsc -b --noEmit
npm run lint        # eslint .
npm run build        # tsc -b && vite build
npm run preview      # preview a production build
```

## Frontend runtime configuration

OpenShift serves [app.config.json](../../other/deploy/split/app.config.json) with the frontend. The browser reads it before the first API request. Vite development and standalone builds fall back to the `VITE_*` defaults when the file is absent. See the [runtime key descriptions](../README.md#runtime-settings).

## Demo users (dev-only role switcher)

The header's "Dev user" selector calls `POST /api/auth/dev-login` and stores the returned
session token. It is a convenience for exercising the UI locally — the API is the real
authorization boundary; nav visibility here is cosmetic only. Select any of the four seeded
users:

| Demo user | Role | Unlocks |
| --- | --- | --- |
| `admin@dma.local` | `admin` | Every screen, including Access control. Full data universe, can reveal NIN, all desks. |
| `et.member@dma.local` | `et_member` | Overview, DMA Orders, DMA Analysis, DMA Performance, Inbound Router, DMA Securities, Business Logic. Full cross-hub universe, cannot reveal NIN, **no Saudi desk** — demonstrates the Saudi IB12 wall (KSA/IB12 rows are filtered out server-side for this user). |
| `brokerage.support@dma.local` | `brokerage_support` | Overview, DMA Analysis, DMA Performance, Inbound Router, B2Broker Workspace, DMA Securities, Business Logic. Full sell-side DVP account universe, can reveal NIN, all desks. |
| `saudi.desk@dma.local` | `brokerage_support` | Same screens as Brokerage Support above; the only seeded user whose entitlement profile includes the Saudi desk flag, so it is the one demo account that *can* see International Broker 12 / KSA (`MarketID = 14`) rows. |

> **Deviation from SPEC.md wording:** the spec's prose says the client calls dev-login "with a
> role", but two seeded users (`brokerage.support@dma.local` and `saudi.desk@dma.local`) share the
> `brokerage_support` role and differ only in entitlement profile — a role-keyed login can't reach
> the second one, which defeats the Saudi-wall demo the spec itself asks for. The client instead
> POSTs `{ email }` with one of the four addresses above; the server should key dev-login by email
> (falling back to a role's first seeded user if you'd rather keep a `{ role }` payload).

## Architecture notes

- **API layer** (`src/api/`): `client.ts` is the single fetch wrapper (base URL, bearer token,
  error normalization into `ApiError`). Each screen has its own module under `src/api/screens/`
  and its own query-key factory entry in `queryKeys.ts` — filter state is always folded into the
  key itself (never read from component state at request time), so a filter change produces a new
  key and React Query cancels/ignores the now-stale in-flight request automatically. Refresh
  buttons are wired through `useScreenQuery` (`src/lib/useScreenQuery.ts`), which ignores duplicate
  clicks while a fetch for that screen's key is already in flight.
- **Stale times**: reference/lookup-shaped data (scope tree, business logic, role matrix) uses a
  5-minute stale time; active reporting screens use 20s, both defined once in
  `STALE_TIME` in `useScreenQuery.ts`.
- **Time**: `src/lib/time.ts` converts every `lastUpdatedUtc` (and other ISO timestamps) to
  Africa/Cairo for display, via `Intl.DateTimeFormat` with `timeZone: "Africa/Cairo"` — no manual
  offset math, so it's correct across EET/EEST.
- **Role gating**: `src/lib/permissions.ts` mirrors SPEC.md's role table for nav visibility and
  route redirects only. It is explicitly documented as cosmetic in the code — the server remains
  the authorization boundary for both screen access and row-level data entitlements.
- **Charts**: hand-rolled, dependency-free inline SVG components (`src/components/charts/`) —
  no charting library — per the "no chart-junk" visual-design note in SPEC.md.
- **Orders pagination**: `OrdersPage` uses `useInfiniteQuery` keyed on filters (not on the cursor),
  so a filter change resets pagination while "Load more" pages forward via keyset cursors.
  **Assumption**: SPEC.md's envelope carries one opaque `nextCursor` string while the orders query
  params expose two keyset fields (`cursorOrderDateTime`, `cursorOrderId`); the client assumes the
  server encodes `nextCursor` as `` `${orderDateTime}|${orderId}` `` and splits it back apart
  (`parseCursor` in `OrdersPage.tsx`). If the server instead treats `nextCursor` as a fully opaque
  token, swap that helper for passing it through as a single param.
- **Column sorting** on the DMA Orders grid is client-side over the currently loaded rows/pages —
  the grid's pagination is keyset-anchored on `orderDateTime`/`orderId`, so a full server
  re-sort would invalidate the cursor; sorting reorders what's already loaded instead.
- **Fonts**: self-hosted via `@fontsource/source-serif-4` (page titles) and `@fontsource/inter`
  (body/UI), imported directly in `src/index.css`. No external font CDN.

## A note on this build environment

This client was authored and reviewed for types/structure in a sandboxed session with **no
network egress to npm's registry** (or any package CDN), so `npm install` / `npm run build` could
not actually be executed here to confirm a clean build. The source is written and hand-reviewed to
be strict-TypeScript-clean and to build under the standard Vite React-TS toolchain; run the scripts
above in a normal environment to install dependencies and verify the build, and treat that as the
first thing to do after pulling this code.
