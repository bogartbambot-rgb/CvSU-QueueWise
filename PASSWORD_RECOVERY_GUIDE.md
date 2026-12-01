# QueueWise password recovery (v1.12.6)

## Setup on the existing Railway service
Keep the existing persistent SQLite volume, DB path, session secret, HTTPS settings and email provider configuration. If registration verification emails already work, the same Gmail API OAuth sender or verified Resend sender is reused. No new dependency is required.

- `QUEUEWISE_PUBLIC_URL`: actual public HTTPS QueueWise URL, without a fragment or query.
- For Gmail: `QUEUEWISE_EMAIL_PROVIDER=gmail`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL` (authorized sender with gmail.send scope).
- Alternatively use `QUEUEWISE_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `QUEUEWISE_EMAIL_FROM` (verified sender).
- Optional Registrar recovery: set `QUEUEWISE_ADMIN_RECOVERY_EMAIL` to an email address securely controlled by the authorized Registrar administrator. This is the recovery address for the built-in `admin` username, not a self-service registration field. Leave unset to disable Registrar email recovery. Do not use a student's or shared/public mailbox. Never commit provider credentials or secrets.

## Recovery workflow
Click Forgot password on the unified login form. Student/Alumni accounts use their verified registration email. Registrar accounts use the existing admin username (delivery goes only to the configured recovery email), or the configured email if it is not shared with a portal account. No role selection is required. Check Inbox/Spam. The email points to the trusted public QueueWise domain. Open the link, type and confirm a new QueueWise password (10–128 characters with uppercase, lowercase, number and symbol), then sign in with the new password. Registrar still signs in using their username. No Google password is requested.

## Security and storage
Additive migrations create a password reset token table and account session-version fields; existing users, hashes, requests and document history are retained. Back up the SQLite database before deploying. Random 256-bit tokens are stored only as SHA-256 hashes, expire after 30 minutes, and are invalidated on successful reset, ordinary password change, or replacement. Request cooldown: 60 seconds and five sends per account per hour. Generic response prevents direct disclosure of account existence or send outcome. Existing login sessions become invalid after password changes. Only verified requester accounts and the configured built-in Registrar account are eligible. The actual email provider must be configured; delivery is not guaranteed by an accepted request. Provider failure invalidates the unsent token and logs a non-sensitive diagnostic. If an email does not arrive, wait at least 60 seconds before retrying and check Railway provider logs. Production deployments should additionally use perimeter rate limiting and provider monitoring.

## Verification
Automated tests cover reset/login for all three roles, rejection of old credentials, session revocation, token expiration/replay, mismatched/weak passwords, role isolation, CSRF, delivery failure, Gmail MIME composition and UI form submission. Email is mocked in tests. Real provider credentials and delivery must be tested on the deployed service. Local Chromium navigation was blocked by the execution environment; browser visual testing remains necessary.
