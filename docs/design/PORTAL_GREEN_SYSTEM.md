# Green portal design system

This frontend update applies the same Inter typography, green brand tokens, white surfaces, restrained borders, input scale, focus states, buttons and table treatments across the application, including Home. Red and amber continue to identify destructive actions, errors and warnings.

## Daily controls

- Use **Ctrl/Cmd + K** for the existing portal search and navigation.
- Use **Comfortable / Compact** in the top bar to change table density. The preference is saved in the browser.
- Selects with more than eight options offer a search icon beside the native dropdown. Search matches option and group labels. Use Arrow Up/Down, Enter and Escape, or continue using the native dropdown. Native form validation, selected values and disabled options remain intact. Multiple-select controls retain native behavior.
- Shared data tables offer **Column widths**, **Pin first column**, and a toggle for inline column filters. Hidden filters keep their values and remain applied. Widths are saved per table in the browser; Reset widths restores natural sizing.
- Orders open in a right-hand detail drawer. Escape or Close details returns to the existing table position and filters.
- Shared screen introductions are under **About this screen**. Operational warnings, permissions and cancellation review remain visible.
- Existing saved views, filter summaries, search, column visibility and ordering remain available.

## Frontend architecture

React, TypeScript, Vite and TanStack Query remain the application stack. `PortalSelect`, `DisplayPreferences`, `DataTable`, `SearchField`, shared screen headers and `PortalPremium.css` supply the reusable interaction and design layer. Inter is served from the existing local font package. This pass adds no external font requests or new package dependencies; it does not migrate the app to Tailwind, shadcn/ui or TanStack Table.

The design tokens at the end of `PortalPremium.css` resolve the older green/blue stylesheet differences. Page-specific CSS continues to define data layouts. Shared theme selectors carry higher specificity so lazy-loaded page styles cannot restore inconsistent typography or controls.

## Verification

Frontend production build and focused component/regression suites cover native select contracts, searchable lists, selected/disabled/grouped options, multiselect fallback, empty-table filters, table tools, collapsed help, existing filters, order identity/FIX rendering, monitoring tables and analytic behavior. Browser visual and live SQL/API verification must be performed in the deployed environment; no live trading action was executed.
