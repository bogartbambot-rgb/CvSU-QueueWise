# QueueWise v1.12.6 — Unified authentication

Based on the Combined Validation Modal Fix ZIP. This is a cumulative update.

## User-facing changes
- Single centered sign-in modal, with email address or username and password. No Student/Alumni/Registrar login tabs.
- Existing Student/Alumni users sign in using their verified email; existing Registrar uses the username (normally `admin`). The authenticated server identity determines the dashboard automatically.
- Registration continues to offer Student and Alumni accounts only. No public Registrar registration.
- One password recovery form. Portal users enter their verified email. Registrar enters the existing admin username, or the configured recovery email if unambiguous. If the email is shared with a portal account, the email selects the portal account and the admin username selects Registrar recovery. The email recipient is determined server-side, not supplied by an arbitrary caller.
- Silent login/logout, combined validation, show/hide password, existing verification and password reset links remain supported.
- Responsive theme-aware styling; PWA asset version bumped to avoid stale cached login UI.

## Security and compatibility
- New POST `/api/auth/unified-login` uses the existing password hashes, database accounts, CSRF protection, session renewal and session-version checks. The role is not selected by the client. Wrong credentials receive a generic failure; unverified portal accounts cannot authenticate.
- Legacy authentication endpoints remain available for backwards compatibility. Existing staff/requester authorization dependencies remain unchanged.
- Password reset retains hashed single-use tokens, 30-minute expiry, existing cooldown and hourly limits, and session revocation. Only an authorized configured admin recovery mailbox can receive staff reset links.
- No new database schema migration, no changes to request processing or ADT/priority calculations, no production settings changed.

## Tests and limitations
- 118 Python tests and 42 JavaScript tests passed in the build environment. Includes all three roles, new-password login, old-password rejection, CSRF, role spoofing, endpoint isolation, shared recovery email handling, silent UI login/logout, no login role tabs and retained registration choices.
- Real email delivery is not demonstrated: tests use the existing simulated outbox. Gmail OAuth authorization must be valid, and `QUEUEWISE_ADMIN_RECOVERY_EMAIL` must be configured for staff recovery.
- Chromium navigation was blocked by the execution environment. Real-browser and Railway verification remain necessary. Existing login rate-limiting requirements are unchanged; deploy behind appropriate production rate limits.

## Deployment
Copy this source over the existing GitHub working tree while excluding `.git`, `.venv`, database files, `instance`, environment files and secrets. Install requirements, run `python -m pytest -q` and `node --test` with the explicit test files, review changes, commit, push to the existing `main` branch. Keep Railway persistent volume and environment variables intact. Verify each role and recovery using a test account after deployment.
