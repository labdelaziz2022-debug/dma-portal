# Review before saving

Portal record and configuration mutations now open a shared review dialog before the API sends the write request. This covers routing, local broker assignments, monitoring rules, tasks, user administration, market schedules/readiness, access control and explicit saved-workspace changes.

The dialog identifies the operation, affected area, record and submitted values. Routing edits show changed before/after values. Passwords, secrets, SQL text and connection details are masked; expected-source concurrency snapshots and revision tokens are omitted. Additional context can be supplied by a caller through `reviewContext`, which is displayed but never added to the API payload.

Confirm sends the exact serialized payload that was reviewed. Cancel, Escape, an aborted request, navigation or a changed session prevents the write. Dialogs are queued so simultaneous changes cannot overlap. The network timeout starts after review. Existing server permissions, input validation and transaction/concurrency checks remain authoritative; this UI review is not a substitute for those checks.

Read requests, sign-in/sign-out, explicit refresh, SQL connection tests and automatically saved monitoring filters do not open a review. Record/configuration changes and explicitly saved settings do. Cancelled changes retain their editor drafts. Cancelled saved-view/investigation changes restore the previous workspace state.
