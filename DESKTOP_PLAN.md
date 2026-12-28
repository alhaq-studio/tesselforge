# TesselForge Desktop Plan (Tauri v2)

## Goal
Ship a lightweight, offline-first desktop app for **TesselForge / SynthoMesh** using **Tauri v2** and the OS native WebView — zero Electron overhead, zero remote compute cost, and full reuse of `packages/engine` and `rust-kernel/`.

## Architecture
- **Shared Core (`packages/engine`)**: TypeScript types, PBR presets, `manifold-3d` WASM bridge, `exportObj`, and canonical Three.js WebGL viewport. Zero host SDK imports.
- **Web Frontend (`apps/web/`)**: Single static Studio UI bundling `packages/engine` and `three.bundle.js`. Deployed to Cloudflare Workers Static Assets for browser users and reused directly as Tauri's `frontendDist`.
- **Desktop Wrapper (`apps/desktop/src-tauri/`)**: Tauri v2 shell using the native OS WebView (WebKitGTK on Linux, WebView2 on Windows, WKWebView on macOS).
- **Native Rust Helpers (`rust-kernel/`)**: Linked as a Cargo dependency in `apps/desktop/src-tauri/Cargo.toml` for native-speed geometry helpers and AABB calculations.
- **Antigravity Plugin (`plugins/tesselforge/`)**: Standalone MCP stdio package using `${PLUGIN_ROOT}` for shipped code/WASM and `${PLUGIN_DATA}` for persistent user assets (`3d-assets/`).

## Implementation Phases
1. **Scaffold `apps/web/`**: Extract the Studio UI and `three.bundle.js` viewport into a static Vite/esbuild bundle with browser `File` + IndexedDB/`localStorage` storage.
2. **Initialize `apps/desktop/` (Tauri v2)**: Point `frontendDist` to `../web/dist` so UI changes appear in both web and desktop automatically.
3. **Wire Native Host Adapter**: Expose Tauri commands for native Open/Save dialogs (`@tauri-apps/plugin-dialog` and `@tauri-apps/plugin-fs`) for `.glb`, `.gltf`, and `.obj` files.
4. **Link `rust-kernel/`**: Add `rust-kernel` to `src-tauri/Cargo.toml` and expose geometry utilities via `#[tauri::command]`.
5. **Release Packaging**: Produce `.AppImage`/`.deb` (Linux), `.msi`/`.exe` (Windows), and `.dmg` (macOS) installers with zero bundled Chromium.

## Unified Build Pipeline (`npm run build:all`)
A single root build command compiles all targets in dependency order:

```text
npm run build:all
  1. npm run compile          -> builds shared engine, MCP server, and viewport assets
  2. npm run package:plugin   -> bundles runtime/ + manifold-3d into ${PLUGIN_ROOT} and writes mcp_config.json
  3. npm run build:web        -> builds apps/web/dist/ (static Cloudflare Workers Assets bundle)
  4. npm run build:desktop    -> runs Tauri v2 build against apps/web/dist/ + rust-kernel/
```

### Dedicated Per-Target Scripts
Each target also has its own standalone script under `scripts/`:
- `scripts/package-plugin.js` (`npm run package:plugin`) — already implemented and verified
- `scripts/build-web.js` (`npm run build:web`) — builds static `apps/web/dist/` for Cloudflare
- `scripts/build-desktop.js` (`npm run build:desktop`) — builds Tauri v2 installers from `apps/web/dist/` + `rust-kernel/`
- `scripts/build-all.js` (`npm run build:all`) — orchestrates all three sequentially
