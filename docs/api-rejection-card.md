# Rejected Orders API card

The card accepts pre-order rejections such as DMA service message 1488 with FIX tag `37=-1`. An OrderID is optional: these rows display the service message ID instead of an invalid order-journey link. Broker/security/side drilldowns remain available, including when raw FIX is masked, because the API extracts side separately.

The portal no longer filters the returned feed to today's date or requires every rejection to have a matching current-day Orders record. Users with unrestricted market access receive every valid returned API record. Existing restricted-market permissions still apply: an authorized Orders match or a security-code lookup verifies the market. Ambiguous, unknown or restricted securities are withheld with a visible scope warning. The lookup uses DMA.SecurityCodes (type 4 / ISIN), DMA.Securities and DMA.Markets through the existing SQL service account. It does not update SQL.

Optional client-name enrichment failures produce a warning rather than hiding the rejection feed. Raw FIX and account masking continue to follow existing entitlements. Invalid upstream payloads still raise a visible error rather than being silently discarded.

The card refreshes every 3 seconds by default. Its Refresh rate control supports 3, 5, 10, 15, 30 and 60 seconds, saved per user in the browser. The header bell shows the configured interval. The server snapshot cache remains at 3 seconds.

The inline table shows newest records first, a running relative age, the full timestamp and red highlighting with a New / unacknowledged label. Show more rejections reveals additional rows directly in the card; full details retain filters and pagination. Acknowledgement clears alert highlighting without removing the returned row. Existing bell, sound preferences, quiet hours and desktop notification permission apply to these records.

Validation: client production build, server typecheck, client lint (14 existing warnings), API HTTP and read-API regression tests passed. Targeted Chromium checks passed on desktop and mobile for pre-order visibility, red row styling, relative age, refresh persistence and acknowledgement; the existing monitoring polling/drilldown test also passed (3 passed, 1 desktop-only test skipped on mobile). Live production API and SQL access were unavailable in the runner.
