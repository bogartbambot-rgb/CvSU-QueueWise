# QueueWise UI follow-up update

This update includes the latest follow-up refinements requested after the registrar aligned UI build.

## Included changes
- Fixed the selected pickup schedule card so the content no longer gets cut off.
- Reordered the selected pickup schedule summary to emphasize the pickup time and keep the date readable.
- Swapped the registrar dashboard card order so **Next request in queue** appears before **Recent student & alumni requests**.
- Added clickable notifications for registrar, student, and alumni portals.
- Added per-notification delete controls for registrar, student, and alumni portals.
- Clicking a notification now marks it as read and opens the related request area.
- Added local read/deleted notification state so unread indicators clear properly.
- Reduced login-role switching flicker by re-rendering only the modal content instead of the whole page.
- Reduced auto-refresh blinking by avoiding full workspace replacement on most pages.
- Added validation-notice de-duplication to help prevent repeated modal confirmations.

## Files updated
- `app/static/js/app.js`
- `app/static/css/styles.css`
- `app/static/css/ui-overhaul.css`
- `NOTIFICATION_PICKUP_UI_CHANGELOG.md`

## JavaScript test result
- `27 / 27` JavaScript tests passed.
