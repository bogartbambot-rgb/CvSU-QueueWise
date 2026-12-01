# Refresh indicator alignment
- Symmetric refresh symbol, fixed square dimensions and centered rotation axis; reduced-motion support retained.
- Refresh polling interval and backend unchanged.
- Restored existing Manila-date holiday lookup in the compact dashboard holiday card (previous build referenced an undefined helper).
- Process Next opens the existing review dialog in place without changing the active page or search filters. Updated regression assertion to match this behavior and recheck account/view after an asynchronous load.
- Bumped PWA cache and asset versions.
