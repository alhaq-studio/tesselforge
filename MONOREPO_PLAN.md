# SynthoMesh / TesselForge Multi-Host Monorepo Plan

Aligned with [DESKTOP_PLAN.md](DESKTOP_PLAN.md) (Tauri v2 desktop shell, Cloudflare Workers Static Assets web app, and standard `${PLUGIN_ROOT}` / `${PLUGIN_DATA}` Antigravity plugin).

## 1. Current Build Paths & Status
| Product | Entrypoint / Build Script | Output / Status |
| --- | --- | --- |
| **IDE Extension & MCP Server** | `npm run compile` (`tsc -p ./ && node scripts/build-webview.js`) | `dist/extension.js`, `dist/mcp/McpStdioServer.js` (passing) |
| **Antigravity Plugin** | `plugins/tesselforge/` (`${PLUGIN_ROOT}` / `${PLUGIN_DATA}`) | Symlinked `runtime/{dist,media,node_modules}` to `SynthoMesh` (passing live `initialize`) |
| **Local CAD Engine & MCP App** | `src/engine/` (`manifold-3d` WASM, `logger.ts`, `exportObj.ts`, `viewportHtml.ts`) | `dist/engine/`, `ui://tesselforge/viewport.html` (`three.bundle.js` WebGL + `GridHelper` + `ArrayBuffer` import, `887.5 KB`) |
| **MCP Geometry Tools** | `src/mcp/tools.ts` + `src/server/agentHub.ts` | `tesselforge_build_part`, `tesselforge_boolean`, `tesselforge_transform` (passing) |
| **Standalone Web App** | `scripts/build-web.js` (`npm run build:web`) | `apps/web/dist/` (planned for Cloudflare Workers Static Assets) |
| **Desktop Wrapper (Tauri v2)** | `scripts/build-desktop.js` (`npm run build:desktop`) | `apps/desktop/src-tauri/` reusing `apps/web/dist/` (replaces legacy Electron `desktop/`) |
| **Rust/WASM Kernel** | `rust-kernel/Cargo.toml` (`wasm32-unknown-unknown` & Cargo dep) | Linked into Tauri v2 `src-tauri/Cargo.toml` |

## 2. Unified Build Pipeline (`npm run build:all`)
```text
npm run build:all
  1. npm run compile          -> builds shared engine, MCP server, and viewport assets
  2. npm run package:plugin   -> packages runtime/ + manifold-3d into ${PLUGIN_ROOT} and writes mcp_config.json
  3. npm run build:web        -> builds apps/web/dist/ (static Cloudflare Workers Assets bundle)
  4. npm run build:desktop    -> runs Tauri v2 build against apps/web/dist/ + rust-kernel/
```

## 3. Compatibility & Guardrails
1. **Shared code stays host-free:** `packages/engine/`, `src/engine/`, `src/pipeline/`, and `src/optimization/` must never import `vscode`, Electron, or Tauri SDKs.
2. **One canonical viewport:** `src/engine/viewportHtml.ts` uses `three.bundle.js` with direct in-memory `GLTFLoader.parse(ArrayBuffer)` / `OBJLoader.parse(text)` and real 3D `THREE.GridHelper` (zero `fetch()`, `blob:`, or `data:` URLs). Web and Tauri v2 share `apps/web/dist/`.
3. **Node CJS vs ESM WASM:** `manifold-3d` v4 is ESM-only; keep the native dynamic `import()` bridge in `src/engine/manifoldBridge.ts`.
4. **Plugin runtime sync:** Local dev uses symlinks in `~/.gemini/config/plugins/tesselforge/runtime/`; packaged releases use `scripts/package-plugin.js` with full runtime dependencies (including `@google/genai` or lazy-loading `GeminiPipeline` so local-only tools never fail on missing optional SDKs).

## 4. Target Layout
```text
SynthoMesh/
  packages/
    engine/        # Shared TS + manifold-3d WASM + contracts + canonical viewport
    mcp-server/    # Zero-port stdio MCP transport (McpStdioServer.ts)
    rust-kernel/   # High-performance Rust -> WASM / native Tauri compute kernel
  apps/
    extension/     # VS Code / Antigravity adapter (vscode SDK only here)
    web/           # Static Studio UI -> apps/web/dist/ (Cloudflare Workers Assets)
    desktop/       # Tauri v2 native WebView shell (reuses apps/web/dist/ + rust-kernel/)
    chatgpt/       # Future ChatGPT / OpenAPI adapter
  plugins/
    tesselforge/   # Standard ${PLUGIN_ROOT} / ${PLUGIN_DATA} MCP plugin package
```

## 5. Validation Checklist
- Keep `npm run compile` passing cleanly after every incremental step.
- Keep `node dist/mcp/McpStdioServer.js` passing live `initialize` handshake.
- Preserve all local working-tree changes; do not publish or auto-install plugins.
