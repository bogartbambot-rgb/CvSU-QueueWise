# QueueWise — Student & Alumni Search and Filters

Cumulative update based on SilentRefresh_Notifications_Fix.

- Live, case-insensitive search of account-owned request IDs, all requested documents (including multi-document requests), purpose, status, and submitted/needed dates.
- Combine exact status and document filters; sort newest first, oldest first, or by earliest date needed. Clear filters and show matching/total count.
- Dashboard and Document Request / My Requests share the search state. Dashboard drill-down pages have their own filters. Filters reset when the account changes or signs out; the New Request form is unchanged.
- Search only uses the authenticated `/api/my/requests` response. No new backend endpoint, database migration, or changes to ADT/priority logic.
- Five-second background refresh reconciles changed DOM nodes rather than replacing the entire page. Requester search controls stay focused, including when the pickup-warning section appears. Dashboard counts and lists can update again. Existing form and modal safeguards remain.
- A requester notification opens My Requests rather than the New Request form if previously selected.
- Updated static asset/cache versions.

Verification: 101 Python tests, 32 JavaScript tests (5 added). Updated an old source-string assertion for the replacement private list component while keeping the ownership tests. Chromium DOM testing with sample API responses verified search, filters, detail actions, focus retention across refresh, and filter control widths from 320 to 1440 px in both themes and both requester roles. Full browser navigation was blocked in the environment; live deployment has not been verified.
