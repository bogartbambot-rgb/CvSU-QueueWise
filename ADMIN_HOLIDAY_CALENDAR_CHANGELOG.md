# QueueWise v1.12.6 — Admin holiday calendar

- Added compact current/next national holiday indicator to the registrar dashboard.
- Admin request table, details and review show holiday names and classifications for requested dates; historical pickup details can show a holiday label too.
- Scheduling and rescheduling share a collapsible holiday calendar with month navigation, colored markers and a monthly holiday list. Selecting a valid day sets the existing date/time field; manual input is supported.
- New appointments on known regular and special non-working national holidays are rejected in both the UI (existing notification modal) and API. Special working holidays are allowed only if otherwise valid. Suggested dates skip holiday closures. Monday–Thursday, 08:00 to before 17:00 Manila time and the 365-day booking window still apply. Existing appointments are not rewritten or automatically cancelled.
- Student/Alumni Date Needed rules remain unchanged: holidays on open weekdays are selectable as requested deadlines, not guaranteed collection dates.
- Shared holiday snapshot is the previous release's proclaimed 2026/2027 list; future announcements, local holidays, campus closures and pending 2027 Eid dates are not included. When adding holidays, update both `app/holidays.json` and `PH_HOLIDAYS` in `app/static/js/app.js`. Tests enforce parity. No runtime calendar API or new environment variables.
- No database schema changes. FIFO, min-heap, hash table and priority formula unchanged. Test-only clock retained; routine appointment fixtures now skip known holiday closures.
- PWA shell cache and asset revisions updated.

## Verification
- Python: 95 passed (including API holiday rejection, rescheduling, timezone and special working day tests).
- JavaScript: 18 passed (including admin calendar, manual entry rejection and rescheduling).
- Chromium with mocked API responses: desktop 1600x900 and mobile 390x844, light/dark, calendar navigation, holiday indicators, disabled holidays, selecting an ordinary date, manual holiday warning modal, rescheduling UI passed.
- Actual Railway deployment not tested.
