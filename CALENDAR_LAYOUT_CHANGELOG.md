# Calendar and review layout — verified cumulative update

Base: Refresh Icon Alignment Fix (the ZIP corresponding to deployed commit 7d7829a).
- Student/Alumni Date Needed calendar uses actual container width. Holiday list sits alongside at sufficient width; reminders are centered.
- Registrar review modal uses a wider two-column layout at desktop widths: request details and instructions on the left, full-width calendar with time, selected schedule and holidays on the right. Confirm action follows calendar. Narrow screens stack safely; vertical scrolling remains available.
- Removed inherited 430px pickup calendar width limit; no changes to dates, holiday rules, time validation, or authorization.
- Preserved centered refresh animation, five-second refresh, direct review popup, search, unified login and all backend files from the deployed base.
- Incremented service-worker cache and CSS/JS asset version.
- Regression tests: 52 JavaScript tests passed; 24 targeted Python tests and 36 final-batch Python tests passed (some overlap). Full Python run timed out without a reported failure. Chromium layout fixture measured widths 360, 768, 1024, 1280, 1440 and 1920 pixels without horizontal overflow in the calendar/review elements; live production browser not tested.
