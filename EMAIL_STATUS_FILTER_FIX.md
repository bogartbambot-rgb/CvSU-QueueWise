# QueueWise: status filters and Gmail delivery diagnostics

- Remove the `Processed` and `Ready for Release` choices from the shared Admin, Student and Alumni status dropdowns. Existing request records, internal states, approval, pickup and claiming remain intact; All statuses and existing Ready to Collect views still show eligible records.
- Correct the outdated default-pickup-time assertion to 08:00. Keep custom time selection.
- Distinguish OAuth refresh failures from Gmail message-send failures for both registration and reset emails. Log only the operation, HTTP code and allowlisted error code; never log provider error descriptions, credentials, recipients or links.
- Keep the generic password reset response and existing security controls, including rate limits and one-time tokens. Do not disclose whether an account exists.
- Bump PWA cache version so clients load the updated filters.

## Production Gmail repair (deployment owner)
The live Railway logs inspected on 2026-11-30 recorded Gmail HTTP 400 on registration and recovery. Gmail variable names are present, but their secret values and Google Cloud authorization status were unavailable. The ZIP cannot renew a revoked or expired OAuth credential by itself.

1. In the same Google Cloud project, enable Gmail API and inspect Google Auth Platform > Audience. An external app in Testing mode using gmail.send has refresh tokens that expire after seven days. Move to production if appropriate and comply with Google verification requirements, then authorize again.
2. In https://developers.google.com/oauthplayground/ use the settings gear, check Use your own OAuth credentials, and enter the project's own client ID and secret. The OAuth web client must allow the exact redirect URI https://developers.google.com/oauthplayground. Authorize https://www.googleapis.com/auth/gmail.send with the Gmail sender account, then exchange the authorization code for tokens.
3. Update GMAIL_REFRESH_TOKEN in the existing Railway service Variables. Ensure GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_SENDER_EMAIL match the authorized client and sender; QUEUEWISE_EMAIL_PROVIDER=gmail and QUEUEWISE_PUBLIC_URL must be correct. Do not share secrets, or commit them. Set QUEUEWISE_ADMIN_RECOVERY_EMAIL only to an owner-controlled Registrar recovery address if needed.
4. Deploy and test registration verification using a new test email or Resend verification for an existing unverified account. Test Forgot Password with an existing verified account and the correct role. Wait at least 60 seconds between requests; five per hour maximum. Open the received link, set a new password, sign in using the new one. Keep the existing persistent database and environment variables.
5. Check Railway runtime logs for stage=oauth_refresh reason=invalid_grant (renew authorization), invalid_client (check matching client credentials), or stage=gmail_send (check send scope, sender and API error). A 200 response to forgot-password does not prove that email was delivered. Provider acceptance does not guarantee inbox delivery.

Tests: 112 Python passed; 39 JavaScript passed. Provider requests were mocked; live email delivery is not yet verified. No production credentials or deployment changed by this ZIP.
