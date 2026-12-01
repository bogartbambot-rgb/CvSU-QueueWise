# Admin search and approval status fix

Based on the Unified Login RBAC build.

- Normalize clipboard/search strings (Unicode compatibility forms, invisible format characters, dashes, and whitespace). Apply the same matching to All Requests, Priority Ranking, FIFO Arrivals, and Claimed / Released. Existing tab and status filters remain in effect.
- Approving a request for document preparation always persists Processing, even if Process Next previously set the internal status to Processed.
- Display previously approved but unscheduled legacy requests as Processing for the registrar and requester/public tracking. Dashboard counters use the same display rule. Historical events are unchanged; pickup approval is still a separate step.
- Discard outdated registrar API snapshots if a newer load has already started.
- Update PWA cache and script version. No database schema change or deletion of records.
- Tests: 120 Python tests passed in two batches; JavaScript regression suite includes copied IDs, legacy approval status, and stale polling.
