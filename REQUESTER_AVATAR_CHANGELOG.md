# Registrar requester avatars (v1.12.6)

- Shows a compact circular avatar beside the requester name in Admin Dashboard recent requests, All Requests, Priority Ranking, FIFO Arrivals, Claimed / Released, and both Details and Review dialogs.
- Uses the current uploaded account photo, or a deterministic colored first initial when no photo exists or an image cannot load. Historical linked requests reflect the current photo; legacy unlinked records use initials, never name-based photo matching.
- A registrar-authenticated endpoint serves only photos of verified requester accounts with at least one submitted request. Other students, alumni and guests cannot access this endpoint. Profile photos remain optional, removable, and excluded from public tracking and requester request payloads. No photo binaries are added to request snapshots; API responses remain non-cacheable by the service worker.
- Updated profile visibility hint and privacy notice to explain authorized registrar access after submission.
- No additional schema migration beyond the Profile Center release. No changes to priority calculation, ADTs, scheduling, or request workflows. Existing Profile Center migration and Pillow dependency remain required if upgrading from an earlier version.
- Tests: 101 Python and 24 JavaScript passed. Live browser navigation was blocked by the testing environment; verify desktop/mobile visual appearance after deployment.
