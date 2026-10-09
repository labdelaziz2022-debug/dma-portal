# Market phase schedules

Dashboard → Market phases → **Edit schedule**. Admin and ET members can edit by default. All signed-in users with Overview access can read. To give another existing SSO user schedule editing only, set `MarketSchedules:EditorSubjects` to their exact portal user ID (the `ad-…` ID from Users for managed directory accounts) (environment form `MarketSchedules__EditorSubjects__0`). This does not grant other administration rights. Production identity assignment remains an operator configuration task; no personal SSO account has been changed by this code update.

## What the cards mean
The clock calculates a phase from published regular cash-equity timetables, exchange time zones and trading weekdays. Each user sees their current time and next phase boundary in the machine/browser time zone (for example Africa/Cairo or Asia/Dubai), alongside explicitly labeled exchange time. Schedule editing always uses exchange-local time, so users in different countries cannot accidentally shift the shared timetable. It updates each second, anchors to the API server clock and respects Cairo daylight saving. These are **schedule estimates**, not an exchange market-status feed. The source snapshot was researched on 9 October 2026; it is not automatically re-scraped. Other boards/instruments, Ramadan sessions, unexpected halts and random auction uncross times may differ. Random windows are marked explicitly. Nasdaq market ID 9 uses Nasdaq Dubai's equity timetable; confirm that venue mapping before production use. Oman is market ID 10.

No official holiday calendar is preloaded. Each card warns until its holiday calendar is reviewed through today's exchange-local date. Add closures and special sessions before marking the calendar reviewed. A scheduled phase is never proof that an exchange is accepting orders. Operator observations and readiness checks remain separately visible below the schedule cards.

## Editing
1. Choose **Edit schedule** on the market card.
2. Change time zone, weekdays or phase intervals. Times include seconds, are local to the exchange and must be chronological without overlaps. Gaps are closed. Overnight intervals must be split into separate date sessions; the editor accepts within-day intervals only.
3. Add a dated exception or date range for a holiday (closed all day), special session or temporary halt. Uncheck Closed all day to edit that date's full replacement timetable, including a halted interval if needed. Exceptions override weekdays, including special weekend sessions. Ranges cannot overlap.
4. Update source URL, source-check date and notes. After verifying holidays, set Calendar reviewed through.
5. Save. Changes apply to all portal users. Conflicting concurrent edits return an error and retain your draft; cancel, refresh and reopen to reconcile.

## Published sources and default hours
Times below are exchange-local; random windows are represented separately in the JSON defaults.

| Market / ID | Zone | Days | Regular timetable | Source |
|---|---|---|---|---|
| EGX / 1 | Cairo | Sun–Thu | Pre-open 09:30; open 10:00; closing auction 14:15; TAC 14:25; close 14:30 | [Exchange publication](https://www.egx.com.eg/en/Trading_Hours.aspx) |
| ADX / 3 | Dubai | Mon–Fri | Pre-open 09:30; open 10:00; closing auction 14:45; TAL 14:55; close 15:00 | [Exchange publication](https://www.adx.ae/-/media/adx/related-documents/adx-electronic-trading-system-guideline---eng_202501.pdf) |
| DFM / 4 | Dubai | Mon–Fri | Pre-open 09:30; open 10:00; closing auction 14:45; TAL 14:55; close 15:00 | [Exchange publication](https://www.dfm.ae/investing/services/how-to-trade) |
| Nasdaq Dubai / 9 | Dubai | Mon–Fri | Pre-open 09:30; open 10:00; closing auction 14:45; TAL 14:55–15:00; market close 15:00:20 | [Exchange publication](https://www.nasdaqdubai.com/trading/how-to-trade) |
| Saudi / 14 | Riyadh | Sun–Thu | Opening auction 09:30; random open 10:00–10:00:30; closing auction 15:00; random close 15:10–15:10:30; TAL until 15:20 | [Exchange publication](https://www.saudiexchange.sa/wps/portal/saudiexchange/rules-guidance/capital-market-overview/trading-cycle-and-times) |
| KSE / 7 | Kuwait | Sun–Thu | Opening auction 08:50; open 09:00; closing auction 13:00; TAL 13:10; close 13:15 | [Exchange publication](https://www.boursakuwait.com.kw/en/securities/trading/trading-information/) |
| Qatar / 11 | Qatar | Sun–Thu | Pre-open 09:00; open 09:30; pre-close 13:00; TAL 13:10; close 13:15 | [Exchange publication](https://www.qe.com.qa/general-overview) |
| Oman / 10 | Muscat | Sun–Thu | Pre-open 09:30; open 10:00; pre-close 14:45; TAL 14:55; close 15:00 (effective 1 June 2026) | [Exchange publication](https://www.linkedin.com/posts/muscat-stock-exchange-msx_msx-exchangeofopportunities-muscatstockexchange-activity-7439225927626240001-S-k3) |

## API and deployment
- GET `/api/screens/market-schedules` returns eight schedules, server timestamp and the caller's `canEdit` permission.
- PUT `/api/screens/market-schedules/{marketId}` validates the full schedule and expected revision, stamps actor/time and issues a new revision. Authentication and Overview authorization apply to both routes; writes also require schedule-editor permission.
- DBA must apply the additive `portal.MarketSchedules` table in `backend/DmaPortal.Api/Sql/PortalSchema.sql` before deployment. SQL edits and `portal.AuditLog` entries are atomic. Development without Portal SQL stores edits in memory and loses them on restart.
- Defaults are embedded in the API assembly from `Config/market-schedules.json`; saved overrides take precedence. Changing embedded defaults does not silently overwrite saved edits.
- Build/deploy the updated API and frontend together. A genuine live phase feed would require an exchange/vendor status integration; this release does not connect one.
