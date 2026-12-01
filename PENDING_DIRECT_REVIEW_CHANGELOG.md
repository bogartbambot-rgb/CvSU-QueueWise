# QueueWise v1.12.6 — Direct Pending Review

Based on All Roles Search & Status Fix.

## Workflow
- Removed the Awaiting Approval status from all active user-facing status filters and counters. Pending is the unapproved stage. Explicit registrar approval moves the request to Processing; scheduling and claiming remain separate authorized actions.
- The Process Next Request controls on the Registrar Dashboard and Document Request page select the highest-priority pending request from the refreshed min-heap, navigate to the exact request, and open its full review modal. Selecting or dismissing a review does not approve, dequeue, or create a status event. Approval/decline removes the request from the pending heap on refresh.
- The selected request ID is returned by the server. Old filters are reset to show that request; if the request changes during navigation, review is not opened as though still pending.
- A non-destructive startup data migration restores undecided, unscheduled legacy records to Pending. Explicit preparation approvals, release authorizations, claimed/declined/cancelled outcomes, timestamps, IDs, and historical events are preserved. Obsolete review event labels and registrar notice messages are translated for display, not deleted from storage.
- The generic legacy status-update API no longer bypasses the registered requester decision/scheduling workflow or creates new pre-approval Processed records. Existing registered and legacy release authorization rules remain in force.
- Existing priority weights, FIFO history, min-heap ordering and hash lookup remain intact. Selection now uses peek and hash lookup rather than extracting before a decision. PWA cache version updated.

## Deployment
Back up the persistent SQLite database before updating. On startup, legacy undecided records can return to the pending queue and change its size/ranking. Existing accounts and request history remain intact. No new database tables or columns are required by this update.

## Verification
122 Python tests passed (56 + 46 + 20 in separate batches); 49 JavaScript tests passed. Browser automation and production Railway deployment not verified. Actual Gmail delivery still depends on valid email provider credentials.
