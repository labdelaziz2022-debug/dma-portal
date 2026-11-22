# Card, task, analysis and routing navigation fixes

- Rejection-card Orders shortcuts are placed under the B2B broker column when visible. They open DMA Orders with broker, security and Buy/Sell only; prior account/Tag 1 and market constraints are deliberately removed per the latest request. Broker code takes precedence over display name, `B/S` and SecurityCodeValue aliases are recognized, and missing match dimensions still disable the shortcut. Full/compact card details use the same builder.
- Team Tasks insert/update/delete no longer open the shared confirmation dialog. Other configuration/database-write confirmation remains. Task ownership, permissions, validation and backend behavior are unchanged.
- Broker & Client Analysis defaults to Today (Cairo date), enforced by the API when `source=today`. Historical selects past dates, up to 366 days, using the same configured reporting view. Exports and profiles follow the selected period; no new archive view/database was invented.
- NIN selection loads a separate profile query in a fixed, animated side panel. Main report data and table width remain stable while loading, preventing document-height collapse and scroll jumps. Focus is moved/restored with preventScroll; Escape closes the panel; reduced-motion preferences are respected.
- Inbound Router, Routing Rules and B2B Brokers share the same left-aligned navigation, with extra tools at the end. Changing a routing page resets horizontal/page scroll for those route changes; selecting NINs or filters does not trigger that route effect.

Verification: frontend/client/server builds and lint; regression tests for the three shortcut dimensions, alias precedence, task confirmation exemptions and reporting-period boundaries; browser fixtures exercising direct task CRUD, Today/history results, a deliberately delayed NIN profile without scroll movement/table refetch, and stable routing navigation positions. No live database mutation or production deployment was performed.

### Rejection desktop notification destinations
Browser rejection notifications cancel the browser's default click navigation before focusing and routing inside the portal. Encoded card and event identifiers are preserved.

Windows API-host notifications use `MONITORING_PORTAL_URL`, falling back only to an explicitly configured `CLIENT_ORIGIN`. Set this to the browser-reachable portal URL, not the API host's localhost development address. An optional URL path prefix is preserved. Missing or invalid addresses suppress host notifications rather than sending users to an invented localhost destination; browser notifications and the portal inbox remain available. No production configuration was changed by this code update.
