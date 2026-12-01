# All-role search and status consistency

Based on Admin_Search_Approval_Fix (v1.12.6).

- Student and Alumni private request searches now share the registrar's Unicode and clipboard normalization, including non-breaking spaces, zero-width formatting, alternate dashes, full-width characters and copied Request ID/Reference number labels. Multiple document/purpose keywords, filters and sort remain supported. Search stays scoped to the authenticated account's records.
- Shared effective-status mapping drives requester badges, details, filters, counters and dashboard drill-downs. Preparation approval displays Processing even for legacy Processed/Awaiting Approval rows. Final, missed and reschedule states have precedence. Assigned pickup remains Pickup Scheduled during its collection window in all three portals; the Ready to Collect counter and list require an approved appointment that the server reports as currently ready. No pickup permission is granted by a frontend label.
- Reject older requester refresh responses after a newer load or logout/session reset. Keep existing five-second polling and form protections.
- Updated PWA shell cache and JS version. No Python backend, SQLite schema, priority formula or ADT changes. Historical notification messages are not rewritten.

Verification: 48 JavaScript tests (including three new regression tests), and 13 targeted Python tests (approval, ownership, scheduling and dashboard). No live production or real browser test performed for this release. Full Python suite was not rerun for this frontend-only patch.
