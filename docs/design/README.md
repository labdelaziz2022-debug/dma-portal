# ET Portal — proposed experience

**Original design proposal. All mockup figures, names and states are synthetic.**

The approved UI and supported analytics have since been implemented, with the Home dashboard excluded. See the [implementation and verification report](../ET_PORTAL_DESIGN_IMPLEMENTATION.md). These mockups remain a separate design artifact.

[Full screen-by-screen review and analysis roadmap](ET_PORTAL_REVIEW.md) · [Interactive desktop mockup](et-portal-mockup.html) · [Review verification](review-verification.json)

Download `et-portal-mockup.html` using GitHub’s Download raw file button, then open it in a desktop browser. Open Sans is embedded; no installation or API access is needed. Download the Markdown review alongside it if you want the in-prototype review link to work locally.

## Proposed navigation

Operations · Analytics · Connectivity & routing · Reference data · Administration.

The mockup demonstrates one compact filter row, optional advanced filters, applied-state indicators, consistent export scope, right-side inspectors and source-separated analytics. Existing URLs, permissions and trading rules would be preserved during implementation.

## Force Cancel follow-up

[Premium Force Cancel mockups — Batch and Single order](FORCE_CANCEL_PREMIUM.md). API settings live only in Access Control; B2B broker 40333 is excluded.

## Mockup gallery

### DMA analytics workspace

Broker, client, security, market, time, execution-quality and data-quality lenses; unsupported measures explicitly identify their data prerequisites.

![DMA analytics workspace](previews/analytics.png)

### Operations overview

Attention queue, readiness and handoffs; source status and freshness are explicit.

![Operations overview](previews/overview.png)

### Orders and horizontal FIX inspection

Client ID/name and IB ID/name, original order context, fills and message sequence.

![Orders and horizontal FIX inspection](previews/orders.png)

### Compact monitoring

Complete alert data at the top, four equal cards per row, source-specific details and combined filters.

![Compact monitoring](previews/monitor.png)

### Routing workspace

Router context, clear filter scope, multi-selection, add/edit actions and a reviewed write flow.

![Routing workspace](previews/routing.png)

### Broker workspace

Stable identity header, parent relationships, effective configuration and selected-broker assignments.

![Broker workspace](previews/brokers.png)

### Administration and storage health

Actual persistence differences and unverified integrations are visible rather than shown as healthy.

![Administration and storage health](previews/admin.png)

### ATDL analytics

Separate PostTrade dataset, mapping/FX coverage and account-pair semantics; never added to DMA totals.

![ATDL analytics](previews/atdl.png)

## Verification and limitations

- Current screen review: 25 route surfaces at 1600 and 1280 pixels, using isolated mock APIs; Team Tasks overflows at 1280 pixels. No JavaScript errors or failed-screen boundaries in the pass.
- Some dynamic detail routes rendered unavailable/not-found states because fixtures do not represent the active source date or configured card. This is not populated production-detail verification.
- Prototype checks: filters, source switching, retained empty search, dimension tabs, drawer/Escape, sample CSV columns, FIX selection, four equal card dimensions and desktop width checks. No API requests.
- This review did not run production SQL, AD, external service calls, database writes or a fresh security/dependency audit. No production application code was changed.
