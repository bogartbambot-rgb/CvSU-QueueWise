# QueueWise popup and pickup-time follow-up fix

## Included fixes
- Prevent duplicate validation/feedback notices from reopening with the same message.
- Require only one click on the notification OK button for repeated validation cases.
- Add duplicate suppression for general foreground notifications.
- Change the default pickup time from **3:00 PM** to **8:00 AM**.
- Keep pickup time editable so registrar staff can still choose another valid time.

## Files updated
- `app/static/js/app.js`
- `POPUP_PICKUPTIME_FIX_CHANGELOG.md`
