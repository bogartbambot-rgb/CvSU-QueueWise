# QueueWise v1.12.6 — Registrar responsive request tables

- Shared four-column table for Dashboard recent requests, Document Request (All, Priority and FIFO), and Claimed / Released. Centered columns with inset spacing; name and document copy remain left aligned within the identity group for readability.
- Circular profile image or colored initial remains beside the name. Names and documents wrap, and narrow containers switch to stacked request cards instead of horizontal scrolling.
- Reference ID, requester name/type, document preview and status remain visible. Priority rank and score stay visible in Priority Ranking; arrival number stays visible in FIFO. Other fields are available through the information icon. The review icon remains on Document Request.
- Details dialog now includes claimed/released date and confirming staff, alongside all existing request details and applicable decision/reschedule reasons. Claimed search also searches each requested document.
- Dashboard recent-request panel is full width, with the next-queue panel below. Narrow phone header wraps into two rows to prevent page overflow.
- Existing backend, database schema, authorization, ADTs, workflow and previous features unchanged. PWA shell version updated.

Verification: 101 Python and 26 JavaScript tests passed. Chromium rendering using sample records and actual application markup/CSS checked at 320, 390, 768, 1024, 1440 and 1920 pixels in both themes; checked table and page widths, long names, action buttons and claimed detail modal. Live deployment not tested.
