# TesselForge  Plugin Changelog

## [0.2.0] - 2026-12-30

### Changed
- Shared viewport engine (`src/engine/viewportHtml.ts`) now starts with auto-rotate off. The Spin button and host `setAutoRotate` message can still turn rotation on after load. Headless snapshot mode remains forced off.
- Plugin runtime continues to serve the canonical viewport HTML from `getViewportHtml()`, which inlines `media/viewport/three.bundle.js`.

### Added
- MCP stdio runtime packaging, including manifold-3d WASM and Draco encoder/decoder binaries.
- Canonical `SKILL.md` and domain skills shipped with the plugin archive.
