# Quiet authentication and exact request links

- Successful login/logout no longer opens a success notification for Registrar, Student or Alumni. Authentication and form errors still display feedback.
- Date Needed selection and confirmation are silent for both requester roles. Holiday information and invalid-date guidance remain inline. Request submission retains its existing success dialog and reference ID.
- Inbox notifications open the exact server-linked request in Document Request with its authorized details dialog. The list is filtered to the reference ID, and previous conflicting filters are reset. General notices without a request link remain in the inbox. Missing or unauthorized records show an unavailable message, never another account's details.
- Single incoming request notification modals can open the same exact request directly; grouped notifications still open the inbox.
- Read/delete behavior remains browser-local per account, as in the previous build. Existing request history remains unchanged.
- PWA cache version updated. No Python production backend or database changes.

Verification: 101 Python tests and 36 JavaScript tests passed, including 4 new regression tests. No live deployment or new browser-level verification performed for this build.
