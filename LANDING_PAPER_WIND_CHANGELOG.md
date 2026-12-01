# Landing page — animated windblown papers

Base: QueueWise_v1_12_6_ReviewModal_Polish_Verified.zip.

- Add a decorative, CSS-only layer of paper sheets with staggered drift and 3D flutter animations to the public landing page (including the landing behind sign-in).
- Use ten sheets on desktop and five on smaller screens; preserve the existing layout, colors, buttons, and authenticated dashboards.
- Pause the effect while a modal is open or the document is hidden, and disable it for reduced-motion preferences.
- No new dependencies, external resources, backend changes, database changes, or ADT/priority algorithm changes.
- Bump the CSS/JS asset versions and service worker cache; add a landing-page regression test.

Verification: 54 JavaScript tests passed. Chromium rendered-markup layout checks passed at 360, 768, 1440 and 1920 pixels in light/dark themes, including motion and hit-target checks. Browser navigation to the actual local server was blocked by the test environment, so end-to-end sign-in and production behavior were not tested. The Python suite was not rerun for this frontend-only update.
