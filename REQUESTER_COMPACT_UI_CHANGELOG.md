# QueueWise v1.12.6 — Student and Alumni compact request lists

Based on QueueWise v1.12.6 Modal Notifications. The existing registrar compact lists and all shared modal notifications are retained.

- Student and Alumni Dashboard, Document Request / My Requests, dashboard detail views and New Request recent list use a shared five-column compact table.
- The first document and count of additional documents, reference, required date, status and scheduled pickup date/time remain visible. Information icon opens a private read-only modal containing the full document list, submission date, purpose, date explanation, status, decline/cancellation/reschedule notes, pickup instructions and office-hours reminder when applicable.
- Cancel and reschedule icon buttons retain their existing eligibility checks, accessible labels and original dialogs. No backend/API, database, ADT, priority, account or workflow changes.
- Responsive cards for narrow containers, keyboard-operable native dialog, light/dark theme compatibility, cache revision.

## Verification

- `node --test tests/*.js`: 10 passing, including four new requester regression tests.
- `python -m pytest -q`: 89 passing / 4 failing after 5 PM Manila time; the same four tests fail in the unmodified source ZIP because they expect same-day collection after the registrar's closing time. With the application clock controlled to 3 PM Manila time in the test process (no production source change), the suite passes all 93 tests.
- Headless Chromium: actual HTML/CSS/JS in a local in-memory page with mocked API responses, both roles at 390, 1024 and 1600 pixels, Dashboard and Document Request, light/dark, detail opening/closing and existing cancel/reschedule dialogs. No horizontal table/modal overflow or page JavaScript errors in those cases. Direct URL navigation was blocked by the environment; live deployment and service-worker activation were not tested.
