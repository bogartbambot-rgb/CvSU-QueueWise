# QueueWise v1.12.6 — Philippine holiday calendar and deterministic tests

## Calendar
- Student and Alumni share the existing New Document Request / Date Needed calendar.
- Colored markers, accessible date labels, and a compact month-specific holiday list distinguish regular holidays, special non-working days and special working days. Selected holidays also show a reminder in the form and the existing date-selected notification modal.
- The calendar includes declared national dates for 2026 and 2027. 2027 Eid dates require separate proclamations; later years and local/campus closures are not included. Update `PH_HOLIDAYS` in `app/static/js/app.js` and the matching `app/holidays.json` as official announcements become available. The API/UI parity test checks both copies. No external runtime calendar API or API key is needed.
- Holiday indicators are informational only. Existing Monday–Thursday Date Needed selection remains unchanged; a requested deadline is not a confirmed collection appointment. Friday–Sunday remain unavailable, including holidays. Superseded by the Admin Holiday Calendar update: new pickup appointments now reject known national regular and special non-working holidays in both UI and API. See ADMIN_HOLIDAY_CALENDAR_CHANGELOG.md. No new production database or environment changes.
- PWA shell cache and asset revisions updated.

## Sources
- Proclamation 1006, s. 2025 (2026 national holidays): https://pco.gov.ph/issuances/proclamation-no-1006-declaring-the-regular-holidays-and-special-non-working-days-for-the-year-2026/
- Proclamation 1189, s. 2026 (March 20 Eid'l Fitr): https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/7/101036
- Proclamation 1264, s. 2026 (May 27 Eid'l Adha): https://pco.gov.ph/news_releases/palace-declares-may-27-as-a-regular-holiday-for-eidl-adha-observance/
- Proclamation 1427, s. 2026 (2027 national holidays): https://lawphil.net/executive/proc/proc2026/proc_1427_2026.html

## Test clock
`tests/conftest.py` pins business-clock fixtures to Monday 2026-11-23 15:00 Asia/Manila and patches the application and storage clocks only during pytest execution. This avoids live-clock failures in same-day claim tests, while existing integration coverage checks the 5 PM transition and now explicitly checks 17:01 too. Real UTC authentication expiry remains untouched. Production time still uses the unmodified real Manila clock.

## Verification
- `python -m pytest -q` — 93 passed.
- `node --test tests/*.js` — 14 passed (4 additional holiday calendar tests).
- `node --check app/static/js/app.js` — passed.
- Chromium with mocked API data: both requester roles, desktop and mobile, light and dark themes, holiday markers/list, navigation, selection and notification modal passed. Live deployment not tested.
