# Desk management

Super administrator: open Access Control → Users & sign-in → Desks. Add, rename, edit access scopes or delete an unassigned desk. User assignments use immutable desk IDs; renaming a desk preserves assignments. Assigned desks cannot be deleted, including assignments to disabled users. Reassign them first.

Each desk maps to one or more established Egypt, Saudi or GCC authorization scopes. These scopes preserve the existing market restrictions; adding a desk does not invent a new market permission. Native login, session verification, directory requests and gateway identity resolve desk assignments into these bounded scopes. Custom IDs never become gateway scope claims. Changes apply on the next authenticated request. Super administrator access remains independent of the desk catalog.

The catalog is stored in the existing SQL portal AccountRegistry payload with atomic changes, revision checks and AuditLog events (`accounts.desk-save`, `accounts.desk-delete`). Existing payloads without a catalog receive the three existing defaults. No SQL schema migration is required. Production still requires the existing portal-settings write permissions.

Endpoints `/api/admin/desks` (GET/POST) and `/api/admin/desks/{id}` (PUT/DELETE) require the verified local super administrator. POST/PUT bodies contain name, scopes and revision; DELETE requires the current revision query parameter. Unknown user desk assignments, duplicate names, stale revisions and invalid scopes are rejected server-side.
