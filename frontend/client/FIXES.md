
## Card screen update — 2 October 2026

- Edit cards / columns controls in the inbox and detail screen: show/hide, rename display labels, set widths (100–800 px), reorder and reset. Saved per user in the current browser and shared between both views. Changes affect presentation only.
- Complete values wrap instead of being truncated in preview/detail cells and headings; horizontal scrolling supports wide column selections.
- Broker, market, security, side and rejection reason filters combine on the same row. Multi-word search requires all words across that row. Inbox filters carry into card details.
- Cards sort by latest known alert or result timestamp, with import time as a fallback. Preview and detail rows sort by returned timestamps, including FIX timestamps and time-only values. Rows without timestamps retain query order after dated rows.
- Default columns prioritize broker, rejection reason, market, security and side; all returned columns are available.
- Matching orders retain exact broker/security/side filters and include all statuses, allowing operators to inspect exchange responses for recovery. Incomplete combinations do not open broad results. Added B2Broker alias support.
- Detail CSV downloads reflect filters, selected columns and display labels.

Validation: client production build, targeted lint (no errors), and `node other/tests/monitoring-view.cjs` for combined filters, timestamp sorting, FIX times and exact order links. Live SQL/exchange recovery was not exercised.
