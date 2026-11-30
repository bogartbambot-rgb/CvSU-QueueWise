# QueueWise v1.12.6 — Premium UI Edition 1

## Executive summary

This edition upgrades the shared presentation layer of the supplied QueueWise v1.12.6 archive. It retains the institutional green identity, the academic-prototype disclosure, native controls, existing markup and route structure, user roles, and all existing business functionality. No database migration, backend rewrite, dependency installation, or production deployment is required for the UI changes. The core release remains v1.12.6; `ui1` identifies the independent visual update.

## 1. Audit and role coverage

The supplied ZIP contains a FastAPI server, SQLite storage, native HTML dialogs, one hash-routed JavaScript application, three existing CSS stylesheets, a service worker, a PWA manifest, local icons and 92 existing automated tests. There is no `.git` directory, so branch state and uncommitted working-tree changes on the user's computer could not be inspected. The original archive was retained and all work was performed on a separate extracted copy.

| Role | Existing screens covered by the shared visual layer |
|---|---|
| Public | Marketing landing, sign-in dialog (all role tabs), Student/Alumni registration, verification/resend screen, public tracking and help, privacy notice, offline screen |
| Registrar administrator | Dashboard, request queue and filters, review/approve/decline, pickup scheduling and rescheduling, claimed/released, notifications, profile/password, help and confirmation dialogs |
| Student | Dashboard, dashboard drill-downs (tracked, active, completed, portal, ready), document request and history, multi-document selection, embedded needed-date calendar, request status/decision/pickup, cancellation/rescheduling, notifications, profile, help and success dialogs |
| Alumni | Same requester controls and permissions as before, with distinct teal-green alumni banner and role-specific existing copy |

This inventory is based on source inspection. It does not imply that each screen has been visually inspected in a browser. No new business screens or fake functional data were introduced.

## 2. Design system and visual changes

- Shared semantic tokens for surfaces, text, muted text, borders, input backgrounds, institutional accents, focus, shadows, status colors, radius and motion easing.
- Forest-green primary actions, restrained light sage canvas, dark charcoal/forest surfaces and brighter muted text. Alumni retains its distinct teal-green visual identity.
- Redesigned sidebar active indicator, card shadows, typography, panel radii, dashboard metrics, tables, row hover, input and placeholder contrast, status chips and action states.
- Explicit semantic status colors for Pending, Processing, Ready for Release, Approved, Declined, Cancelled, Claimed, Pickup Scheduled, Missed Pickup and Reschedule Requested; text labels are unchanged.
- Shared styling also applies to login/registration, verification, help/privacy dialogs, notifications, offline view and calendars. Existing original stylesheets remain intact and the new layer loads after them to minimize churn.
- Layout adjustments include a scrollable sidebar, wrapping action groups and narrow-screen headers, min-width safeguards for form/calendar children, and horizontal scrolling confined to table wrappers. Existing responsive breakpoints remain in place.

## 3. Motion and theme architecture

A small same-origin `theme-init.js` runs before CSS to restore the existing `queuewise_theme` preference without an inline script or relaxation of CSP. The main application updates the existing theme buttons, icons, accessible labels and theme meta color without a reload or rerender. Theme changes enable a short CSS color/border/shadow transition and icon motion. Native dialogs retain their original open/close mechanics and gain an entrance animation; no exit delay was added because it could interfere with existing navigation and native dialog semantics.

The live background uses a single fixed, non-interactive CSS gradient layer with slow transform animation. It is behind the application and cannot receive pointer events. It is shared across roles and public pages, pauses on document visibility changes in the application shell, and is disabled for reduced-motion preferences. CSS is the primary implementation; no View Transition API, canvas library, particles engine or new dependency was introduced. This was a deliberate performance and compatibility decision. The offline page is a separate, static-content fallback with the persisted theme.

## 4. File inventory

| File | Change |
|---|---|
| `app/static/css/premium.css` | Added shared design tokens, visual overrides, live background, transitions, accessibility and responsive rules |
| `app/static/js/theme-init.js` | Added pre-paint persisted theme restoration, CSP-compatible |
| `app/static/js/app.js` | Modified theme functions, dynamic theme control synchronization and visibility handling only |
| `app/templates/index.html` | Added theme initializer, new CSS link, decorative layer and versioned JavaScript URL |
| `app/templates/offline.html` | Modified presentation to match both themes while keeping offline message and retry link |
| `app/static/js/sw.js` | Bumped shell cache namespace to `queuewise-shell-v1126-ui1`; pre-cached versioned assets; preserved existing API bypass and network-first/fallback strategy |
| `tests/test_ui_overhaul.py` | Added three tests for palette contrast, asset/CSP/cache delivery and motion hooks |
| `UI_OVERHAUL_CHANGELOG.md` | Added this report and test instructions |

