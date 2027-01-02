# TesselForge Web Studio Changelog

## [0.2.0] - 2026-12-30

### Changed
- Shared viewport engine (`src/engine/viewportHtml.ts`) now starts with auto-rotate off. The Spin button can still turn rotation on after load. Headless snapshot mode remains forced off.
- Static studio HTML (`apps/web/dist/studio.html`) is generated from `getViewportHtml()`.

### Added
- Landing page at `apps/web/dist/index.html`.
- Default starter assets and manifest under `apps/web/dist/3d-assets/`.
