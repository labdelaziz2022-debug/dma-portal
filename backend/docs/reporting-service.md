# DMA Control — Operations Workspace API

The Node reporting process runs inside the private backend pod on Linux OpenShift.
It uses the pod's Kerberos identity for bounded, read-only SQL Server queries.
See the [backend deployment guide](../README.md) for the image build, SQL listeners,
and OpenShift configuration.

## Run locally

Run these commands from `backend/`.

```bash
npm ci
npm run db:check  # verify access to the configured reporting databases
npm run dev:node  # run the Node reporting process with tsx watch
```

Other scripts: `npm run build:node` (tsc → `dist/`), `npm start` (run built
output), `npm run typecheck`, `npm run lint`.

The server listens on port **4000** by default (`PORT` env var to change) and
allows CORS from the Vite dev server at `http://localhost:5173`
(`CLIENT_ORIGIN` env var to change).

## Demo users / switching role

There is no real login. Four seeded users, each with a role + entitlement
profile (`src/mockData/users.ts`):

| userId | email | role | notes |
| --- | --- | --- | --- |
| `u-admin` | admin@dma.local | `admin` | all screens, `canRevealNin`, all desks |
| `u-et-member` | et.member@dma.local | `et_member` | no B2Broker workspace / Access control; no Saudi desk — demonstrates the IB12 wall |
| `u-brokerage-support` | brokerage.support@dma.local | `brokerage_support` | no DMA orders / Access control; all desks incl. Saudi |
| `u-saudi-desk` | saudi.desk@dma.local | `brokerage_support` | Saudi desk only — the one seeded user who can see IB12/KSA rows |

Get a session token:

```bash
curl -s -X POST http://localhost:4000/api/auth/dev-login \
  -H 'content-type: application/json' \
  -d '{"userId":"u-admin"}'
```

Send it back as `Authorization: Bearer <token>` on every subsequent request.
`GET /api/auth/me` re-resolves the current token; `GET /api/auth/users` lists
the seeded users for a role-switcher UI.

## Mock data — a drop-in-replaceable stand-in

Every screen route reads from `src/db/index.ts`, which today re-exports the
generators under `src/mockData/*`. Nothing outside that one facade file knows
the data isn't real yet. Swapping in a real SQL Server reporting connection
later means rewriting the exports in `src/db/index.ts` (and only that file) —
see [the SQL connection notes](../src/db/README.md) for the connection-pool contract (max 10 connections,
5s connect timeout, 15s query timeout, read-only login, parameterized
queries only) and the per-screen mapping back to the attached `.sql` files.

## Endpoints

- `GET /api/health`
- `GET /api/auth/users`, `POST /api/auth/dev-login`, `GET /api/auth/me`
- `GET /api/screens/overview`
- `GET /api/screens/orders`, `GET /api/screens/orders/scope`, `GET /api/screens/orders/export.csv`
- `GET /api/screens/analysis/base`, `GET /api/screens/analysis`, `GET /api/screens/analysis/nin-report`
- `GET /api/screens/performance`
- `GET /api/screens/router/messages`, `GET /api/screens/router/mappings`
- `GET /api/screens/b2broker/search`, `GET /api/screens/b2broker/:id`
- `GET /api/screens/securities`, `GET /api/screens/securities/:id/orders`, `GET /api/screens/securities/:id/b2brokers`
- `GET /api/screens/business-logic`
- `GET|PUT /api/screens/access-control/role-matrix`
- `GET|POST|PUT|DELETE /api/screens/access-control/client-list-groups[/:id]`

Every screen GET returns the shared envelope (`{ data, lastUpdatedUtc,
nextCursor, hasMore, appliedScope, warnings }`) described in the [API specification](API_SPEC.md).
