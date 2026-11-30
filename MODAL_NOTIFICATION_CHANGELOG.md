# QueueWise v1.12.6 — Modal Notifications

Build on Compact Request UI; all three roles (Registrar, Student, Alumni).

- Shared, accessible native dialogs replace transient toast messages and browser confirmation prompts. Success, error, information and confirmation states use existing theme tokens. Confirmation Cancel/Escape does not execute the mutation.
- Original request submission success dialog retains the reference ID, copy and tracking actions. A successful submission is not reported as failed if its subsequent list refresh fails.
- Form constraint errors, authentication, document request actions, clipboard, installation and refresh feedback use modals; existing field validation and inline notices remain intact.
- While signed in with the page visible, existing role-specific notification endpoints are checked approximately every 30 seconds, on return to the tab and on existing page refreshes. The first feed establishes a baseline: old history remains in the inbox rather than opening all old notifications. New external-type events appear in a grouped modal; it waits for open workflow dialogs to close. Notification history and read state are preserved. This is in-app polling, not push, SMS or email; closed tabs and offline devices do not receive live modals. The existing API's 100-record window still applies.
- Removed duplicate workspace-refresh success prompts after successful mutations. Updated PWA cache identifier and asset version.
- No backend files, database schema, ADT implementation, priority formula or API routes changed. Existing compact registrar tables are retained.

## Verification
- `python -m pytest -q`: 93 passed.
- `node --test tests/test_notification_modal.js tests/test_staff_compact_ui.js`: 6 passed.
- JS syntax checked. Full browser navigation to localhost was blocked by environment policy; visually verify the modal in your deployed browser (desktop/mobile, light/dark), including submit, approve/decline, cancel, and reschedule.

## Upgrade
Copy updated source files into the existing repository. Keep the existing `.env`, SQLite database, persistent volume, and secrets. Redeploy and refresh the browser/PWA.
