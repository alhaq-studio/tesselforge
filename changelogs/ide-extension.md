# TesselForge IDE Extension Changelog

## [0.2.0] - 2026-12-30

### Changed
- Shared viewport engine (`src/engine/viewportHtml.ts`) now starts with auto-rotate off. The Spin button and host `setAutoRotate` message can still turn rotation on after load. Headless snapshot mode remains forced off.
- IDE webview HTML is generated from `getViewportHtml()`, with a single CSP that allows `worker-src blob:`.
- Asset listing skips hidden files and `.TesselForgeProject.json`.

### Added
- VS Code host protocol: `acquireVsCodeApi`, `webviewReady`, `loadModel`, `evalProceduralCode`, `setWireframe`, and `workspaceAssetsLoaded`.
- Toolbar Wireframe and Reset controls, with host reporting through `viewportOverride`.
