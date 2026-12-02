# Scope: Milestone 2 (Webview 3D Viewport Panel & Three.js Engine)

## Architecture
- Webview panel lifecycle in VS Code (`ViewColumn.Beside`, `retainContextWhenHidden: true`, strict CSP).
- Webview UI & Canvas in HTML/CSS/JS with glassmorphic dark theme.
- Three.js Engine with WebGLRenderer, OrbitControls (damping), RoomEnvironment + PMREMGenerator procedural lighting.
- Non-destructive wireframe scene traversal with material clone caching.
- Live Inspector HUD computing accurate metrics (polygons, vertices, draw calls, textures, memory/file size).
- Bidirectional postMessage bridge (`HostToWebviewMessage` / `WebviewToHostMessage`).
- GLTFLoader & GLTFExporter for model import/export & procedural code execution preview.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Webview Panel Lifecycle | VS Code webview panel management, retention, dispose hooks | M2 | ORIGINAL_REQUEST.md / PROJECT.md |
| 2 | Host-Webview Bridge | Typesafe postMessage bridge with RPC/ack support | M2 | ORIGINAL_REQUEST.md / PROJECT.md |
| 3 | Three.js Viewport Engine | WebGLRenderer, OrbitControls, ResizeObserver, procedural lighting | M2 | ORIGINAL_REQUEST.md / PROJECT.md |
| 4 | Non-destructive Wireframe | Wireframe toggle preserving original materials and state | M2 | ORIGINAL_REQUEST.md / PROJECT.md |
| 5 | Live Inspector HUD | Accurate polygon, vertex, texture, file-size computation | M2 | ORIGINAL_REQUEST.md / PROJECT.md |
| 6 | Model Loading & Export | GLTF/GLB loader & procedural geometry exporter | M2 | ORIGINAL_REQUEST.md / PROJECT.md |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M2.1 | Viewport Panel Implementation | src/panels/ViewportPanel.ts, src/panels/types.ts, media/viewport/* | M1 | IN_PROGRESS |
| M2.2 | Verification & Audit | Reviewers, Challengers, Forensic Auditor | M2.1 | PLANNED |

## Interface Contracts
### Host (Extension) <-> Webview
- Host messages: `loadModel`, `loadProceduralCode`, `toggleWireframe`, `resetCamera`, `updateSettings`, `exportModel`, `highlightMesh`
- Webview messages: `ready`, `modelLoaded`, `modelError`, `metricsUpdated`, `codeExecuted`, `exportReady`, `requestGenerate`
