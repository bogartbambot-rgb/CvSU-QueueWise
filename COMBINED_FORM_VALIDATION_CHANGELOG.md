# Combined form validation

Based on QueueWise v1.12.6 Email & Status Filter Fix.

- Group all native HTML constraint validation errors from one form into one modal, even when the browser emits separate invalid events.
- One dismissal returns focus to the first still-invalid field. A deliberate retry can show a fresh validation notice.
- Valid or removed forms do not generate stale queued notices.
- Native validation, server-side validation, confirmation dialogs and unrelated notifications are preserved.
- Bump the PWA shell and app.js cache version.

Verification: 112 Python tests and 41 JavaScript tests passed, including two added regression tests. Chromium tested actual login form markup for Student, Alumni and Registrar, plus Student registration, with application script loaded locally and network submission intercepted. No live Railway deployment or Gmail delivery test was performed.
