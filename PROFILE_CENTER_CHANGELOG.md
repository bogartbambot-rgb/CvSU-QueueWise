# QueueWise v1.12.6 — Account Profile Center

- Shared centered, responsive profile design for Registrar, Student and Alumni; circular photo and synchronized top-bar avatar, with initials when no image is present.
- Account-only upload/change/remove of JPG, PNG and WebP images, up to 5 MiB and 20 megapixels. The server decodes, corrects EXIF orientation, reduces to at most 512 pixels per side, strips metadata and stores a JPEG in SQLite. No public upload folder or third-party image service.
- Non-destructive SQLite migration adds nullable `profile_photo` and `photo_version` columns to both existing account tables; existing IDs, passwords, requests and verification flags remain intact. Back up the persistent database before deployment. Install updated dependencies (Pillow) from requirements.txt.
- Security settings are collapsible; show/hide password, confirmation field and verified requester password changes now use the same validation as registrar password changes. Successful password change signs out the current session.
- Five-second in-app automatic refresh remains, but does not replace profile forms, new request drafts, open dialogs, or focused inputs. Notifications can still be checked while editing. Silent updates do not show a loading screen. Existing manual retry controls remain available for error recovery.
- Earlier holiday calendars, combined pickup date/time panel, compact request tables, modal notifications, algorithms, priority scoring and registrar rules retained. PWA cache version increased.

## Verification
`python -m pytest -q`: 99 passed. `node --test tests/test_*.js`: 22 passed. Browser navigation was blocked by the test environment; complete visual and deployment checks remain to be done on the target device.
