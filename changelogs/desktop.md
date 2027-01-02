# TesselForge Desktop Changelog

## [0.2.0] - 2026-12-30

### Changed
- Electron desktop packaging now ships this changelog with each installer build.
- Desktop still launches through `desktop/main.js` and the Electron host IPC layer (`preload.js`, `tesselforgeDesktop`). Viewport consolidation onto `getViewportHtml()` is planned separately and is not part of this packaging changelog step.

### Notes
- Shared engine auto-rotate default is now off in `src/engine/viewportHtml.ts`. The current desktop UI still loads the legacy `web/` viewport until the planned engine switch.