No original files were removed. The original Python files, algorithms, storage, email code, requirements, deployment files, manifest, icons, all original tests and original CSS were unchanged byte-for-byte. No remote repository was accessed, pushed or deployed. No `.env`, live database, test database, virtual environment or temporary test output is included in the delivery.

## 5. Functional integrity and verification

Baseline: **92/92 existing tests passed** (37.70 s). After the first UI implementation, the same **92/92 passed** (30.53 s). Three additional UI contract tests passed independently (1.02 s). Final suite result: **95/95 tests passed** (31.61 s)..

- The existing suite exercises algorithms and data structures, API behavior, registration and email verification using test facilities, authorization and request isolation, request submission, multi-document decisions, cancellation, release/claiming, missed pickup and rescheduling, office-hour boundaries, PWA assets and deployment configuration. Tests are not proof of live email delivery or browser behavior.
- `node --check` succeeded for `app.js`, `theme-init.js` and `sw.js` (Node v22.16.0). CSS parsing with tinycss2 found zero syntax errors. No original test was edited or weakened.
- Shared palette contrast tests check 46 foreground/background combinations (including status and primary button pairs across both themes; see the test for exact enumeration). All tested pairs meet 4.5:1. This is a token-level result, not a complete WCAG 2.2 AA accessibility audit; computed styles, focus, screen readers, and non-text contrast still require browser/manual evaluation.
- Source comparison verified `app/algorithms.py`, `app/storage.py`, `app/__init__.py`, `app/mailer.py`, `railway.toml` and the manifest are byte-for-byte identical. FIFO, separate-chaining Hash Table, binary Min-Heap and priority scoring were not modified. Existing Monday–Thursday, 8 AM to before 5 PM restrictions remain unchanged.
- Existing JavaScript business logic and markup generators were left unchanged. Only theme-specific functions, a visibility listener and a post-render theme control synchronization call were changed.

## 6. Performance and limitations

No new runtime dependencies, external fonts, external requests, animated JavaScript loops or large image assets were added. The new CSS is roughly 12 KB uncompressed and the early initializer is below 1 KB. CSS transform animation and visibility handling reduce unnecessary work; actual FPS, CPU/GPU, paint time and Lighthouse metrics were not measured.

A local Chromium/Playwright smoke test was attempted with a temporary database, but the execution environment blocked navigation (`net::ERR_BLOCKED_BY_ADMINISTRATOR`). A test-harness attempt using in-process ASGI responses was also blocked. Therefore before/after screenshots, actual rendered layout at 320/375/430/768/1024/1440/1920 px, real browser theme persistence, console monitoring, PWA installation/offline cache lifecycle, browser keyboard/screen-reader behavior and end-to-end UI clicks remain unverified. The application was not deployed and actual Gmail/Resend delivery and Railway runtime were not verified. The existing default demo password and academic-prototype limitations remain unchanged; use a strong unique administrator password for any public deployment. No claim of zero errors in all browsers or production readiness is made.

## 7. Run locally (Windows PowerShell)

Extract into a **new** folder first; keep your previous working directory, database and `.env` as a backup. Open PowerShell in the extracted `CvSU_QueueWise_PWA` directory (the one containing `run.py`).

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe run.py
```

Open `http://127.0.0.1:8000/`. On a fresh local demo database use the existing `admin` account and demo password documented in the original README, or your own existing account when using your own database. Student/Alumni registration still requires the existing email-provider configuration and verification. Do not bypass verification for real accounts. For safe smoke testing, use a disposable copy of the database and test accounts. Do not copy an old `.env` or database into a shared ZIP or commit credentials.

### Manual browser acceptance checklist

1. Open landing, login, registration, verification, help/privacy and offline fallback in both themes. Switch theme during registration and ensure entered values remain intact; refresh to verify persistence.
2. Log in separately as registrar, student and alumni. Visit every item in the inventory above; use dashboard drill-downs, filter/search and navigation controls.
3. With disposable test data, submit a multi-document request, select a valid Date Needed, inspect status/notifications; review, approve or decline, schedule, claim, cancel and reschedule where permitted. Check office-hour rejection and cross-role isolation.
4. Repeat at 320, 375, 430, 768, 1024, 1440 and 1920 px. Check clipping, horizontal page overflow, table scrolling, modal scroll, keyboard focus and contrast. Enable reduced motion and confirm animation stops.
5. Check DevTools Console/Network for errors and missing resources; use Application > Service Workers to confirm `queuewise-shell-v1126-ui1` activates and reloads. Test installation and offline screen on a supported browser. Do not delete a production database to clear a stale UI cache.
6. Verify the configured mail provider and staging deployment before copying to your active GitHub/Railway checkout. Retain all existing production environment variables and persistent volume. No push or deployment was performed by this task.
